import "server-only";
import { db } from "../db";
import { addDays, dbDateToYmd, istDay, ymdToDbDate } from "../domain/dates";
import { dispatchGate, type POStatus } from "../domain/status";
import { effectiveQty, lineTax } from "../services/orders";

const OPEN_FOR_KITCHEN: POStatus[] = ["PENDING", "PREPARING", "PREPARED", "PAID"];

// ───────────────────────── kitchen ─────────────────────────

/** Effective delivery date of a PO: the delayed date if set, otherwise the order's date. */
function effectiveDay(po: { delayedUntil: Date | null; order: { deliveryDate: Date } }): string {
  return dbDateToYmd(po.delayedUntil ?? po.order.deliveryDate);
}

export async function kitchenBoard(dayYmd: string) {
  const day = ymdToDbDate(dayYmd);
  const pos = await db.purchaseOrder.findMany({
    where: {
      status: { in: OPEN_FOR_KITCHEN },
      OR: [{ delayedUntil: day }, { delayedUntil: null, order: { deliveryDate: day } }],
    },
    include: {
      order: { select: { number: true, deliveryDate: true, client: { select: { displayName: true } } } },
      branch: { select: { name: true, code: true } },
      lines: { include: { product: { select: { name: true, code: true, category: true, imagePath: true, shelfLifeHours: true } } } },
    },
  });
  type Row = {
    productId: string;
    name: string;
    code: string;
    category: string;
    imagePath: string | null;
    shelfLifeHours: number;
    toBake: number;
    awaiting: number;
    ready: number;
    branches: Array<{ client: string; branch: string; code: string; qty: number; stage: "pending" | "baking" | "ready" }>;
  };
  const rows = new Map<string, Row>();
  for (const po of pos) {
    for (const l of po.lines) {
      const qty = po.status === "PENDING" ? l.orderedQty : effectiveQty(l);
      if (qty === 0) continue;
      const r = rows.get(l.productId) ?? {
        productId: l.productId,
        name: l.product.name,
        code: l.product.code,
        category: l.product.category,
        imagePath: l.product.imagePath,
        shelfLifeHours: l.product.shelfLifeHours,
        toBake: 0,
        awaiting: 0,
        ready: 0,
        branches: [],
      };
      if (po.status === "PREPARING") r.toBake += qty;
      else if (po.status === "PENDING") r.awaiting += qty;
      else r.ready += qty;
      // One chip per client branch and stage, summing several orders for the same day.
      const stage = po.status === "PENDING" ? "pending" : po.status === "PREPARING" ? "baking" : "ready";
      const existing = r.branches.find((x) => x.client === po.order.client.displayName && x.code === po.branch.code && x.stage === stage);
      if (existing) existing.qty += qty;
      else r.branches.push({ client: po.order.client.displayName, branch: po.branch.name, code: po.branch.code, qty, stage });
      rows.set(l.productId, r);
    }
  }
  const list = [...rows.values()].sort((a, b) => a.category.localeCompare(b.category) || b.toBake - a.toBake || a.name.localeCompare(b.name));
  return {
    day: dayYmd,
    rows: list,
    totals: {
      toBake: list.reduce((s, r) => s + r.toBake, 0),
      awaiting: list.reduce((s, r) => s + r.awaiting, 0),
      ready: list.reduce((s, r) => s + r.ready, 0),
      purchaseOrders: pos.length,
      delayed: pos.filter((p) => p.isDelayed).length,
    },
  };
}

/** Next 10 days with kitchen work, for the day picker. */
export async function kitchenDays() {
  const today = istDay();
  const pos = await db.purchaseOrder.findMany({
    where: { status: { in: OPEN_FOR_KITCHEN } },
    select: { status: true, delayedUntil: true, order: { select: { deliveryDate: true } } },
  });
  const counts = new Map<string, { preparing: number; pending: number }>();
  for (const p of pos) {
    const d = effectiveDay(p);
    const c = counts.get(d) ?? { preparing: 0, pending: 0 };
    if (p.status === "PENDING") c.pending++;
    else if (p.status === "PREPARING") c.preparing++;
    counts.set(d, c);
  }
  return Array.from({ length: 10 }, (_, i) => {
    const d = addDays(today, i);
    return { day: d, ...(counts.get(d) ?? { preparing: 0, pending: 0 }) };
  });
}

