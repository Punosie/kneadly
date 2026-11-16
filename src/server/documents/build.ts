import "server-only";
import QRCode from "qrcode";
import { db } from "../db";
import { NotFoundError } from "../errors";
import { addDays, dbDateToYmd, formatDay, istDay } from "../domain/dates";
import { computeLine, sumTaxes } from "../domain/gst";
import { poDisplayNumber } from "../domain/numbering";
import { label, type POStatus } from "../domain/status";
import type { SessionUser } from "../auth/session";
import { effectiveQty, lineTax } from "../services/orders";
import {
  getInvoiceTemplate,
  getPoTemplate,
  type InvoiceTemplate,
  type POTemplate,
} from "../services/templates";
import { imageDataUri } from "../services/files";
import type { PartySnapshot } from "../services/snapshots";
import { renderPurchaseOrder, type PoDocData, type PoDocLine } from "./purchase-order";
import { renderInvoice, type InvoiceDocData } from "./invoice";
import type { PdfSource } from "./pdf";

/** A built document: HTML for in-app previews, plus the data the PDF renderer lays out. */
export interface BuiltDoc {
  html: string;
  filename: string;
  pdf: PdfSource;
}

const poDoc = (data: PoDocData, filename: string): BuiltDoc => ({
  html: renderPurchaseOrder(data),
  filename,
  pdf: { kind: "po", data },
});
const invoiceDoc = (data: InvoiceDocData, filename: string): BuiltDoc => ({
  html: renderInvoice(data),
  filename,
  pdf: { kind: "invoice", data },
});

function scopeWhere(user: SessionUser) {
  return user.role === "ADMIN" ? {} : { clientId: user.clientId ?? "__none__" };
}

function poStatusText(status: POStatus, revision: number): string {
  if (status === "PENDING") return "PENDING APPROVAL";
  if (status === "REJECTED" || status === "CANCELLED") return status;
  return revision > 0 ? `APPROVED (REVISION R${revision})` : "APPROVED";
}

async function qr(text: string): Promise<string> {
  return QRCode.toDataURL(text, { margin: 0, width: 220, errorCorrectionLevel: "M" });
}

/** Branch purchase order. version "original" shows quantities as the client first ordered them. */
export async function buildPoHtml(
  user: SessionUser,
  poId: string,
  version: "current" | "original" = "current",
  tpl?: POTemplate,
) {
  const po = await db.purchaseOrder.findFirst({
    where: { id: poId, order: scopeWhere(user) },
    include: { order: true, lines: { orderBy: { sortOrder: "asc" } } },
  });
  if (!po) throw new NotFoundError("That purchase order");
  const template = tpl ?? (await getPoTemplate());
  const original = version === "original";
  const lines: PoDocLine[] = po.lines
    .map((l) => {
      const qty = original ? l.orderedQty : effectiveQty(l);
      const tax = lineTax(l, po.interState, original);
      return {
        name: l.clientItemName ?? l.productName,
        sku: l.clientSku ?? l.productCode,
        hsn: l.hsn,
        uom: l.uom,
        orderedQty: l.orderedQty,
        qty,
        mrpPaise: l.mrpPaise,
        ratePaise: l.ratePaise,
        gstRateBps: l.gstRateBps,
        ...tax,
      };
    })
    .filter((l) => original || l.qty > 0 || po.revision > 0);
  const totals = sumTaxes(lines);
  const number = original ? po.number : poDisplayNumber(po.number, po.revision);
  const dateYmd = istDay(po.createdAt);
  const deliveryYmd = po.delayedUntil
    ? dbDateToYmd(po.delayedUntil)
    : dbDateToYmd(po.order.deliveryDate);
  const billing = po.billingSnapshot as unknown as PartySnapshot;
  const data: PoDocData = {
    title: "Purchase Order",
    number,
    dateYmd,
    releaseYmd: po.acceptedAt ? istDay(po.acceptedAt) : dateYmd,
    deliveryYmd,
    expiryYmd: addDays(deliveryYmd, template.expiryDaysAfterDelivery),
    statusText: original ? "AS ORDERED" : poStatusText(po.status, po.revision),
    revisionNote: !original && po.revision > 0 ? `R${po.revision}: ${po.revisionNote ?? ""}` : null,
    showOrderedColumn: !original && po.revision > 0,
    vendor: po.vendorSnapshot as unknown as POTemplate["vendor"],
    billing,
    shipping: po.shippingSnapshot as unknown as PartySnapshot,
    branchSummary: null,
    interState: po.interState,
    lines,
    totals,
    template,
    clientLogoUri: await imageDataUri(billing.logoPath),
    qrDataUri: await qr(
      `${number}\n${billing.name}\nINR ${(totals.totalPaise / 100).toFixed(2)}\nDelivery ${deliveryYmd}`,
    ),
  };
  return poDoc(data, `${number}.pdf`);
}

