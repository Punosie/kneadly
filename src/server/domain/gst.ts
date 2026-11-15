/**
 * GST computation, matching Wise Knead Bakes' tax invoice:
 *  - prices are ex-tax; taxable value = qty × rate
 *  - intra-state (supplier and place of supply both in Karnataka): CGST + SGST, each half the rate
 *  - inter-state: IGST at the full rate
 *  - each tax component is rounded to the paisa with round-half-to-even ("banker's rounding"),
 *    which is what the bakery's existing invoices use (e.g. 3.945 → 3.94, 61.875 → 61.88)
 *  - line total = taxable + rounded components; document totals are sums of line values
 */
import { assertInt } from "./money";

export const VENDOR_STATE_CODE = "29"; // Karnataka

export const GST_RATES_BPS = [0, 500, 1200, 1800] as const;

/** Divides a non-negative integer by a positive integer, rounding half to even. */
export function divRoundHalfEven(numerator: number, denominator: number): number {
  if (numerator < 0 || denominator <= 0) throw new Error("divRoundHalfEven expects n >= 0, d > 0");
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  const q = n / d;
  const r = n - q * d;
  const twice = r * 2n;
  if (twice > d) return Number(q + 1n);
  if (twice < d) return Number(q);
  return Number(q % 2n === 0n ? q : q + 1n);
}

export interface LineTax {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
}

export function computeLine(
  qty: number,
  ratePaise: number,
  gstRateBps: number,
  interState: boolean,
): LineTax {
  assertInt(qty, "qty");
  assertInt(ratePaise, "ratePaise");
  assertInt(gstRateBps, "gstRateBps");
  if (qty < 0 || ratePaise < 0 || gstRateBps < 0) throw new Error("Negative values are not allowed");
  const taxablePaise = qty * ratePaise;
  assertInt(taxablePaise, "taxablePaise");
  if (interState) {
    const igstPaise = divRoundHalfEven(taxablePaise * gstRateBps, 10_000);
    return { taxablePaise, cgstPaise: 0, sgstPaise: 0, igstPaise, totalPaise: taxablePaise + igstPaise };
  }
  const half = divRoundHalfEven(taxablePaise * gstRateBps, 20_000);
  return {
    taxablePaise,
    cgstPaise: half,
    sgstPaise: half,
    igstPaise: 0,
    totalPaise: taxablePaise + half * 2,
  };
}

export function sumTaxes(lines: LineTax[]): LineTax {
  return lines.reduce<LineTax>(
    (acc, l) => ({
      taxablePaise: acc.taxablePaise + l.taxablePaise,
      cgstPaise: acc.cgstPaise + l.cgstPaise,
      sgstPaise: acc.sgstPaise + l.sgstPaise,
      igstPaise: acc.igstPaise + l.igstPaise,
      totalPaise: acc.totalPaise + l.totalPaise,
    }),
    { taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, totalPaise: 0 },
  );
}

export interface GstSummaryRow extends LineTax {
  gstRateBps: number;
}

/** Groups line taxes by GST rate (ascending) for the invoice's GST summary table. */
export function gstSummary(lines: Array<LineTax & { gstRateBps: number }>): GstSummaryRow[] {
  const byRate = new Map<number, LineTax[]>();
  for (const l of lines) {
    const list = byRate.get(l.gstRateBps) ?? [];
    list.push(l);
    byRate.set(l.gstRateBps, list);
  }
  return [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([gstRateBps, ls]) => ({ gstRateBps, ...sumTaxes(ls) }));
}

/** "29AADCW8308B1ZC" → "29". Returns null when the GSTIN is absent or malformed. */
export function stateCodeFromGstin(gstin: string | null | undefined): string | null {
  if (!gstin) return null;
  const m = /^(\d{2})[A-Z0-9]{13}$/.exec(gstin.trim().toUpperCase());
  return m ? m[1] : null;
}

/** Validates GSTIN shape (15 chars: 2-digit state, PAN, entity, Z, checksum). */
export function isValidGstin(gstin: string): boolean {
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.trim().toUpperCase());
}

/**
 * Place-of-supply decision. A branch's GSTIN state code wins; otherwise its address state code.
 * Missing information defaults to intra-state (the bakery only ships within Karnataka today).
 */
export function isInterState(branch: { gstin?: string | null; stateCode?: string | null }): boolean {
  const code = stateCodeFromGstin(branch.gstin) ?? branch.stateCode ?? VENDOR_STATE_CODE;
  return code !== VENDOR_STATE_CODE;
}

/** 500 → "5%", 250 → "2.5%" */
export function formatRate(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0+$/, "")}%`;
}
