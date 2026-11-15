import { describe, expect, it } from "vitest";
import {
  dispatchGate,
  rollup,
  rollupLabel,
  transition,
  type POAction,
  type POStatus,
} from "@/server/domain/status";

const ALL: POStatus[] = [
  "PENDING",
  "PREPARING",
  "PREPARED",
  "PAID",
  "DISPATCHED",
  "DELIVERED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
];
const OPEN = {
  PENDING: "PENDING",
  PREPARING: "PREPARING",
  PREPARED: "PREPARED",
  PAID: "PAID",
  DISPATCHED: "DISPATCHED",
} as const;

type Table = Record<POAction, Partial<Record<POStatus, POStatus>>>;

// Allowed (from → to) per action. Anything not listed must be refused.
const ADMIN_ALLOWED: Table = {
  accept: { PENDING: "PREPARING" },
  revise: { PENDING: "PREPARING", PREPARING: "PREPARING" },
  reject: { PENDING: "REJECTED" },
  prepare: { PREPARING: "PREPARED" },
  markPaid: { PREPARED: "PAID" },
  dispatch: { PAID: "DISPATCHED" },
  deliver: { DISPATCHED: "DELIVERED" },
  complete: {},
  cancel: {
    PENDING: "CANCELLED",
    PREPARING: "CANCELLED",
    PREPARED: "CANCELLED",
    PAID: "CANCELLED",
    DISPATCHED: "CANCELLED",
  },
  delay: OPEN,
  clearDelay: OPEN,
};
const CLIENT_ALLOWED: Table = {
  accept: {},
  revise: {},
  reject: {},
  prepare: {},
  markPaid: {},
  dispatch: {},
  deliver: {},
  delay: {},
  clearDelay: {},
  complete: { DELIVERED: "COMPLETED" },
  cancel: { PENDING: "CANCELLED" },
};

describe("PO state machine: every action × status × actor", () => {
  const tables = [
    ["ADMIN", ADMIN_ALLOWED],
    ["CLIENT", CLIENT_ALLOWED],
  ] as const;
  for (const [actor, table] of tables) {
    for (const action of Object.keys(table) as POAction[]) {
      for (const from of ALL) {
        const expected = table[action][from];
        it(`${actor} ${action} from ${from} gives ${expected ?? "refusal"}`, () => {
          const r = transition(from, action, actor);
          if (expected) {
            expect(r).toEqual({ ok: true, to: expected });
          } else {
            expect(r.ok).toBe(false);
            if (!r.ok) expect(r.reason.length).toBeGreaterThan(10);
          }
        });
      }
    }
  }
});

describe("dispatch gate (all active branch invoices must be paid)", () => {
  it("blocked while any active PO is unpaid", () => {
    expect(dispatchGate(["PAID", "PREPARED"])).toEqual({ open: false, unpaid: 1, active: 2 });
    expect(dispatchGate(["PAID", "PREPARING"]).open).toBe(false);
  });
  it("opens when every active PO is paid or beyond; closed POs are ignored", () => {
    expect(dispatchGate(["PAID", "PAID"]).open).toBe(true);
    expect(dispatchGate(["PAID", "DISPATCHED", "CANCELLED", "REJECTED"]).open).toBe(true);
  });
  it("never opens for an order with nothing active", () => {
    expect(dispatchGate(["CANCELLED", "REJECTED"]).open).toBe(false);
  });
});

describe("order roll-up", () => {
  it("least advanced active stage with a partial label", () => {
    const r = rollup([{ status: "PAID" }, { status: "PREPARED" }, { status: "CANCELLED" }]);
    expect(r.status).toBe("PREPARED");
    expect(r.mixed).toBe(true);
    expect(rollupLabel(r)).toBe("Partly paid");
  });
  it("uniform stage", () => {
    expect(rollupLabel(rollup([{ status: "DISPATCHED" }, { status: "DISPATCHED" }]))).toBe(
      "Dispatched",
    );
  });
  it("completed once all active branches complete", () => {
    expect(rollup([{ status: "COMPLETED" }, { status: "REJECTED" }]).status).toBe("COMPLETED");
  });
  it("closed orders", () => {
    expect(rollup([{ status: "REJECTED" }, { status: "REJECTED" }]).status).toBe("REJECTED");
    expect(rollup([{ status: "REJECTED" }, { status: "CANCELLED" }]).status).toBe("CANCELLED");
  });
  it("delay flag only counts on open POs", () => {
    expect(rollup([{ status: "PREPARING", isDelayed: true }, { status: "PAID" }]).delayed).toBe(
      true,
    );
    expect(rollup([{ status: "COMPLETED", isDelayed: true }]).delayed).toBe(false);
    expect(rollup([{ status: "CANCELLED", isDelayed: true }, { status: "PAID" }]).delayed).toBe(
      false,
    );
  });
  it("rejects an empty order", () => {
    expect(() => rollup([])).toThrow();
  });
});
