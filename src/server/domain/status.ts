/**
 * Purchase-order lifecycle (one PO per branch per order) and order roll-up.
 *
 *  PENDING ─accept/revise→ PREPARING ─prepare+invoice→ PREPARED ─invoice paid→ PAID
 *  PAID ─dispatch (only when every active PO in the order is paid)→ DISPATCHED
 *  DISPATCHED ─deliver→ DELIVERED ─client accepts→ COMPLETED
 *  PENDING ─reject→ REJECTED
 *  cancel: client only while PENDING; bakery any time before DELIVERED
 *  delay: a flag (not a status) that can be set on any open PO before delivery
 */
export type POStatus =
  | "PENDING"
  | "PREPARING"
  | "PREPARED"
  | "PAID"
  | "DISPATCHED"
  | "DELIVERED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

export type Actor = "ADMIN" | "CLIENT";

export const STAGES = [
  "PENDING",
  "PREPARING",
  "PREPARED",
  "PAID",
  "DISPATCHED",
  "DELIVERED",
  "COMPLETED",
] as const satisfies readonly POStatus[];

export type Stage = (typeof STAGES)[number];

export const CLOSED: readonly POStatus[] = ["REJECTED", "CANCELLED"];

export function isClosed(s: POStatus): boolean {
  return s === "REJECTED" || s === "CANCELLED";
}

export function isActive(s: POStatus): s is Stage {
  return !isClosed(s);
}

export function stageIndex(s: Stage): number {
  return STAGES.indexOf(s);
}

export type POAction =
  | "accept"
  | "revise"
  | "reject"
  | "prepare"
  | "markPaid"
  | "dispatch"
  | "deliver"
  | "complete"
  | "cancel"
  | "delay"
  | "clearDelay";

interface Rule {
  from: readonly POStatus[];
  to: POStatus | null; // null: status does not change
  actors: readonly Actor[];
}

const RULES: Record<Exclude<POAction, "cancel">, Rule> = {
  accept: { from: ["PENDING"], to: "PREPARING", actors: ["ADMIN"] },
  // Revising quantities is allowed while pending (accept with changes) or while preparing.
  revise: { from: ["PENDING", "PREPARING"], to: "PREPARING", actors: ["ADMIN"] },
  reject: { from: ["PENDING"], to: "REJECTED", actors: ["ADMIN"] },
  prepare: { from: ["PREPARING"], to: "PREPARED", actors: ["ADMIN"] },
  // Triggered when the PO's invoice is confirmed paid.
  markPaid: { from: ["PREPARED"], to: "PAID", actors: ["ADMIN"] },
  dispatch: { from: ["PAID"], to: "DISPATCHED", actors: ["ADMIN"] },
  deliver: { from: ["DISPATCHED"], to: "DELIVERED", actors: ["ADMIN"] },
  complete: { from: ["DELIVERED"], to: "COMPLETED", actors: ["CLIENT"] },
  delay: {
    from: ["PENDING", "PREPARING", "PREPARED", "PAID", "DISPATCHED"],
    to: null,
    actors: ["ADMIN"],
  },
  clearDelay: {
    from: ["PENDING", "PREPARING", "PREPARED", "PAID", "DISPATCHED"],
    to: null,
    actors: ["ADMIN"],
  },
};

const CANCEL_FROM: Record<Actor, readonly POStatus[]> = {
  CLIENT: ["PENDING"],
  ADMIN: ["PENDING", "PREPARING", "PREPARED", "PAID", "DISPATCHED"],
};

export type TransitionResult =
  | { ok: true; to: POStatus }
  | { ok: false; reason: string };

/** Pure check of whether `actor` may perform `action` on a PO in `from`. */
export function transition(from: POStatus, action: POAction, actor: Actor): TransitionResult {
  if (action === "cancel") {
    if (CANCEL_FROM[actor].includes(from)) return { ok: true, to: "CANCELLED" };
    return {
      ok: false,
      reason:
        actor === "CLIENT"
          ? "You can only cancel a branch order while it is waiting for the bakery to accept it."
          : `A ${label(from).toLowerCase()} order can't be cancelled.`,
    };
  }
  const rule = RULES[action];
  if (!rule.actors.includes(actor)) return { ok: false, reason: "You don't have permission to do that." };
  if (!rule.from.includes(from)) {
    return { ok: false, reason: `This branch order is ${label(from).toLowerCase()}, so it can't be ${ACTION_PAST[action]}.` };
  }
  return { ok: true, to: rule.to ?? from };
}

