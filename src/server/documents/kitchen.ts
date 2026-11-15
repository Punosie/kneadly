import { formatDay } from "../domain/dates";
import type { kitchenBoard } from "../queries/insights";
import { BASE_CSS, documentShell, html } from "./html";

type Board = Awaited<ReturnType<typeof kitchenBoard>>;

const CSS = `${BASE_CSS}
h1 { font-size: 20px; margin: 0 0 2px; }
.sub { color: #555; margin: 0 0 14px; font-size: 11px; }
table.k th, table.k td { border: 1px solid #555; padding: 6px 7px; font-size: 11px; }
table.k th { background: #eef2fa; text-align: left; }
.cat td { background: #f6f6f6; font-weight: 700; }
.big { font-size: 14px; font-weight: 700; }
.tick { width: 26px; }
.branches { color: #444; font-size: 9.5px; }
`;

export function renderKitchenSheet(board: Board): string {
  let lastCat = "";
  const rows = board.rows.flatMap((r) => {
    const out = [];
    if (r.category !== lastCat) {
      lastCat = r.category;
      out.push(html`<tr class="cat"><td colspan="6">${r.category}</td></tr>`);
    }
    out.push(html`<tr>
      <td class="tick"></td>
      <td><b>${r.name}</b><br/><span class="muted">${r.code}, shelf life ${r.shelfLifeHours} h</span></td>
      <td class="num big">${r.toBake || ""}</td>
      <td class="num">${r.awaiting || ""}</td>
      <td class="num">${r.ready || ""}</td>
      <td class="branches">${r.branches.map((b) => `${b.client} ${b.code}: ${b.qty}${b.stage === "pending" ? " (pending)" : b.stage === "ready" ? " (ready)" : ""}`).join(", ")}</td>
    </tr>`);
    return out;
  });
  const body = html`<div class="screen-page">
    <h1>Kitchen sheet for ${formatDay(board.day)}</h1>
    <p class="sub">${board.totals.purchaseOrders} branch orders. To bake: ${board.totals.toBake} pieces. Awaiting confirmation: ${board.totals.awaiting}. Already prepared: ${board.totals.ready}.</p>
    <table class="k">
      <thead><tr><th class="tick">Done</th><th>Product</th><th class="num">To bake</th><th class="num">Awaiting</th><th class="num">Prepared</th><th>Branches</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
  return documentShell(`Kitchen sheet ${board.day}`, CSS, body);
}
