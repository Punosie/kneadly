import "server-only";
import * as pdfMakeNs from "pdfmake";
import * as vfsNs from "pdfmake/build/vfs_fonts";
import type {
  Column,
  Content,
  ContentTable,
  CustomTableLayout,
  TableCell,
  TDocumentDefinitions,
} from "pdfmake/interfaces";
import { amountInWords } from "../domain/amount-in-words";
import { formatDay, formatDayDoc } from "../domain/dates";
import { formatRate, gstSummary } from "../domain/gst";
import { formatPaise } from "../domain/money";
import type { kitchenBoard } from "../queries/insights";
import type { PartySnapshot } from "../services/snapshots";
import { log } from "../log";
import type { InvoiceDocData } from "./invoice";
import type { PoDocData } from "./purchase-order";

/**
 * PDF rendering in plain JavaScript (pdfmake), so documents work on serverless hosts without a browser.
 * The HTML renderers (purchase-order.ts, invoice.ts, kitchen.ts) stay for in-app previews; these
 * layouts mirror them and take the same data.
 */

type KitchenBoard = Awaited<ReturnType<typeof kitchenBoard>>;
export type PdfSource =
  | { kind: "po"; data: PoDocData }
  | { kind: "invoice"; data: InvoiceDocData }
  | { kind: "kitchen"; data: KitchenBoard };

// pdfmake is CommonJS and exports a single instance; unwrap whichever interop shape the loader gives us.
type PdfMake = typeof pdfMakeNs & {
  sharedVirtualfs: { writeFileSync(name: string, content: Buffer): void };
};
const pdfMake = ((pdfMakeNs as unknown as { default?: PdfMake }).default ?? pdfMakeNs) as PdfMake;
const vfs = ((vfsNs as unknown as { default?: Record<string, string> }).default ?? vfsNs) as Record<
  string,
  string
>;

let ready = false;
function setup() {
  if (ready) return;
  // Roboto ships with pdfmake as base64 (no files to trace on serverless) and includes the ₹ glyph.
  for (const name of [
    "Roboto-Regular.ttf",
    "Roboto-Medium.ttf",
    "Roboto-Italic.ttf",
    "Roboto-MediumItalic.ttf",
  ]) {
    pdfMake.sharedVirtualfs.writeFileSync(name, Buffer.from(vfs[name], "base64"));
  }
  pdfMake.setFonts({
    Roboto: {
      normal: "Roboto-Regular.ttf",
      bold: "Roboto-Medium.ttf",
      italics: "Roboto-Italic.ttf",
      bolditalics: "Roboto-MediumItalic.ttf",
    },
  });
  // Documents are self-contained: images arrive as data URIs, nothing is fetched or read from disk.
  pdfMake.setUrlAccessPolicy(() => false);
  pdfMake.setLocalAccessPolicy(() => false);
  ready = true;
}

export async function renderPdf(src: PdfSource): Promise<Buffer> {
  setup();
  const started = performance.now();
  const def =
    src.kind === "po"
      ? poDoc(src.data)
      : src.kind === "invoice"
        ? invoiceDoc(src.data)
        : kitchenDoc(src.data);
  const buf = Buffer.from(await pdfMake.createPdf(def).getBuffer());
  log.debug(
    { ms: Math.round(performance.now() - started), bytes: buf.length, kind: src.kind },
    "PDF rendered",
  );
  return buf;
}

// ---------------------------------------------------------------- helpers

const MM = 2.8346;
const PAGE_MARGINS: [number, number, number, number] = [9 * MM, 10 * MM, 9 * MM, 10 * MM];