const ACTION_PAST: Record<Exclude<POAction, "cancel">, string> = {
  accept: "accepted",
  revise: "revised",
  reject: "rejected",
  prepare: "marked prepared",
  markPaid: "marked paid",
  dispatch: "dispatched",
  deliver: "marked delivered",
  complete: "accepted as received",
  delay: "marked delayed",
  clearDelay: "updated",
};

/**
 * Dispatch gate: the bakery ships only after every active (not rejected/cancelled) PO in the
 * order has been paid. Returns how many active POs are still unpaid.
 */
export function dispatchGate(orderPoStatuses: POStatus[]): { open: boolean; unpaid: number; active: number } {
  const active = orderPoStatuses.filter(isActive);
  const unpaid = active.filter((s) => stageIndex(s) < stageIndex("PAID")).length;
  return { open: active.length > 0 && unpaid === 0, unpaid, active: active.length };
}

export interface Rollup {
  /** Least-advanced active stage, or the closed status when nothing is active. */
  status: POStatus;
  /** True when active POs are at different stages. */
  mixed: boolean;
  /** Most advanced active stage (for "Partially …" labels). */
  furthest: POStatus;
  delayed: boolean;
  counts: Partial<Record<POStatus, number>>;
}

export function rollup(pos: Array<{ status: POStatus; isDelayed?: boolean }>): Rollup {
  if (pos.length === 0) throw new Error("An order must have at least one purchase order");
  const counts: Partial<Record<POStatus, number>> = {};
  for (const p of pos) counts[p.status] = (counts[p.status] ?? 0) + 1;
  const active = pos.filter((p) => isActive(p.status)) as Array<{ status: Stage; isDelayed?: boolean }>;
  if (active.length === 0) {
    const status: POStatus = pos.every((p) => p.status === "REJECTED") ? "REJECTED" : "CANCELLED";
    return { status, mixed: false, furthest: status, delayed: false, counts };
  }
  const idx = active.map((p) => stageIndex(p.status));
  const min = STAGES[Math.min(...idx)];
  const max = STAGES[Math.max(...idx)];
  return {
    status: min,
    mixed: min !== max,
    furthest: max,
    delayed: active.some((p) => p.isDelayed && p.status !== "DELIVERED" && p.status !== "COMPLETED"),
    counts,
  };
}

const LABELS: Record<POStatus, string> = {
  PENDING: "Pending",
  PREPARING: "Preparing",
  PREPARED: "Prepared",
  PAID: "Paid",
  DISPATCHED: "Dispatched",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

const PARTIAL: Record<POStatus, string> = {
  PENDING: "Pending",
  PREPARING: "Partly accepted",
  PREPARED: "Partly prepared",
  PAID: "Partly paid",
  DISPATCHED: "Partly dispatched",
  DELIVERED: "Partly delivered",
  COMPLETED: "Partly completed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export function label(s: POStatus): string {
  return LABELS[s];
}

/** Human label for an order roll-up, e.g. "Partly paid" when some branches are paid. */
export function rollupLabel(r: Rollup): string {
  return r.mixed ? PARTIAL[r.furthest] : LABELS[r.status];
}

/** Plain-language explanation of what happens next, from the client's point of view. */
export function nextStepForClient(s: POStatus): string {
  switch (s) {
    case "PENDING":
      return "Waiting for the bakery to confirm.";
    case "PREPARING":
      return "Confirmed and being baked.";
    case "PREPARED":
      return "Ready. Pay the invoice to release dispatch.";
    case "PAID":
      return "Paid. Dispatch starts once every branch invoice in this order is paid.";
    case "DISPATCHED":
      return "On the way.";
    case "DELIVERED":
      return "Delivered. Confirm you received it.";
    case "COMPLETED":
      return "Received and closed.";
    case "REJECTED":
      return "The bakery couldn't take this order.";
    case "CANCELLED":
      return "Cancelled.";
  }
}
