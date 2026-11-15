/**
 * Document number formats. Sequences come from the Counter table (see services/numbering.ts),
 * incremented inside the same transaction that creates the document, so numbers are gapless.
 */
import { financialYear } from "./dates";

/** "2026-11-15", 7 → "ORD-2611-0007" */
export function orderNumber(istYmd: string, seq: number): string {
  const [y, m] = istYmd.split("-");
  return `ORD-${y.slice(2)}${m}-${String(seq).padStart(4, "0")}`;
}
export function orderCounterKey(istYmd: string): string {
  return `ORD:${istYmd.slice(0, 7)}`;
}

/**
 * Modelled on the client PO sample "PO-181769-FRHBLRKKH01":
 * "2026-11-15", 3, "WKB-Q4X9M7", "HSK" → "PO-26111503-Q4X9M7HSK"
 */
export function poNumber(istYmd: string, seq: number, clientCode: string, branchCode: string): string {
  const [y, m, d] = istYmd.split("-");
  const clientPart = clientCode.replace(/^WKB-/, "");
  return `PO-${y.slice(2)}${m}${d}${String(seq).padStart(2, "0")}-${clientPart}${branchCode}`.toUpperCase();
}
export function poCounterKey(istYmd: string): string {
  return `PO:${istYmd}`;
}

/** Displayed PO number including the revision suffix: R0 → base, R2 → "…-R2". */
export function poDisplayNumber(base: string, revision: number): string {
  return revision > 0 ? `${base}-R${revision}` : base;
}

/** "S", "2026-11-15", 7668 → "S/26-27/7668" (sequence restarts each financial year). */
export function invoiceNumber(prefix: string, istYmd: string, seq: number): string {
  return `${prefix}/${financialYear(istYmd)}/${String(seq).padStart(4, "0")}`;
}
export function invoiceCounterKey(istYmd: string): string {
  return `INV:${financialYear(istYmd)}`;
}

/** Unambiguous alphabet (no 0/O, 1/I/L) for client codes. */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function clientCode(randomBytes: Uint8Array): string {
  if (randomBytes.length < 6) throw new Error("clientCode needs 6 random bytes");
  let out = "";
  for (let i = 0; i < 6; i++) out += CODE_ALPHABET[randomBytes[i] % CODE_ALPHABET.length];
  return `WKB-${out}`;
}

/** Suggests a branch code from a name: "Hoskote Warehouse" → "HOS". Caller ensures uniqueness. */
export function suggestBranchCode(name: string): string {
  const letters = name.toUpperCase().replace(/[^A-Z]/g, "");
  return (letters.slice(0, 3) || "BR").padEnd(3, "X");
}
