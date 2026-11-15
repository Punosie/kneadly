/** Minimal safe HTML templating for documents: every interpolated value is escaped unless wrapped in raw(). */
export class Raw {
  constructor(public readonly value: string) {}
}
export const raw = (s: string) => new Raw(s);

export function esc(v: unknown): string {
  if (v === null || v === undefined || v === false) return "";
  return String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function render(v: unknown): string {
  if (v instanceof Raw) return v.value;
  if (Array.isArray(v)) return v.map(render).join("");
  return esc(v);
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Raw(out);
}

export function documentShell(title: string, css: string, body: Raw): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body.value}</body></html>`;
}

export const BASE_CSS = `
@page { size: A4; margin: 10mm 9mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 9.5px; color: #1a1a1a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table { border-collapse: collapse; width: 100%; }
td, th { vertical-align: top; }
.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.c { text-align: center; }
.b { font-weight: 700; }
.muted { color: #555; }
.avoid { break-inside: avoid; }
.screen-page { background: #fff; }
@media screen { body { background: #e9ecf2; } .screen-page { width: 210mm; min-height: 297mm; margin: 12px auto; padding: 10mm 9mm; box-shadow: 0 1px 4px rgba(20,30,60,.18); } }
`;
