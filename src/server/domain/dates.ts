/**
 * Business dates are Indian Standard Time calendar days ("YYYY-MM-DD").
 * Postgres `date` columns are written/read as UTC midnight of that calendar day.
 */
import { now } from "./clock";

export const TZ = "Asia/Kolkata";

const ymdFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar day in IST for an instant: 2026-11-14T20:00Z → "2026-11-15". */
export function istDay(instant: Date = now()): string {
  return ymdFmt.format(instant);
}

export function isYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** "2026-11-15" → Date at 2026-11-15T00:00:00Z (for @db.Date columns). */
export function ymdToDbDate(ymd: string): Date {
  if (!isYmd(ymd)) throw new Error(`Invalid date: ${ymd}`);
  return new Date(`${ymd}T00:00:00Z`);
}

/** Date from a @db.Date column → "YYYY-MM-DD". */
export function dbDateToYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(ymd: string, days: number): string {
  const d = ymdToDbDate(ymd);
  d.setUTCDate(d.getUTCDate() + days);
  return dbDateToYmd(d);
}

/** Earliest delivery date a client may choose: tomorrow (IST). */
export function minDeliveryDay(at: Date = now()): string {
  return addDays(istDay(at), 1);
}

/** Latest delivery date a client may choose (keeps typos like 2062 out). */
export function maxDeliveryDay(at: Date = now()): string {
  return addDays(istDay(at), 90);
}

/** Indian financial year label for an IST day: 2026-11-15 → "26-27", 2027-03-31 → "26-27". */
export function financialYear(ymd: string): string {
  const [y, m] = ymd.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

const longFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const weekdayFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
});
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/** "2026-11-15" → "15 Nov 2026" */
export function formatDay(ymd: string): string {
  return longFmt.format(ymdToDbDate(ymd));
}

/** "2026-11-15" → "Sun, 15 Nov" */
export function formatDayShort(ymd: string): string {
  return weekdayFmt.format(ymdToDbDate(ymd));
}

/** "2026-11-15" → "15-11-2026" (document style) */
export function formatDayDoc(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}-${m}-${y}`;
}

/** Instant → "15 Nov, 2:05 pm" in IST */
export function formatDateTime(d: Date): string {
  return dateTimeFmt.format(d);
}