/** Mixes `pct`% of `hex` into white, like CSS color-mix(in srgb, hex pct%, white). */
function tint(hex: string, pct: number, base = "#ffffff"): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex);
  const b = p(base);
  return `#${a
    .map((v, i) =>
      Math.round(v * (pct / 100) + b[i] * (1 - pct / 100))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** pdfmake (via pdfkit) reads PNG and JPEG only. */
function img(uri: string | null | undefined): string | null {
  return uri && /^data:image\/(png|jpe?g);base64,/i.test(uri) ? uri : null;
}

function grid(color: string, width = 0.6, pad: [number, number] = [4, 3]): CustomTableLayout {
  return {
    hLineWidth: () => width,
    vLineWidth: () => width,
    hLineColor: () => color,
    vLineColor: () => color,
    paddingLeft: () => pad[0],
    paddingRight: () => pad[0],
    paddingTop: () => pad[1],
    paddingBottom: () => pad[1],
  };
}

const bare: CustomTableLayout = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingLeft: () => 0,
  paddingRight: () => 4,
  paddingTop: () => 1.5,
  paddingBottom: () => 1.5,
};

const num = (text: string, extra: Partial<Record<string, unknown>> = {}): TableCell =>
  ({ text, alignment: "right", noWrap: true, ...extra }) as TableCell;
const empty = (n: number): TableCell[] => Array.from({ length: n }, () => "");

function doc(
  title: string,
  content: Content[],
  extra: Partial<TDocumentDefinitions> = {},
): TDocumentDefinitions {
  return {
    info: { title },
    pageSize: "A4",
    pageMargins: PAGE_MARGINS,
    defaultStyle: { font: "Roboto", fontSize: 7.2, color: "#1a1a1a", lineHeight: 1.15 },
    content,
    ...extra,
  };
}

// ---------------------------------------------------------------- purchase order

function poParty(p: PartySnapshot, isShip: boolean): Content {
  const lines: Content[] = [
    {
      text: [
        { text: "Buyer Name: ", bold: true },
        p.name,
        isShip && p.branchName ? ` (${p.branchName}, ${p.branchCode})` : "",
      ],
    },
  ];
  if (p.gstin) lines.push({ text: [{ text: "Buyer GST: ", bold: true }, p.gstin] });
  lines.push({ text: p.addressLines.join(", ") });
  if (p.contactName || p.contactPhone)
    lines.push({
      text: [
        { text: "Contact: ", bold: true },
        [p.contactName, p.contactPhone].filter(Boolean).join(", "),
      ],
    });
  return { stack: lines, margin: [2, 2, 2, 2], lineHeight: 1.35 };
}

function poDoc(d: PoDocData): TDocumentDefinitions {
  const t = d.template;
  const ordered = d.showOrderedColumn;
  const line = grid("#555");
  const kv = (rows: Array<[string, string]>): ContentTable => ({
    table: {
      widths: ["36%", "*"],
      body: rows.map(([k, v]) => [{ text: k, bold: true, fillColor: "#fafafa" }, v]),
    },
    layout: line,
  });
  const pct = (bps: number, half: boolean) => formatRate(half ? bps / 2 : bps);
  const taxCell = (amt: number, rate: string): TableCell =>
    ({ stack: [formatPaise(amt), `(${rate})`], alignment: "right", fontSize: 6.4 }) as TableCell;
  const logo = t.showClientLogo ? img(d.clientLogoUri) : null;
  const qr = img(d.qrDataUri);

  const header: TableCell[] = [
    "Sr.",
    "Item Description",
    "SKU Code",
    "HSN",
    "COO",
    ...(ordered ? ["Ordered"] : []),
    "Qty",
    "MRP",
    "Unit Cost",
    "Taxable Value",
    "CGST",
    "SGST",
    "IGST",
    "CESS",
    "Total",
  ].map(
    (h) =>
      ({
        text: h,
        bold: true,
        fontSize: 6.8,
        alignment: "center",
        fillColor: tint(t.accent, 9),
      }) as TableCell,
  );
  const rows: TableCell[][] = d.lines.map((l, i) => [
    String(i + 1),
    l.name,
    l.sku ?? "-",
    l.hsn,
    "Nil",
    ...(ordered ? [num(l.orderedQty.toFixed(2))] : []),
    num(l.qty.toFixed(2)),
    num(l.mrpPaise != null ? formatPaise(l.mrpPaise) : "-"),
    num(formatPaise(l.ratePaise)),
    num(formatPaise(l.taxablePaise)),
    taxCell(l.cgstPaise, l.igstPaise ? "0%" : pct(l.gstRateBps, true)),
    taxCell(l.sgstPaise, l.igstPaise ? "0%" : pct(l.gstRateBps, true)),
    taxCell(l.igstPaise, l.igstPaise ? pct(l.gstRateBps, false) : "0%"),
    taxCell(0, "0%"),
    num(formatPaise(l.totalPaise), { bold: true }),
  ]);
  // Fixed columns plus a flexible description; with 2pt cell padding this fits the A4 content width (~544pt).
  const widths = [12, "*", 46, 34, 16, ...(ordered ? [27] : []), 27, 28, 28, 34, 28, 28, 28, 22, 38];

  const rightColumns: Column[] = [{ width: "*", text: "" }];
  if (logo) rightColumns.push({ width: 98, image: logo, fit: [98, 35], margin: [0, 14, 8, 0] });
  if (qr) rightColumns.push({ width: 63, image: qr, fit: [63, 63] });

  const content: Content[] = [
    {
      columns: [
        {
          width: "*",
          stack: [
            {
              table: {
                body: [
                  [{ text: "Date", bold: true }, d.dateYmd],
                  [
                    {
                      text: [
                        {
                          text: d.title === "Purchase Order" ? "Purchase Order No." : "Order No.",
                          bold: true,
                        },
                        "\n",
                        d.number,
                      ],
                      colSpan: 2,
                      alignment: "center",
                    },
                    "",
                  ],
                ],
              },
              layout: grid("#444", 0.6, [5, 3]),
            },
          ],
        },
        {
          width: "auto",
          table: {
            body: [
              [{ text: d.title, fontSize: 16, bold: true, color: "#111", noWrap: true, margin: [12, 4, 12, 4] }],
            ],
          },
          layout: grid(t.accent, 1.5),
        },
        {
          width: "*",
          columns: rightColumns,
        },
      ],
      columnGap: 8,
      margin: [0, 0, 0, 9],
    },
  ];

  if (d.revisionNote) {
    content.push({
      table: {
        widths: ["*"],
        body: [
          [
            {
              text: [{ text: "Revised purchase order. ", bold: true }, d.revisionNote],
              fillColor: tint(t.accent, 6),
            },
          ],
        ],
      },
      layout: grid(t.accent, 0.8, [6, 4]),
      margin: [0, 0, 0, 9],
    });
  }

  content.push({
    columns: [
      {
        stack: [
          { text: "Vendor Details", bold: true, fontSize: 7.5, margin: [0, 0, 0, 3] },
          kv([
            ["Name:", d.vendor.name.toUpperCase()],
            ["Address:", d.vendor.addressLines.join(" ")],
            ["GSTIN:", d.vendor.gstin],
            ["PAN:", d.vendor.pan],
            ["Contact Person:", d.vendor.contactPerson],
            ["Contact Email:", d.vendor.contactEmail],
            ["Contact Phone:", d.vendor.contactPhone],
          ]),
        ],
      },
      {
        stack: [
          { text: "PO Details", bold: true, fontSize: 7.5, margin: [0, 0, 0, 3] },
          kv([
            ["PO No:", d.number],
            ["PO Date:", d.dateYmd],
            ["PO Release Date:", d.releaseYmd],
            ["Payment Terms:", t.paymentTerms],
            ["Expected Delivery Date:", d.deliveryYmd],
            ["PO Expiry Date:", d.expiryYmd],
            ["Status:", d.statusText],
          ]),
        ],
      },
    ],
    columnGap: 12,
    margin: [0, 0, 0, 9],
  });

  content.push({
    table: {
      widths: ["*", "*"],
      body: [
        [
          { text: "Billing Address", bold: true, fontSize: 7.5, fillColor: tint(t.accent, 7) },
          { text: "Shipping Address", bold: true, fontSize: 7.5, fillColor: tint(t.accent, 7) },
        ],
        [
          poParty(d.billing, false),
          d.shipping
            ? poParty(d.shipping, true)
            : {
                text: `Delivered to ${d.branchSummary?.length ?? 0} branches, listed below.`,
                margin: [2, 2, 2, 2],
              },
        ],
      ],
    },
    layout: grid("#555", 0.6, [6, 4]),
    margin: [0, 0, 0, 9],
    unbreakable: true,
  });

  if (d.branchSummary) {
    const th = (text: string, right = false): TableCell =>
      ({
        text,
        bold: true,
        fillColor: tint(t.accent, 9),
        alignment: right ? "right" : "left",
      }) as TableCell;
    content.push({
      table: {
        widths: ["*", "*", "auto", "auto"],
        headerRows: 1,
        body: [
          [th("Branch"), th("Purchase order"), th("Status"), th("Total (INR)", true)],
          ...d.branchSummary.map((b) => [
            `${b.name} (${b.code})`,
            b.poNumber,
            b.status,
            num(formatPaise(b.totalPaise)),
          ]),
        ],
      },
      layout: grid("#555", 0.6, [5, 3]),
      margin: [0, 0, 0, 9],
    });
  }

  content.push({
    table: { headerRows: 1, dontBreakRows: true, widths, body: [header, ...rows] },
    layout: grid("#555", 0.6, [2, 3]),
    fontSize: 6.8,
  });

  const gstLabel =
    d.interState === true
      ? "IGST"
      : d.interState === "mixed"
        ? "GST (CGST + SGST + IGST)"
        : "GST (CGST + SGST)";
  content.push({
    columns: [
      {
        width: "52%",
        table: {
          widths: ["*", "auto"],
          body: [
            [{ text: "Taxable Value (INR)", bold: true }, num(formatPaise(d.totals.taxablePaise))],
            [
              { text: gstLabel, bold: true },
              num(formatPaise(d.totals.cgstPaise + d.totals.sgstPaise + d.totals.igstPaise)),
            ],
            [
              { text: "Grand Total (INR)", bold: true },
              num(formatPaise(d.totals.totalPaise), { bold: true }),
            ],
          ],
        },
        layout: grid("#555", 0.6, [6, 4]),
      },
      { width: "*", text: "" },
    ],
    margin: [0, 9, 0, 0],
    unbreakable: true,
  });

  content.push({
    table: {
      widths: ["*"],
      body: [
        [
          {
            text: `Amount in Words: ${amountInWords(d.totals.totalPaise)}`,
            bold: true,
            fontSize: 7.9,
          },
        ],
      ],
    },
    layout: grid("#555", 0.6, [8, 7]),
    margin: [0, 9, 0, 0],
    unbreakable: true,
  });

  const sign = (label: string): TableCell =>
    ({
      stack: [
        { text: label, alignment: "center", fontSize: 7.9 },
        {
          canvas: [
            { type: "line", x1: 0, y1: 0, x2: 100, y2: 0, lineWidth: 0.6, lineColor: "#333" },
          ],
          alignment: "center",
          margin: [0, 42, 0, 0],
        },
      ],
      margin: [0, 4, 0, 8],
    }) as TableCell;
  content.push({
    table: {
      widths: ["*", "*", "*"],
      body: [[sign("Prepared By"), sign("Verified By"), sign("Authorised Signature")]],
    },
    layout: grid("#555"),
    margin: [0, 9, 0, 0],
    unbreakable: true,
  });

  content.push({
    text: `Note: ${t.footerNote}`,
    italics: true,
    color: "#444",
    fontSize: 6.8,
    margin: [0, 8, 0, 4],
  });
  if (t.terms.length) {
    content.push({
      text: "The PO is subject to the following terms and conditions:",
      bold: true,
      fontSize: 7.9,
      margin: [0, 4, 0, 3],
    });
    content.push({ ol: t.terms, lineHeight: 1.35 });
  }

  return doc(`${d.title} ${d.number}`, content);
}

// ---------------------------------------------------------------- invoice

function invParty(p: PartySnapshot, isShip: boolean): Content {
  const out: Content[] = [
    { text: isShip && p.branchName ? p.branchName : p.name, bold: true, fontSize: 8.6 },
  ];
  if (isShip && p.branchName) out.push(p.name);
  out.push(...p.addressLines);
  const contact = [p.email, p.contactPhone].filter(Boolean).join(" ");
  if (contact) out.push(contact);
  if (p.gstin) out.push({ text: `GSTIN : ${p.gstin}`, bold: true });
  return { stack: out, margin: [6, 3, 6, 6], fontSize: 7.9, lineHeight: 1.4 };
}

function invoiceDoc(d: InvoiceDocData): TDocumentDefinitions {
  const t = d.template;
  const frame = grid("#333", 0.7, [0, 0]);
  const line = grid("#333", 0.6, [3, 3]);
  const summary = gstSummary(d.lines);
  const totalQty = d.lines.reduce((s, l) => s + l.qty, 0);
  const totalGst = d.totals.cgstPaise + d.totals.sgstPaise + d.totals.igstPaise;
  const pct = (bps: number) => {
    const v = bps / 100;
    return v === 0 ? ".0" : String(v);
  };
  const logo = img(d.logoUri);
  const block = (
    body: TableCell[][],
    widths: Array<string | number> = ["*"],
    layout = frame,
  ): Content => ({ table: { widths, body }, layout });
  const metaTable = (rows: Array<[string, string, boolean?]>): Content => ({
    table: {
      widths: [78, 10, "*"],
      body: rows.map(([k, v, b]) => [{ text: k, bold: !!b }, ":", { text: v, bold: !!b }]),
    },
    layout: bare,
    fontSize: 7.9,
    margin: [9, 6, 9, 6],
  });

  const th = (text: string, extra: Record<string, unknown> = {}): TableCell =>
    ({
      text,
      bold: true,
      fontSize: 6.8,
      alignment: "center",
      fillColor: tint(t.accent, 6),
      ...extra,
    }) as TableCell;
  const itemsHeader: TableCell[][] = [
    [
      th("Srl", { rowSpan: 2 }),
      th("Item Name", { rowSpan: 2 }),
      th("HSN Code", { rowSpan: 2 }),
      th("Qty", { rowSpan: 2 }),
      th("Uom", { rowSpan: 2 }),
      th("Rate", { rowSpan: 2 }),
      th("Rate (Without Tax)", { rowSpan: 2 }),
      th("Amount (Without Tax)", { rowSpan: 2 }),
      th("CGST", { colSpan: 2 }),
      "",
      th("SGST", { colSpan: 2 }),
      "",
      th("IGST", { colSpan: 2 }),
      "",
      th("Total", { rowSpan: 2 }),
    ],
    [...empty(8), th("%"), th("Amt"), th("%"), th("Amt"), th("%"), th("Amt"), ""],
  ];
  const itemRows: TableCell[][] = d.lines.map((l, i) => [
    { text: String(i + 1), alignment: "center" },
    l.name,
    { text: l.hsn, alignment: "center" },
    num(l.qty.toFixed(2)),
    l.uom,
    num(formatPaise(l.ratePaise)),
    num(formatPaise(l.ratePaise)),
    num(formatPaise(l.taxablePaise)),
    num(l.igstPaise ? ".0" : pct(l.gstRateBps / 2)),
    num(formatPaise(l.cgstPaise)),
    num(l.igstPaise ? ".0" : pct(l.gstRateBps / 2)),
    num(formatPaise(l.sgstPaise)),
    num(l.igstPaise ? pct(l.gstRateBps) : ".0"),
    num(formatPaise(l.igstPaise)),
    num(formatPaise(l.totalPaise)),
  ]);
  const b = { bold: true };
  const totalRow: TableCell[] = [
    { text: "TOTAL", colSpan: 3, alignment: "center", bold: true },
    "",
    "",
    num(totalQty.toFixed(1), b),
    "",
    "",
    "",
    num(formatPaise(d.totals.taxablePaise), b),
    "",
    num(formatPaise(d.totals.cgstPaise), b),
    "",
    num(formatPaise(d.totals.sgstPaise), b),
    "",
    num(formatPaise(d.totals.igstPaise), b),
    num(formatPaise(d.totals.totalPaise), b),
  ];

  const gstTh = (text: string, extra: Record<string, unknown> = {}): TableCell =>
    ({ text, bold: true, alignment: "center", ...extra }) as TableCell;
  const gstTable: Content = {
    table: {
      widths: ["*", "auto", "*", "auto", "*", "auto", "*", "*"],
      body: [
        [
          gstTh("GST Summary\nTaxable Value", { rowSpan: 2 }),
          gstTh("CGST", { colSpan: 2 }),
          "",
          gstTh("SGST", { colSpan: 2 }),
          "",
          gstTh("IGST", { colSpan: 2 }),
          "",
          gstTh("Total GST", { rowSpan: 2 }),
        ],
        [
          "",
          gstTh("%"),
          gstTh("Amount"),
          gstTh("%"),
          gstTh("Amount"),
          gstTh("%"),
          gstTh("Amount"),
          "",
        ],
        ...summary.map((r) => [
          num(formatPaise(r.taxablePaise)),
          num(r.igstPaise ? ".0" : pct(r.gstRateBps / 2)),
          num(formatPaise(r.cgstPaise)),
          num(r.igstPaise ? ".0" : pct(r.gstRateBps / 2)),
          num(formatPaise(r.sgstPaise)),
          num(r.igstPaise ? pct(r.gstRateBps) : ".0"),
          num(formatPaise(r.igstPaise)),
          num(formatPaise(r.cgstPaise + r.sgstPaise + r.igstPaise)),
        ]),
        [
          num(formatPaise(d.totals.taxablePaise), b),
          "",
          num(formatPaise(d.totals.cgstPaise), b),
          "",
          num(formatPaise(d.totals.sgstPaise), b),
          "",
          num(formatPaise(d.totals.igstPaise), b),
          num(formatPaise(totalGst), b),
        ],
      ],
    },
    layout: grid("#333", 0.6, [3, 1.5]),
    fontSize: 6.8,
    margin: [5, 5, 5, 5],
  };
  const amounts: Content = {
    table: {
      widths: ["55%", 8, "*"],
      body: [
        [{ text: "Before Tax Value", bold: true }, ":", num(formatPaise(d.totals.taxablePaise), b)],
        [{ text: "Total GST", bold: true }, ":", num(formatPaise(totalGst))],
        [{ text: "Round Off", bold: true }, ":", num("0.00")],
        [
          { text: "Total Amount", bold: true, fontSize: 10.5 },
          { text: ":", fontSize: 10.5 },
          num(`₹ ${formatPaise(d.totals.totalPaise)}`, { bold: true, fontSize: 10.5 }),
        ],
      ],
    },
    layout: { ...bare, paddingTop: () => 3, paddingBottom: () => 3 },
    fontSize: 8.6,
    margin: [10, 6, 10, 6],
  };
  const bank: Content = {
    stack: [
      { text: "Bank Details", bold: true, alignment: "center", margin: [0, 2, 0, 2] },
      {
        canvas: [{ type: "line", x1: 0, y1: 0, x2: 230, y2: 0, lineWidth: 0.6, lineColor: "#333" }],
      },
      {
        table: {
          widths: ["auto", 8, "*"],
          body: [
            ["Account No", ":", t.bank.accountNo],
            ["Account Name", ":", t.bank.accountName],
            ["Bank Name", ":", t.bank.bankName],
            ["Branch Name", ":", t.bank.branchName],
            ["IFSC Code", ":", t.bank.ifsc],
          ],
        },
        layout: bare,
        margin: [5, 3, 5, 4],
        fontSize: 7.5,
      },
    ],
  };
  const signatory: Content = {
    stack: [
      { text: `For ${t.vendor.name}`, fontSize: 9, alignment: "center" },
      {
        canvas: [{ type: "line", x1: 0, y1: 0, x2: 190, y2: 0, lineWidth: 0.6, lineColor: "#333" }],
        alignment: "center",
        margin: [0, 46, 0, 2],
      },
      { text: t.signatoryLabel, alignment: "center" },
    ],
    margin: [8, 6, 8, 6],
  };

  const content: Content[] = [
    block([
      [
        {
          columns: [
            { width: 112, stack: logo ? [{ image: logo, fit: [105, 52] }] : [{ text: "" }] },
            {
              width: "*",
              alignment: "center",
              stack: [
                { text: t.vendor.name, fontSize: 16, bold: true, margin: [0, 0, 0, 2] },
                ...t.vendor.addressLines.map((l) => ({ text: l, fontSize: 7.5 })),
                ...(t.vendor.fssai
                  ? [{ text: `FSSAI LICENSE : ${t.vendor.fssai}`, fontSize: 7.5, bold: true }]
                  : []),
                { text: `GSTIN : ${t.vendor.gstin}`, fontSize: 7.5, bold: true },
              ],
            },
          ],
          margin: [8, 6, 8, 6],
        },
      ],
    ]),
    block([
      [
        {
          columns: [
            { width: "*", text: "" },
            { width: "auto", text: "TAX INVOICE", bold: true, fontSize: 12 },
            {
              width: "*",
              text: t.copyLabel,
              alignment: "right",
              fontSize: 8.3,
              margin: [0, 2, 0, 0],
            },
          ],
          margin: [8, 3, 8, 3],
        },
      ],
    ]),
    block(
      [
        [
          metaTable([
            ["Invoice No", d.number, true],
            ["Invoice Date", formatDayDoc(d.dateYmd), true],
            ["State", t.vendor.stateName],
            ["DestPlace", d.shipping.stateName ?? ""],
            ["LR date", d.lrDateYmd ? formatDayDoc(d.lrDateYmd) : ""],
            ["Remarks", d.remarks ?? ""],
          ]),
          metaTable([
            ["PO No", d.poNumber],
            ["PO Date", formatDayDoc(d.poDateYmd)],
            ["E Way No", d.eWayBillNo ?? ""],
            ["Vehicle No", d.vehicleNo ?? ""],
            ["Transporter Name", d.transporterName ?? ""],
            ["LR No", d.lrNo ?? ""],
          ]),
        ],
      ],
      ["*", "*"],
    ),
    block(
      [
        [
          {
            text: "Billed To :",
            bold: true,
            fontSize: 7.2,
            fillColor: tint(t.accent, 7, "#f3efe6"),
            margin: [4, 2, 4, 2],
          },
          {
            text: "Shipped To :",
            bold: true,
            fontSize: 7.2,
            fillColor: tint(t.accent, 7, "#f3efe6"),
            margin: [4, 2, 4, 2],
          },
        ],
        [invParty(d.billing, false), invParty(d.shipping, true)],
      ],
      ["*", "*"],
    ),
    {
      table: {
        headerRows: 2,
        dontBreakRows: true,
        widths: [14, "*", 38, 28, 18, 28, 32, 38, 14, 28, 14, 28, 14, 28, 40],
        body: [...itemsHeader, ...itemRows, totalRow],
      },
      layout: line,
    },
    block([
      [
        {
          text: [`Amount in Words : `, { text: amountInWords(d.totals.totalPaise), bold: true }],
          fontSize: 7.5,
          margin: [6, 4, 6, 4],
        },
      ],
    ]),
    { ...(block([[gstTable, amounts]], ["53%", "*"]) as ContentTable), unbreakable: true },
    { ...(block([[bank, signatory]], ["45%", "*"]) as ContentTable), unbreakable: true },
    block([[{ text: t.certification, alignment: "center", fontSize: 6.4, margin: [4, 2, 4, 2] }]]),
    block([[{ text: `Declaration : ${t.declaration}`, fontSize: 6.4, margin: [4, 2, 4, 2] }]]),
  ];

  return doc(`Tax Invoice ${d.number}`, content, {
    watermark: d.statusWatermark
      ? {
          text: d.statusWatermark,
          color: "#b42318",
          opacity: 0.14,
          bold: true,
          fontSize: 90,
          angle: -24,
        }
      : undefined,
  });
}

// ---------------------------------------------------------------- kitchen sheet

function kitchenDoc(board: KitchenBoard): TDocumentDefinitions {
  const th = (text: string, right = false): TableCell =>
    ({ text, bold: true, fillColor: "#eef2fa", alignment: right ? "right" : "left" }) as TableCell;
  const body: TableCell[][] = [
    [
      th("Done"),
      th("Product"),
      th("To bake", true),
      th("Awaiting", true),
      th("Prepared", true),
      th("Branches"),
    ],
  ];
  let lastCat = "";
  for (const r of board.rows) {
    if (r.category !== lastCat) {
      lastCat = r.category;
      body.push([{ text: r.category, colSpan: 6, bold: true, fillColor: "#f6f6f6" }, ...empty(5)]);
    }
    body.push([
      "",
      {
        stack: [
          { text: r.name, bold: true },
          { text: `${r.code}, shelf life ${r.shelfLifeHours} h`, color: "#555" },
        ],
      },
      num(r.toBake ? String(r.toBake) : "", { bold: true, fontSize: 10.5 }),
      num(r.awaiting ? String(r.awaiting) : ""),
      num(r.ready ? String(r.ready) : ""),
      {
        text: r.branches
          .map(
            (x) =>
              `${x.client} ${x.code}: ${x.qty}${x.stage === "pending" ? " (pending)" : x.stage === "ready" ? " (ready)" : ""}`,
          )
          .join(", "),
        color: "#444",
        fontSize: 7.2,
      },
    ]);
  }
  return doc(
    `Kitchen sheet ${board.day}`,
    [
      {
        text: `Kitchen sheet for ${formatDay(board.day)}`,
        fontSize: 15,
        bold: true,
        margin: [0, 0, 0, 2],
      },
      {
        text: `${board.totals.purchaseOrders} branch orders. To bake: ${board.totals.toBake} pieces. Awaiting confirmation: ${board.totals.awaiting}. Already prepared: ${board.totals.ready}.`,
        color: "#555",
        fontSize: 8.3,
        margin: [0, 0, 0, 10],
      },
      {
        table: { headerRows: 1, widths: [22, "*", 44, 44, 44, "*"], body },
        layout: grid("#555", 0.6, [5, 4]),
        fontSize: 8.3,
      },
    ],
    { pageOrientation: "portrait" },
  );
}
