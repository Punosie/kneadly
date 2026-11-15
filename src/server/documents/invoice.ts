import { amountInWords } from "../domain/amount-in-words";
import { formatDayDoc } from "../domain/dates";
import { gstSummary, type LineTax } from "../domain/gst";
import { formatPaise } from "../domain/money";
import type { InvoiceTemplate } from "../services/templates";
import type { PartySnapshot } from "../services/snapshots";
import { BASE_CSS, documentShell, html, raw } from "./html";

export interface InvoiceDocLine extends LineTax {
  name: string;
  hsn: string;
  qty: number;
  uom: string;
  ratePaise: number;
  gstRateBps: number;
}

export interface InvoiceDocData {
  number: string;
  dateYmd: string;
  statusWatermark: string | null; // "VOID" etc.
  poNumber: string;
  poDateYmd: string;
  eWayBillNo: string | null;
  vehicleNo: string | null;
  transporterName: string | null;
  lrNo: string | null;
  lrDateYmd: string | null;
  remarks: string | null;
  billing: PartySnapshot;
  shipping: PartySnapshot;
  lines: InvoiceDocLine[];
  totals: LineTax;
  template: InvoiceTemplate;
  logoUri: string | null;
}

const CSS = `${BASE_CSS}
.frame { border: 1px solid #333; position: relative; }
.head { display: grid; grid-template-columns: 150px 1fr; align-items: center; border-bottom: 1px solid #333; padding: 8px 10px; }
.head img { max-width: 140px; max-height: 70px; object-fit: contain; }
.head .co { text-align: center; }
.head h1 { margin: 0 0 3px; font-size: 22px; }
.head p { margin: 1px 0; font-size: 10px; }
.bar { display: grid; grid-template-columns: 1fr auto 1fr; border-bottom: 1px solid #333; padding: 4px 10px; align-items: center; }
.bar h2 { margin: 0; font-size: 16px; grid-column: 2; }
.bar span { justify-self: end; font-size: 11px; }
.meta { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #333; }
.meta > div { padding: 8px 12px; }
.meta > div + div { border-left: 1px solid #333; }
.meta table td { padding: 2px 0; font-size: 10.5px; }
.meta td.k { width: 105px; }
.meta td.sep { width: 14px; }
.parties { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #333; }
.parties > div + div { border-left: 1px solid #333; }
.parties h4 { margin: 0; padding: 3px 6px; background: color-mix(in srgb, var(--accent) 7%, #f3efe6); font-size: 9.5px; border-bottom: 1px solid #ddd; }
.parties .p { padding: 8px 12px 12px; line-height: 1.5; font-size: 10.5px; }
.parties .p b.n { font-size: 11.5px; }
.items th { border: 1px solid #333; padding: 4px 3px; font-size: 9px; text-align: center; background: color-mix(in srgb, var(--accent) 6%, white); }
.items td { border: 1px solid #333; padding: 5px 4px; font-size: 9.5px; }
.items tr.tot td { font-weight: 700; }
.words { border-bottom: 1px solid #333; padding: 5px 8px; font-size: 10px; }
.summary { display: grid; grid-template-columns: 1.15fr 1fr; border-bottom: 1px solid #333; }
.summary > div + div { border-left: 1px solid #333; padding: 8px 14px; }
.gst th, .gst td { border: 1px solid #333; padding: 2px 4px; font-size: 9px; }
.gst th { text-align: center; }
.amounts td { padding: 4px 0; font-size: 11.5px; }
.amounts td.k { font-weight: 700; width: 55%; }
.amounts tr.grand td { font-size: 14px; font-weight: 700; }
.foot { display: grid; grid-template-columns: 1fr 1.2fr; border-bottom: 1px solid #333; }
.foot .bank { border-right: 1px solid #333; }
.bank h5 { margin: 0; padding: 3px; text-align: center; border-bottom: 1px solid #333; font-size: 9.5px; }
.bank table td { padding: 2px 6px; font-size: 10px; }
.signatory { text-align: center; padding: 8px 10px; display: flex; flex-direction: column; justify-content: space-between; min-height: 100px; }
.signatory .line { border-top: 1px solid #333; margin: 0 18%; padding-top: 2px; }
.cert { text-align: center; font-size: 8.5px; padding: 2px 6px; border-bottom: 1px solid #333; }
.decl { font-size: 8.5px; padding: 3px 6px; }
.watermark { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; font-size: 110px; font-weight: 700; color: rgba(180, 35, 24, .14); transform: rotate(-24deg); }
`;

