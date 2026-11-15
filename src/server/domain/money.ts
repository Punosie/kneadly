/**
 * Money helpers. All amounts are integer paise (1 rupee = 100 paise) so arithmetic is exact.
 */

const inr = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWhole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** 2421039 → "24,210.39" (Indian digit grouping). */
export function formatPaise(paise: number): string {
  assertInt(paise, "paise");
  return inr.format(paise / 100);
}

/** 2421039 → "₹24,210.39" */
export function formatRupees(paise: number): string {
  const sign = paise < 0 ? "−" : "";
  return `${sign}₹${formatPaise(Math.abs(paise))}`;
}

/** Compact for KPIs: 2421039 → "₹24.2K", 1234567800 → "₹1.23 Cr" */
export function formatRupeesCompact(paise: number): string {
  const rupees = paise / 100;
  const abs = Math.abs(rupees);
  if (abs >= 1e7) return `₹${trim(rupees / 1e7)} Cr`;
  if (abs >= 1e5) return `₹${trim(rupees / 1e5)} L`;
  if (abs >= 1e3) return `₹${trim(rupees / 1e3)}K`;
  return `₹${inrWhole.format(rupees)}`;
}

function trim(n: number): string {
  return n.toFixed(2).replace(/\.?0+$/, "");
}

/**
 * Parses a rupee amount typed by a person ("1,234.5", "38.10", "53") into paise.
 * Returns null for anything that is not a non-negative amount with at most 2 decimals.
 */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** 3810 → "38.10" (for form inputs). */
export function paiseToInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "";
  return (paise / 100).toFixed(2);
}

export function assertInt(n: number, name: string): void {
  if (!Number.isSafeInteger(n)) throw new Error(`${name} must be a safe integer, got ${n}`);
}