// ───────────────────────── dashboards ─────────────────────────

export async function adminActionQueue() {
  const [pendingApprovals, invitedClients, resetRequests, productRequests, pos, recentOrders] = await Promise.all([
    db.client.count({ where: { status: "PENDING_APPROVAL" } }),
    db.client.count({ where: { status: "INVITED" } }),
    db.passwordResetRequest.count({ where: { status: "REQUESTED" } }),
    db.clientProduct.count({ where: { kind: "SUGGESTED", requestedAt: { not: null } } }),
    db.purchaseOrder.findMany({
      where: { status: { in: ["PENDING", "PREPARING", "PREPARED", "PAID", "DISPATCHED"] } },
      select: { id: true, orderId: true, status: true, isDelayed: true, totalPaise: true, invoice: { select: { status: true, totalPaise: true } } },
    }),
    db.order.count({ where: { placedAt: { gte: new Date(Date.now() - 864e5) } } }),
  ]);
  const byOrder = new Map<string, POStatus[]>();
  for (const p of pos) byOrder.set(p.orderId, [...(byOrder.get(p.orderId) ?? []), p.status]);
  const allOrderPos = await db.purchaseOrder.findMany({ where: { orderId: { in: [...byOrder.keys()] } }, select: { orderId: true, status: true } });
  const full = new Map<string, POStatus[]>();
  for (const p of allOrderPos) full.set(p.orderId, [...(full.get(p.orderId) ?? []), p.status]);
  const readyToDispatch = pos.filter((p) => p.status === "PAID" && dispatchGate(full.get(p.orderId) ?? []).open).length;
  return {
    pendingApprovals,
    invitedClients,
    resetRequests,
    productRequests,
    pendingPos: pos.filter((p) => p.status === "PENDING").length,
    preparingPos: pos.filter((p) => p.status === "PREPARING").length,
    paymentReported: pos.filter((p) => p.invoice?.status === "PAYMENT_REPORTED").length,
    unpaidInvoices: pos.filter((p) => p.invoice?.status === "UNPAID").length,
    readyToDispatch,
    inTransit: pos.filter((p) => p.status === "DISPATCHED").length,
    delayed: pos.filter((p) => p.isDelayed).length,
    outstandingPaise: pos.reduce(
      (s, p) => s + (p.invoice && (p.invoice.status === "UNPAID" || p.invoice.status === "PAYMENT_REPORTED") ? p.invoice.totalPaise : 0),
      0,
    ),
    ordersLast24h: recentOrders,
  };
}

// ───────────────────────── analytics ─────────────────────────

export interface AnalyticsScope {
  clientId?: string;
}