function partyBlock(p: PartySnapshot, isShip: boolean) {
  return html`<div class="p">
    <b class="n">${isShip && p.branchName ? `${p.branchName}` : p.name}</b><br/>
    ${isShip && p.branchName ? html`${p.name}<br/>` : ""}
    ${p.addressLines.map((l) => html`${l}<br/>`)}
    ${[p.email, p.contactPhone].filter(Boolean).join(" ")}${p.email || p.contactPhone ? html`<br/>` : ""}
    ${p.gstin ? html`<b>GSTIN : ${p.gstin}</b>` : ""}
  </div>`;
}

const pct = (bps: number) => {
  const v = bps / 100;
  return v === 0 ? ".0" : String(v);
};

export function renderInvoice(d: InvoiceDocData): string {
  const t = d.template;
  const summary = gstSummary(d.lines);
  const totalQty = d.lines.reduce((s, l) => s + l.qty, 0);
  const totalGst = d.totals.cgstPaise + d.totals.sgstPaise + d.totals.igstPaise;
  const body = html`<div class="screen-page" style="--accent:${raw(t.accent)}"><div class="frame">
  ${d.statusWatermark ? html`<div class="watermark">${d.statusWatermark}</div>` : ""}
  <div class="head">
    <div>${d.logoUri ? html`<img src="${raw(d.logoUri)}" alt=""/>` : ""}</div>
    <div class="co">
      <h1>${t.vendor.name}</h1>
      ${t.vendor.addressLines.map((l) => html`<p>${l}</p>`)}
      ${t.vendor.fssai ? html`<p class="b">FSSAI LICENSE : ${t.vendor.fssai}</p>` : ""}
      <p class="b">GSTIN : ${t.vendor.gstin}</p>
    </div>
  </div>
  <div class="bar"><h2>TAX INVOICE</h2><span>${t.copyLabel}</span></div>
  <div class="meta">
    <div><table>
      <tr><td class="k b">Invoice No</td><td class="sep">:</td><td class="b">${d.number}</td></tr>
      <tr><td class="k b">Invoice Date</td><td class="sep">:</td><td class="b">${formatDayDoc(d.dateYmd)}</td></tr>
      <tr><td class="k">State</td><td class="sep">:</td><td>${t.vendor.stateName}</td></tr>
      <tr><td class="k">DestPlace</td><td class="sep">:</td><td>${d.shipping.stateName ?? ""}</td></tr>
      <tr><td class="k">LR date</td><td class="sep">:</td><td>${d.lrDateYmd ? formatDayDoc(d.lrDateYmd) : ""}</td></tr>
      <tr><td class="k">Remarks</td><td class="sep">:</td><td>${d.remarks ?? ""}</td></tr>
    </table></div>
    <div><table>
      <tr><td class="k">PO No</td><td class="sep">:</td><td>${d.poNumber}</td></tr>
      <tr><td class="k">PO Date</td><td class="sep">:</td><td>${formatDayDoc(d.poDateYmd)}</td></tr>
      <tr><td class="k">E Way No</td><td class="sep">:</td><td>${d.eWayBillNo ?? ""}</td></tr>
      <tr><td class="k">Vehicle No</td><td class="sep">:</td><td>${d.vehicleNo ?? ""}</td></tr>
      <tr><td class="k">Transporter Name</td><td class="sep">:</td><td>${d.transporterName ?? ""}</td></tr>
      <tr><td class="k">LR No</td><td class="sep">:</td><td>${d.lrNo ?? ""}</td></tr>
    </table></div>
  </div>
  <div class="parties">
    <div><h4>Billed To :</h4>${partyBlock(d.billing, false)}</div>
    <div><h4>Shipped To :</h4>${partyBlock(d.shipping, true)}</div>
  </div>
  <table class="items">
    <thead>
      <tr><th rowspan="2">Srl</th><th rowspan="2">Item Name</th><th rowspan="2">HSN Code</th><th rowspan="2">Qty</th><th rowspan="2">Uom</th><th rowspan="2">Rate</th>
      <th rowspan="2">Rate (Without Tax)</th><th rowspan="2">Amount (Without Tax)</th><th colspan="2">CGST</th><th colspan="2">SGST</th><th colspan="2">IGST</th><th rowspan="2">Total</th></tr>
      <tr><th>%</th><th>Amt</th><th>%</th><th>Amt</th><th>%</th><th>Amt</th></tr>
    </thead>
    <tbody>
      ${d.lines.map(
        (l, i) => html`<tr>
        <td class="c">${i + 1}</td><td>${l.name}</td><td class="c">${l.hsn}</td><td class="num">${l.qty.toFixed(2)}</td><td>${l.uom}</td>
        <td class="num">${formatPaise(l.ratePaise)}</td><td class="num">${formatPaise(l.ratePaise)}</td><td class="num">${formatPaise(l.taxablePaise)}</td>
        <td class="num">${l.igstPaise ? ".0" : pct(l.gstRateBps / 2)}</td><td class="num">${formatPaise(l.cgstPaise)}</td>
        <td class="num">${l.igstPaise ? ".0" : pct(l.gstRateBps / 2)}</td><td class="num">${formatPaise(l.sgstPaise)}</td>
        <td class="num">${l.igstPaise ? pct(l.gstRateBps) : ".0"}</td><td class="num">${formatPaise(l.igstPaise)}</td>
        <td class="num">${formatPaise(l.totalPaise)}</td></tr>`,
      )}
      <tr class="tot"><td colspan="3" class="c">TOTAL</td><td class="num">${totalQty.toFixed(1)}</td><td></td><td></td><td></td>
      <td class="num">${formatPaise(d.totals.taxablePaise)}</td><td></td><td class="num">${formatPaise(d.totals.cgstPaise)}</td><td></td>
      <td class="num">${formatPaise(d.totals.sgstPaise)}</td><td></td><td class="num">${formatPaise(d.totals.igstPaise)}</td><td class="num">${formatPaise(d.totals.totalPaise)}</td></tr>
    </tbody>
  </table>
  <div class="words">Amount in Words : <b>${amountInWords(d.totals.totalPaise)}</b></div>
  <div class="summary avoid">
    <div style="padding:6px">
      <table class="gst">
        <tr><th rowspan="2">GST Summary<br/>Taxable Value</th><th colspan="2">CGST</th><th colspan="2">SGST</th><th colspan="2">IGST</th><th rowspan="2">Total GST</th></tr>
        <tr><th>%</th><th>Amount</th><th>%</th><th>Amount</th><th>%</th><th>Amount</th></tr>
        ${summary.map(
          (r) => html`<tr><td class="num">${formatPaise(r.taxablePaise)}</td>
          <td class="num">${r.igstPaise ? ".0" : pct(r.gstRateBps / 2)}</td><td class="num">${formatPaise(r.cgstPaise)}</td>
          <td class="num">${r.igstPaise ? ".0" : pct(r.gstRateBps / 2)}</td><td class="num">${formatPaise(r.sgstPaise)}</td>
          <td class="num">${r.igstPaise ? pct(r.gstRateBps) : ".0"}</td><td class="num">${formatPaise(r.igstPaise)}</td>
          <td class="num">${formatPaise(r.cgstPaise + r.sgstPaise + r.igstPaise)}</td></tr>`,
        )}
        <tr class="b"><td class="num b">${formatPaise(d.totals.taxablePaise)}</td><td></td><td class="num b">${formatPaise(d.totals.cgstPaise)}</td><td></td>
        <td class="num b">${formatPaise(d.totals.sgstPaise)}</td><td></td><td class="num b">${formatPaise(d.totals.igstPaise)}</td><td class="num b">${formatPaise(totalGst)}</td></tr>
      </table>
    </div>
    <div><table class="amounts">
      <tr><td class="k">Before Tax Value</td><td>:</td><td class="num b">${formatPaise(d.totals.taxablePaise)}</td></tr>
      <tr><td class="k">Total GST</td><td>:</td><td class="num">${formatPaise(totalGst)}</td></tr>
      <tr><td class="k">Round Off</td><td>:</td><td class="num">0.00</td></tr>
      <tr class="grand"><td class="k">Total Amount</td><td>:</td><td class="num">₹ ${formatPaise(d.totals.totalPaise)}</td></tr>
    </table></div>
  </div>
  <div class="foot avoid">
    <div class="bank"><h5>Bank Details</h5><table>
      <tr><td>Account No</td><td>:</td><td>${t.bank.accountNo}</td></tr>
      <tr><td>Account Name</td><td>:</td><td>${t.bank.accountName}</td></tr>
      <tr><td>Bank Name</td><td>:</td><td>${t.bank.bankName}</td></tr>
      <tr><td>Branch Name</td><td>:</td><td>${t.bank.branchName}</td></tr>
      <tr><td>IFSC Code</td><td>:</td><td>${t.bank.ifsc}</td></tr>
    </table></div>
    <div class="signatory"><div style="font-size:12px">For ${t.vendor.name}</div><div class="line">${t.signatoryLabel}</div></div>
  </div>
  <div class="cert">${t.certification}</div>
  <div class="decl">Declaration : ${t.declaration}</div>
</div></div>`;
  return documentShell(`Tax Invoice ${d.number}`, CSS, body);
}
