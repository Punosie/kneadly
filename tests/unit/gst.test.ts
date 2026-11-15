import { describe, expect, it } from "vitest";
import {
  computeLine,
  divRoundHalfEven,
  gstSummary,
  isInterState,
  isValidGstin,
  stateCodeFromGstin,
  sumTaxes,
} from "@/server/domain/gst";
import { formatPaise } from "@/server/domain/money";

// Tax invoice S/26-27/7668 (Wise Knead Bakes to Mountain Trail Foods), intra-state.
// [qty, rate in paise, gst bps, expected taxable, expected CGST (= SGST), expected line total]
const INVOICE_SAMPLE: Array<[number, number, number, string, string, string]> = [
  [106, 1750, 500, "1,855.00", "46.38", "1,947.76"],
  [215, 670, 500, "1,440.50", "36.01", "1,512.52"],
  [84, 2800, 500, "2,352.00", "58.80", "2,469.60"],
  [113, 2400, 500, "2,712.00", "67.80", "2,847.60"],
  [12, 1315, 500, "157.80", "3.94", "165.68"],
  [10, 1230, 500, "123.00", "3.08", "129.16"],
  [56, 1200, 500, "672.00", "16.80", "705.60"],
  [2, 1180, 500, "23.60", "0.59", "24.78"],
  [18, 3662, 500, "659.16", "16.48", "692.12"],
  [17, 4805, 500, "816.85", "20.42", "857.69"],
  [76, 1900, 500, "1,444.00", "36.10", "1,516.20"],
  [21, 6900, 500, "1,449.00", "36.22", "1,521.44"],
  [19, 7000, 500, "1,330.00", "33.25", "1,396.50"],
  [44, 4700, 500, "2,068.00", "51.70", "2,171.40"],
  [36, 6875, 500, "2,475.00", "61.88", "2,598.76"],
  [29, 4038, 500, "1,171.02", "29.28", "1,229.58"],
  [240, 800, 0, "1,920.00", "0.00", "1,920.00"],
  [72, 700, 0, "504.00", "0.00", "504.00"],
];

describe("GST: reproduces the bakery's tax invoice to the paisa", () => {
  const lines = INVOICE_SAMPLE.map(([qty, rate, bps]) => ({
    gstRateBps: bps,
    ...computeLine(qty, rate, bps, false),
  }));

  INVOICE_SAMPLE.forEach(([, , , taxable, cgst, total], i) => {
    it(`line ${i + 1}`, () => {
      const l = lines[i];
      expect(formatPaise(l.taxablePaise)).toBe(taxable);
      expect(formatPaise(l.cgstPaise)).toBe(cgst);
      expect(l.sgstPaise).toBe(l.cgstPaise);
      expect(l.igstPaise).toBe(0);
      expect(formatPaise(l.totalPaise)).toBe(total);
    });
  });

  it("document totals", () => {
    const t = sumTaxes(lines);
    expect(formatPaise(t.taxablePaise)).toBe("23,172.93");
    expect(formatPaise(t.cgstPaise)).toBe("518.73");
    expect(formatPaise(t.sgstPaise)).toBe("518.73");
    expect(t.igstPaise).toBe(0);
    expect(formatPaise(t.totalPaise)).toBe("24,210.39");
    expect(formatPaise(t.cgstPaise + t.sgstPaise)).toBe("1,037.46");
  });

  it("GST summary by rate", () => {
    const s = gstSummary(lines);
    expect(
      s.map((r) => [r.gstRateBps, formatPaise(r.taxablePaise), formatPaise(r.cgstPaise)]),
    ).toEqual([
      [0, "2,424.00", "0.00"],
      [500, "20,748.93", "518.73"],
    ]);
  });
});

describe("GST: purchase order sample (FirstClub PO-181769)", () => {
  // Same taxable values and per-line taxes as the client's PO, except line 2: the client's
  // system rounds 47.625 up to 47.63; the bakery's invoices round half to even (47.62).
  it("taxable values and taxes", () => {
    const l1 = computeLine(230, 3810, 500, false);
    const l2 = computeLine(50, 3810, 500, false);
    const l3 = computeLine(50, 5300, 500, false);
    expect(formatPaise(l1.taxablePaise)).toBe("8,763.00");
    expect(formatPaise(l1.cgstPaise)).toBe("219.08");
    expect(formatPaise(l2.taxablePaise)).toBe("1,905.00");
    expect(formatPaise(l2.cgstPaise)).toBe("47.62");
    expect(formatPaise(l3.taxablePaise)).toBe("2,650.00");
    expect(formatPaise(l3.cgstPaise)).toBe("66.25");
  });
});

describe("GST: inter-state and edge cases", () => {
  it("IGST at the full rate for an out-of-state branch", () => {
    const l = computeLine(10, 4805, 500, true);
    expect(l).toEqual({
      taxablePaise: 48050,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 2402,
      totalPaise: 50452,
    });
  });
  it("round half to even", () => {
    expect(divRoundHalfEven(5, 2)).toBe(2);
    expect(divRoundHalfEven(7, 2)).toBe(4);
    expect(divRoundHalfEven(6, 4)).toBe(2);
    expect(divRoundHalfEven(10, 4)).toBe(2);
    expect(divRoundHalfEven(11, 4)).toBe(3);
    expect(divRoundHalfEven(0, 7)).toBe(0);
  });
  it("zero quantity contributes nothing", () => {
    expect(computeLine(0, 1750, 500, false).totalPaise).toBe(0);
  });
  it("rejects negative or fractional values", () => {
    expect(() => computeLine(-1, 100, 500, false)).toThrow();
    expect(() => computeLine(1.5, 100, 500, false)).toThrow();
  });
  it("place of supply", () => {
    expect(stateCodeFromGstin("29AAFCM5807R1ZP")).toBe("29");
    expect(stateCodeFromGstin("bad")).toBeNull();
    expect(isInterState({ gstin: "29AAFCM5807R1ZP" })).toBe(false);
    expect(isInterState({ gstin: "36AAFCM5807R1ZT" })).toBe(true);
    expect(isInterState({ stateCode: "36" })).toBe(true);
    expect(isInterState({})).toBe(false);
    expect(isInterState({ gstin: "29AAFCM5807R1ZP", stateCode: "36" })).toBe(false);
  });
  it("GSTIN shape", () => {
    expect(isValidGstin("29AADCW8308B1ZC")).toBe(true);
    expect(isValidGstin("29AAGCF0834Q1Z4")).toBe(true);
    expect(isValidGstin("29AADCW8308B1XC")).toBe(false);
    expect(isValidGstin("AADCW8308B")).toBe(false);
  });
});
