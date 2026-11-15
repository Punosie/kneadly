import { amountInWords } from "../domain/amount-in-words";
import { formatRate } from "../domain/gst";
import { formatPaise } from "../domain/money";
import type { POTemplate } from "../services/templates";
import type { PartySnapshot } from "../services/snapshots";
import { BASE_CSS, documentShell, html, raw } from "./html";

export interface PoDocLine {
  name: string;
  sku: string | null;
  hsn: string;
  uom: string;
  orderedQty: number;
  qty: number;
  mrpPaise: number | null;
  ratePaise: number;
  gstRateBps: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
}

export interface PoDocData {
  title: string; // "Purchase Order" or "Gross Purchase Order"
  number: string;
  dateYmd: string;
  releaseYmd: string;
  deliveryYmd: string;
  expiryYmd: string;
  statusText: string;
  revisionNote: string | null;
  showOrderedColumn: boolean;
  vendor: POTemplate["vendor"];
  billing: PartySnapshot;
  shipping: PartySnapshot | null; // null for gross PO
  branchSummary: Array<{ name: string; code: string; poNumber: string; status: string; totalPaise: number }> | null;
  interState: boolean | "mixed";
  lines: PoDocLine[];
  totals: { taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; totalPaise: number };
  template: POTemplate;
  clientLogoUri: string | null;
  qrDataUri: string | null;
}

const CSS = `${BASE_CSS}
.top { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; margin-bottom: 12px; }
.idbox td { border: 1px solid #444; padding: 4px 7px; }
.idbox .lbl { font-weight: 700; width: 64px; }
.title { justify-self: center; border: 2px solid var(--accent); padding: 9px 22px; font-size: 22px; font-weight: 700; color: #111; white-space: nowrap; }
.top-right { justify-self: end; display: flex; gap: 10px; align-items: center; }
.top-right img.logo { max-height: 46px; max-width: 130px; object-fit: contain; }
.top-right img.qr { width: 84px; height: 84px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 12px; }
.section-title { font-weight: 700; font-size: 10px; margin: 0 0 4px; }
.kv td { border: 1px solid #555; padding: 4px 6px; }
.kv td.k { font-weight: 700; width: 36%; background: #fafafa; }
.addr { border: 1px solid #555; margin-bottom: 12px; display: grid; grid-template-columns: 1fr 1fr; }
.addr > div { padding: 0; }
.addr > div + div { border-left: 1px solid #555; }
.addr h4 { margin: 0; padding: 5px 8px; border-bottom: 1px solid #555; font-size: 10px; background: color-mix(in srgb, var(--accent) 7%, white); }
.addr p { margin: 6px 8px; line-height: 1.45; }
.items th { border: 1px solid #555; padding: 5px 4px; font-size: 9px; background: color-mix(in srgb, var(--accent) 9%, white); }
.items td { border: 1px solid #555; padding: 4px; }
.items td.sm { font-size: 8.5px; }
.totals { width: 52%; margin-top: 12px; }
.totals td { border: 1px solid #555; padding: 5px 8px; }
.totals td.k { font-weight: 700; }
.words { border: 1px solid #555; padding: 9px 10px; margin-top: 12px; font-weight: 700; font-size: 10.5px; }
.sign { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid #555; margin-top: 12px; }
.sign > div { height: 92px; padding: 10px; text-align: center; position: relative; font-size: 10.5px; }
.sign > div + div { border-left: 1px solid #555; }
.sign > div::after { content: ""; position: absolute; left: 18%; right: 18%; bottom: 18px; border-top: 1px solid #333; }
.note { font-style: italic; color: #444; margin: 10px 0 6px; font-size: 9px; }
.terms h5 { margin: 6px 0 4px; font-size: 10.5px; }
.terms ol { margin: 0; padding-left: 20px; line-height: 1.45; }
.revision { border: 1px solid var(--accent); background: color-mix(in srgb, var(--accent) 6%, white); padding: 6px 9px; margin-bottom: 12px; }
.branches th, .branches td { border: 1px solid #555; padding: 4px 6px; }
.branches th { background: color-mix(in srgb, var(--accent) 9%, white); text-align: left; }
`;

function party(p: PartySnapshot, isShip: boolean) {
  return html`<p><b>Buyer Name:</b> ${p.name}${isShip && p.branchName ? html` (${p.branchName}, ${p.branchCode})` : ""}<br/>
  ${p.gstin ? html`<b>Buyer GST:</b> ${p.gstin}<br/>` : ""}
  ${p.addressLines.join(", ")}
  ${p.contactName || p.contactPhone ? html`<br/><b>Contact:</b> ${[p.contactName, p.contactPhone].filter(Boolean).join(", ")}` : ""}</p>`;
}

const pct = (bps: number, half: boolean) => formatRate(half ? bps / 2 : bps);

