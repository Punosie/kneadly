import { describe, expect, it } from "vitest";
import { amountInWords, numberToIndianWords } from "@/server/domain/amount-in-words";
import {
  formatPaise,
  formatRupees,
  formatRupeesCompact,
  parseRupeesToPaise,
} from "@/server/domain/money";
import {
  addDays,
  financialYear,
  formatDayDoc,
  isYmd,
  istDay,
  maxDeliveryDay,
  minDeliveryDay,
} from "@/server/domain/dates";
import {
  clientCode,
  invoiceCounterKey,
  invoiceNumber,
  orderNumber,
  poDisplayNumber,
  poNumber,
  suggestBranchCode,
} from "@/server/domain/numbering";

describe("amount in words", () => {
  it("matches the invoice sample", () => {
    expect(amountInWords(2421039)).toBe(
      "Rs. Twenty Four Thousand Two Hundred Ten and Paise Thirty Nine Only.",
    );
  });
  it("whole rupees", () => {
    expect(amountInWords(1676600)).toBe("Rs. Sixteen Thousand Seven Hundred Sixty Six Only.");
  });
  it("Indian grouping", () => {
    expect(numberToIndianWords(0)).toBe("Zero");
    expect(numberToIndianWords(100000)).toBe("One Lakh");
    expect(numberToIndianWords(12345678)).toBe(
      "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight",
    );
    expect(numberToIndianWords(1001)).toBe("One Thousand One");
    expect(numberToIndianWords(90019)).toBe("Ninety Thousand Nineteen");
  });
  it("paise only", () => {
    expect(amountInWords(5)).toBe("Rs. Zero and Paise Five Only.");
  });
});

describe("money", () => {
  it("formats Indian grouping", () => {
    expect(formatPaise(1234567800)).toBe("1,23,45,678.00");
    expect(formatRupees(3810)).toBe("₹38.10");
    expect(formatRupeesCompact(250000000)).toBe("₹25 L");
  });
  it("parses typed rupees", () => {
    expect(parseRupeesToPaise("38.10")).toBe(3810);
    expect(parseRupeesToPaise("1,234.5")).toBe(123450);
    expect(parseRupeesToPaise("₹53")).toBe(5300);
    expect(parseRupeesToPaise("1.234")).toBeNull();
    expect(parseRupeesToPaise("-5")).toBeNull();
    expect(parseRupeesToPaise("abc")).toBeNull();
    expect(parseRupeesToPaise("")).toBeNull();
  });
});

describe("dates (IST)", () => {
  it("IST calendar day turns over before UTC does", () => {
    expect(istDay(new Date("2026-11-14T18:29:00Z"))).toBe("2026-11-14");
    expect(istDay(new Date("2026-11-14T18:31:00Z"))).toBe("2026-11-15");
  });
  it("delivery window is tomorrow to +90 days", () => {
    const now = new Date("2026-11-14T20:00:00Z"); // 15 Nov, 01:30 IST
    expect(minDeliveryDay(now)).toBe("2026-11-16");
    expect(maxDeliveryDay(now)).toBe("2027-02-13");
  });
  it("financial year", () => {
    expect(financialYear("2026-11-15")).toBe("26-27");
    expect(financialYear("2027-03-31")).toBe("26-27");
    expect(financialYear("2027-04-01")).toBe("27-28");
    expect(financialYear("2099-12-01")).toBe("99-00");
  });
  it("validation and arithmetic", () => {
    expect(isYmd("2026-02-29")).toBe(false);
    expect(isYmd("2028-02-29")).toBe(true);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(formatDayDoc("2026-09-14")).toBe("14-09-2026");
  });
});

describe("numbering", () => {
  it("formats", () => {
    expect(orderNumber("2026-11-15", 7)).toBe("ORD-2611-0007");
    expect(poNumber("2026-11-15", 3, "WKB-Q4X9M7", "HSK")).toBe("PO-26111503-Q4X9M7HSK");
    expect(poDisplayNumber("PO-26111503-Q4X9M7HSK", 0)).toBe("PO-26111503-Q4X9M7HSK");
    expect(poDisplayNumber("PO-26111503-Q4X9M7HSK", 2)).toBe("PO-26111503-Q4X9M7HSK-R2");
    expect(invoiceNumber("S", "2026-11-15", 7668)).toBe("S/26-27/7668");
    expect(invoiceNumber("S", "2027-04-02", 1)).toBe("S/27-28/0001");
    expect(invoiceCounterKey("2027-03-31")).toBe("INV:26-27");
  });
  it("client codes use an unambiguous alphabet", () => {
    const code = clientCode(new Uint8Array([0, 1, 2, 30, 31, 255]));
    expect(code).toMatch(/^WKB-[2-9A-HJKMNP-Z]{6}$/);
  });
  it("branch code suggestion", () => {
    expect(suggestBranchCode("Hoskote Warehouse")).toBe("HOS");
    expect(suggestBranchCode("K")).toBe("KXX");
    expect(suggestBranchCode("123")).toBe("BRX");
  });
});