/** Consolidated "gross" PO for a whole order: same products summed across branches. */
export async function buildGrossPoHtml(user: SessionUser, orderId: string) {
  const order = await db.order.findFirst({
    where: { id: orderId, ...scopeWhere(user) },
    include: {
      purchaseOrders: {
        include: { branch: true, lines: { orderBy: { sortOrder: "asc" } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!order || order.purchaseOrders.length === 0) throw new NotFoundError("That order");
  const template = await getPoTemplate();
  const activePos = order.purchaseOrders.filter(
    (p) => p.status !== "REJECTED" && p.status !== "CANCELLED",
  );
  const source = activePos.length ? activePos : order.purchaseOrders;
  const agg = new Map<string, PoDocLine>();
  for (const po of source) {
    for (const l of po.lines) {
      const qty = effectiveQty(l);
      const tax = lineTax(l, po.interState);
      const key = `${l.productId}|${l.ratePaise}`;
      const cur = agg.get(key);
      if (cur) {
        cur.orderedQty += l.orderedQty;
        cur.qty += qty;
        cur.taxablePaise += tax.taxablePaise;
        cur.cgstPaise += tax.cgstPaise;
        cur.sgstPaise += tax.sgstPaise;
        cur.igstPaise += tax.igstPaise;
        cur.totalPaise += tax.totalPaise;
      } else {
        agg.set(key, {
          name: l.clientItemName ?? l.productName,
          sku: l.clientSku ?? l.productCode,
          hsn: l.hsn,
          uom: l.uom,
          orderedQty: l.orderedQty,
          qty,
          mrpPaise: l.mrpPaise,
          ratePaise: l.ratePaise,
          gstRateBps: l.gstRateBps,
          ...tax,
        });
      }
    }
  }
  const lines = [...agg.values()].filter((l) => l.qty > 0 || l.orderedQty > 0);
  const totals = sumTaxes(lines);
  const first = source[0];
  const billing = first.billingSnapshot as unknown as PartySnapshot;
  const states = new Set(source.map((p) => p.interState));
  const deliveryYmd = dbDateToYmd(order.deliveryDate);
  const data: PoDocData = {
    title: "Gross Purchase Order",
    number: order.number,
    dateYmd: istDay(order.placedAt),
    releaseYmd: istDay(order.placedAt),
    deliveryYmd,
    expiryYmd: addDays(deliveryYmd, template.expiryDaysAfterDelivery),
    statusText: `${order.purchaseOrders.length} BRANCH PURCHASE ORDERS`,
    revisionNote: null,
    showOrderedColumn: source.some((p) => p.revision > 0),
    vendor: first.vendorSnapshot as unknown as POTemplate["vendor"],
    billing,
    shipping: null,
    branchSummary: order.purchaseOrders.map((p) => ({
      name: p.branch.name,
      code: p.branch.code,
      poNumber: poDisplayNumber(p.number, p.revision),
      status: label(p.status),
      totalPaise: p.status === "REJECTED" || p.status === "CANCELLED" ? 0 : p.totalPaise,
    })),
    interState: states.size > 1 ? "mixed" : first.interState,
    lines,
    totals,
    template,
    clientLogoUri: await imageDataUri(billing.logoPath),
    qrDataUri: await qr(
      `${order.number}\n${billing.name}\nINR ${(totals.totalPaise / 100).toFixed(2)}`,
    ),
  };
  return poDoc(data, `${order.number}-gross-PO.pdf`);
}

export async function buildInvoiceHtml(
  user: SessionUser,
  invoiceId: string,
  tpl?: InvoiceTemplate,
) {
  const inv = await db.invoice.findFirst({
    where: { id: invoiceId, po: { order: scopeWhere(user) } },
    include: {
      po: {
        include: {
          order: true,
          lines: { orderBy: { sortOrder: "asc" } },
          dispatch: { include: { transporter: true } },
        },
      },
    },
  });
  if (!inv) throw new NotFoundError("That invoice");
  const template = tpl ?? (await getInvoiceTemplate());
  const po = inv.po;
  const lines = po.lines
    .filter((l) => effectiveQty(l) > 0)
    .map((l) => ({
      name: l.clientItemName ?? l.productName,
      hsn: l.hsn,
      qty: effectiveQty(l),
      uom: l.uom,
      ratePaise: l.ratePaise,
      gstRateBps: l.gstRateBps,
      ...lineTax(l, po.interState),
    }));
  const data: InvoiceDocData = {
    number: inv.number,
    dateYmd: istDay(inv.issuedAt),
    statusWatermark: inv.status === "VOID" ? "VOID" : null,
    poNumber: poDisplayNumber(po.number, po.revision),
    poDateYmd: istDay(po.createdAt),
    eWayBillNo: po.dispatch?.eWayBillNo ?? null,
    vehicleNo: po.dispatch?.vehicleNo ?? null,
    transporterName: po.dispatch?.transporter.name ?? null,
    lrNo: po.dispatch?.lrNo ?? null,
    lrDateYmd: po.dispatch?.lrDate ? dbDateToYmd(po.dispatch.lrDate) : null,
    remarks: `Delivery ${formatDay(dbDateToYmd(po.delayedUntil ?? po.order.deliveryDate))}`,
    billing: po.billingSnapshot as unknown as PartySnapshot,
    shipping: po.shippingSnapshot as unknown as PartySnapshot,
    lines,
    totals: sumTaxes(lines),
    template,
    logoUri: await imageDataUri(template.logoPath),
  };
  return invoiceDoc(data, `${inv.number.replaceAll("/", "-")}.pdf`);
}

/** Template previews with realistic sample data, rendered from unsaved template edits. */
export async function buildSamplePoHtml(tpl: POTemplate) {
  const lines: PoDocLine[] = [
    ["Herbs & Co Sesame Lavash 100 g", "SKU261971852", "19052000", 230, 8900, 3810],
    ["Herbs & Co Tandoori Lavash 100 g", "SKU261971853", "19052000", 50, 8900, 3810],
    ["Herbs & Co. Grizzinis - Cheese and Oregano", "SKU2637104553", "19054000", 50, 12900, 5300],
  ].map(([name, sku, hsn, qty, mrp, rate]) => {
    return {
      name: name as string,
      sku: sku as string,
      hsn: hsn as string,
      uom: "EA",
      orderedQty: qty as number,
      qty: qty as number,
      mrpPaise: mrp as number,
      ratePaise: rate as number,
      gstRateBps: 500,
      ...computeLine(qty as number, rate as number, 500, false),
    };
  });
  const billing: PartySnapshot = {
    name: "Firstclub Technology PVT. LTD",
    gstin: "29AAGCF0834Q1Z4",
    addressLines: [
      "Block No. 1, Survey No 27/1&2, Devalapura Village",
      "Anugondanahalli, Hoskote",
      "Bengaluru Rural",
      "Karnataka 560067",
    ],
    stateName: "Karnataka",
    stateCode: "29",
    contactName: "Procurement team",
    contactPhone: "9800000000",
    email: null,
  };
  const today = istDay();
  return poDoc(
    {
      title: "Purchase Order",
      number: "PO-26111501-SAMPLEHSK",
      dateYmd: today,
      releaseYmd: today,
      deliveryYmd: addDays(today, 2),
      expiryYmd: addDays(today, 2 + tpl.expiryDaysAfterDelivery),
      statusText: "APPROVED",
      revisionNote: null,
      showOrderedColumn: false,
      vendor: tpl.vendor,
      billing,
      shipping: { ...billing, branchName: "Hoskote Warehouse", branchCode: "HSK" },
      branchSummary: null,
      interState: false,
      lines,
      totals: sumTaxes(lines),
      template: tpl,
      clientLogoUri: null,
      qrDataUri: await qr("SAMPLE PURCHASE ORDER"),
    },
    "sample-purchase-order.pdf",
  );
}

export async function buildSampleInvoiceHtml(tpl: InvoiceTemplate) {
  const rows: Array<[string, number, number, number]> = [
    ["CP Samosa 100G", 106, 1750, 500],
    ["CP Premium Veg Puff 120G", 113, 2400, 500],
    ["CP Walnut Brownie 100G", 17, 4805, 500],
    ["CP Soft Pav 80G", 240, 800, 0],
  ];
  const lines = rows.map(([name, qty, rate, bps]) => ({
    name,
    hsn: "1905",
    qty,
    uom: "EA",
    ratePaise: rate,
    gstRateBps: bps,
    ...computeLine(qty, rate, bps, false),
  }));
  const party: PartySnapshot = {
    name: "MOUNTAIN TRAIL FOODS PRIVATE LIMITED",
    branchName: "Panathur",
    branchCode: "PNT",
    gstin: "29AAFCM5807R1ZP",
    addressLines: ["Sy No 287, Varthur, Panathur B.O", "Bengaluru Urban", "Karnataka 560103"],
    stateName: "Karnataka",
    stateCode: "29",
    contactName: null,
    contactPhone: "9030438489",
    email: null,
  };
  const today = istDay();
  return invoiceDoc(
    {
      number: `${tpl.numberPrefix}/26-27/0001`,
      dateYmd: today,
      statusWatermark: null,
      poNumber: "PO-26111501-SAMPLEPNT",
      poDateYmd: today,
      eWayBillNo: "331012345678",
      vehicleNo: "KA01AB1234",
      transporterName: "Sample Logistics",
      lrNo: "LR-1001",
      lrDateYmd: today,
      remarks: null,
      billing: { ...party, branchName: undefined },
      shipping: party,
      lines,
      totals: sumTaxes(lines),
      template: tpl,
      logoUri: await imageDataUri(tpl.logoPath),
    },
    "sample-invoice.pdf",
  );
}