export function renderPurchaseOrder(d: PoDocData): string {
  const t = d.template;
  const ordered = d.showOrderedColumn;
  const body = html`<div class="screen-page" style="--accent:${raw(t.accent)}">
  <div class="top">
    <table class="idbox" style="width:auto">
      <tr><td class="lbl">Date</td><td>${d.dateYmd}</td></tr>
      <tr><td colspan="2" class="c"><b>${d.title === "Purchase Order" ? "Purchase Order No." : "Order No."}</b><br/>${d.number}</td></tr>
    </table>
    <div class="title">${d.title}</div>
    <div class="top-right">
      ${t.showClientLogo && d.clientLogoUri ? html`<img class="logo" src="${raw(d.clientLogoUri)}" alt=""/>` : ""}
      ${d.qrDataUri ? html`<img class="qr" src="${raw(d.qrDataUri)}" alt=""/>` : ""}
    </div>
  </div>

  ${d.revisionNote ? html`<div class="revision"><b>Revised purchase order.</b> ${d.revisionNote}</div>` : ""}

  <div class="pair">
    <div><p class="section-title">Vendor Details</p>
      <table class="kv">
        <tr><td class="k">Name:</td><td>${d.vendor.name.toUpperCase()}</td></tr>
        <tr><td class="k">Address:</td><td>${d.vendor.addressLines.join(" ")}</td></tr>
        <tr><td class="k">GSTIN:</td><td>${d.vendor.gstin}</td></tr>
        <tr><td class="k">PAN:</td><td>${d.vendor.pan}</td></tr>
        <tr><td class="k">Contact Person:</td><td>${d.vendor.contactPerson}</td></tr>
        <tr><td class="k">Contact Email:</td><td>${d.vendor.contactEmail}</td></tr>
        <tr><td class="k">Contact Phone:</td><td>${d.vendor.contactPhone}</td></tr>
      </table>
    </div>
    <div><p class="section-title">PO Details</p>
      <table class="kv">
        <tr><td class="k">PO No:</td><td>${d.number}</td></tr>
        <tr><td class="k">PO Date:</td><td>${d.dateYmd}</td></tr>
        <tr><td class="k">PO Release Date:</td><td>${d.releaseYmd}</td></tr>
        <tr><td class="k">Payment Terms:</td><td>${t.paymentTerms}</td></tr>
        <tr><td class="k">Expected Delivery Date:</td><td>${d.deliveryYmd}</td></tr>
        <tr><td class="k">PO Expiry Date:</td><td>${d.expiryYmd}</td></tr>
        <tr><td class="k">Status:</td><td>${d.statusText}</td></tr>
      </table>
    </div>
  </div>

  <div class="addr avoid">
    <div><h4>Billing Address</h4>${party(d.billing, false)}</div>
    <div><h4>Shipping Address</h4>${d.shipping ? party(d.shipping, true) : html`<p>Delivered to ${d.branchSummary?.length ?? 0} branches, listed below.</p>`}</div>
  </div>

  ${
    d.branchSummary
      ? html`<table class="branches avoid" style="margin-bottom:12px">
      <tr><th>Branch</th><th>Purchase order</th><th>Status</th><th class="num">Total (INR)</th></tr>
      ${d.branchSummary.map((b) => html`<tr><td>${b.name} (${b.code})</td><td>${b.poNumber}</td><td>${b.status}</td><td class="num">${formatPaise(b.totalPaise)}</td></tr>`)}
    </table>`
      : ""
  }

  <table class="items">
    <thead><tr>
      <th>Sr.</th><th>Item Description</th><th>SKU Code</th><th>HSN</th><th>COO</th>
      ${ordered ? html`<th>Ordered</th>` : ""}<th>Qty</th><th>MRP</th><th>Unit Cost</th><th>Taxable Value</th>
      <th>CGST</th><th>SGST</th><th>IGST</th><th>CESS</th><th>Total</th>
    </tr></thead>
    <tbody>
    ${d.lines.map(
      (l, i) => html`<tr>
      <td>${i + 1}</td><td>${l.name}</td><td>${l.sku ?? "-"}</td><td>${l.hsn}</td><td>Nil</td>
      ${ordered ? html`<td class="num">${l.orderedQty.toFixed(2)}</td>` : ""}
      <td class="num">${l.qty.toFixed(2)}</td>
      <td class="num">${l.mrpPaise != null ? formatPaise(l.mrpPaise) : "-"}</td>
      <td class="num">${formatPaise(l.ratePaise)}</td>
      <td class="num">${formatPaise(l.taxablePaise)}</td>
      <td class="num sm">${formatPaise(l.cgstPaise)}<br/>(${l.igstPaise ? "0%" : pct(l.gstRateBps, true)})</td>
      <td class="num sm">${formatPaise(l.sgstPaise)}<br/>(${l.igstPaise ? "0%" : pct(l.gstRateBps, true)})</td>
      <td class="num sm">${formatPaise(l.igstPaise)}<br/>(${l.igstPaise ? pct(l.gstRateBps, false) : "0%"})</td>
      <td class="num sm">0.00<br/>(0%)</td>
      <td class="num b">${formatPaise(l.totalPaise)}</td>
    </tr>`,
    )}
    </tbody>
  </table>

  <table class="totals avoid">
    <tr><td class="k">Taxable Value (INR)</td><td class="num">${formatPaise(d.totals.taxablePaise)}</td></tr>
    <tr><td class="k">${d.interState === true ? "IGST" : d.interState === "mixed" ? "GST (CGST + SGST + IGST)" : "GST (CGST + SGST)"}</td><td class="num">${formatPaise(d.totals.cgstPaise + d.totals.sgstPaise + d.totals.igstPaise)}</td></tr>
    <tr><td class="k">Grand Total (INR)</td><td class="num b">${formatPaise(d.totals.totalPaise)}</td></tr>
  </table>

  <div class="words avoid">Amount in Words: ${amountInWords(d.totals.totalPaise)}</div>

  <div class="sign avoid"><div>Prepared By</div><div>Verified By</div><div>Authorised Signature</div></div>
  <p class="note">Note: ${t.footerNote}</p>

  ${
    t.terms.length
      ? html`<div class="terms"><h5>The PO is subject to the following terms and conditions:</h5>
    <ol>${t.terms.map((x) => html`<li>${x}</li>`)}</ol></div>`
      : ""
  }
</div>`;
  return documentShell(`${d.title} ${d.number}`, CSS, body);
}