export async function analytics(scope: AnalyticsScope, days: number) {
  const today = istDay();
  const fromYmd = addDays(today, -(days - 1));
  const from = new Date(`${fromYmd}T00:00:00+05:30`);
  const pos = await db.purchaseOrder.findMany({
    where: { createdAt: { gte: from }, ...(scope.clientId ? { order: { clientId: scope.clientId } } : {}) },
    include: {
      order: { select: { id: true, deliveryDate: true, placedAt: true, client: { select: { id: true, displayName: true } } } },
      branch: { select: { id: true, name: true, code: true } },
      lines: { include: { product: { select: { id: true, name: true, category: true } } } },
      invoice: { select: { status: true, totalPaise: true, issuedAt: true, paidAt: true } },
    },
  });
  const outstanding = await db.invoice.aggregate({
    _sum: { totalPaise: true },
    _count: true,
    where: { status: { in: ["UNPAID", "PAYMENT_REPORTED"] }, ...(scope.clientId ? { po: { order: { clientId: scope.clientId } } } : {}) },
  });

  const active = pos.filter((p) => p.status !== "REJECTED" && p.status !== "CANCELLED");
  const accepted = active.filter((p) => p.status !== "PENDING");
  const orderIds = new Set(pos.map((p) => p.orderId));
  const orderValue = active.reduce((s, p) => s + p.totalPaise, 0);
  const invoiced = pos.reduce((s, p) => s + (p.invoice && p.invoice.status !== "VOID" ? p.invoice.totalPaise : 0), 0);
  const collected = pos.reduce((s, p) => s + (p.invoice?.status === "PAID" ? p.invoice.totalPaise : 0), 0);

  let orderedQty = 0;
  let confirmedQty = 0;
  for (const p of accepted) for (const l of p.lines) {
    orderedQty += l.orderedQty;
    confirmedQty += effectiveQty(l);
  }
  const delivered = pos.filter((p) => p.deliveredAt);
  const onTime = delivered.filter((p) => istDay(p.deliveredAt!) <= dbDateToYmd(p.order.deliveryDate)).length;

  // daily trend by order day (IST)
  const trend = Array.from({ length: days }, (_, i) => ({ day: addDays(fromYmd, i), valuePaise: 0, orders: 0 }));
  const trendIdx = new Map(trend.map((t, i) => [t.day, i]));
  const ordersPerDay = new Map<string, Set<string>>();
  for (const p of active) {
    const d = istDay(p.order.placedAt);
    const i = trendIdx.get(d);
    if (i === undefined) continue;
    trend[i].valuePaise += p.totalPaise;
    const s = ordersPerDay.get(d) ?? new Set();
    s.add(p.orderId);
    ordersPerDay.set(d, s);
  }
  for (const t of trend) t.orders = ordersPerDay.get(t.day)?.size ?? 0;

  // by client or by branch
  const groups = new Map<string, { id: string; name: string; orders: Set<string>; valuePaise: number; ordered: number; confirmed: number; pos: number; rejected: number }>();
  for (const p of pos) {
    const key = scope.clientId ? p.branch.id : p.order.client.id;
    const name = scope.clientId ? `${p.branch.name} (${p.branch.code})` : p.order.client.displayName;
    const g = groups.get(key) ?? { id: key, name, orders: new Set(), valuePaise: 0, ordered: 0, confirmed: 0, pos: 0, rejected: 0 };
    g.pos++;
    g.orders.add(p.orderId);
    if (p.status === "REJECTED" || p.status === "CANCELLED") g.rejected++;
    else {
      g.valuePaise += p.totalPaise;
      if (p.status !== "PENDING") for (const l of p.lines) {
        g.ordered += l.orderedQty;
        g.confirmed += effectiveQty(l);
      }
    }
    groups.set(key, g);
  }
  const byGroup = [...groups.values()]
    .map((g) => ({ id: g.id, name: g.name, orders: g.orders.size, valuePaise: g.valuePaise, fulfilment: g.ordered ? g.confirmed / g.ordered : null, closed: g.rejected, pos: g.pos }))
    .sort((a, b) => b.valuePaise - a.valuePaise);

  // by product
  const products = new Map<string, { id: string; name: string; category: string; qty: number; taxablePaise: number; clients: Set<string> }>();
  for (const p of active) {
    for (const l of p.lines) {
      const q = p.status === "PENDING" ? l.orderedQty : effectiveQty(l);
      if (!q) continue;
      const r = products.get(l.productId) ?? { id: l.productId, name: l.product.name, category: l.product.category, qty: 0, taxablePaise: 0, clients: new Set() };
      r.qty += q;
      r.taxablePaise += lineTax(l, p.interState, p.status === "PENDING").taxablePaise;
      r.clients.add(scope.clientId ? p.branch.id : p.order.client.id);
      products.set(l.productId, r);
    }
  }
  const byProduct = [...products.values()]
    .map((r) => ({ id: r.id, name: r.name, category: r.category, qty: r.qty, taxablePaise: r.taxablePaise, reach: r.clients.size }))
    .sort((a, b) => b.taxablePaise - a.taxablePaise);

  const statusMix: Record<string, number> = {};
  for (const p of pos) statusMix[p.status] = (statusMix[p.status] ?? 0) + 1;

  return {
    range: { from: fromYmd, to: today, days },
    kpis: {
      orders: orderIds.size,
      orderValuePaise: orderValue,
      avgOrderPaise: orderIds.size ? Math.round(orderValue / orderIds.size) : 0,
      invoicedPaise: invoiced,
      collectedPaise: collected,
      outstandingPaise: outstanding._sum.totalPaise ?? 0,
      outstandingCount: outstanding._count,
      fulfilment: orderedQty ? confirmedQty / orderedQty : null,
      onTime: delivered.length ? onTime / delivered.length : null,
      deliveredCount: delivered.length,
      closedRate: pos.length ? (pos.length - active.length) / pos.length : null,
    },
    trend,
    byGroup,
    byProduct,
    statusMix,
  };
}

export type Analytics = Awaited<ReturnType<typeof analytics>>;
