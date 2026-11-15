import "server-only";
import { db } from "../db";
import type { Prisma } from "@/generated/prisma/client";
import { dbDateToYmd } from "../domain/dates";
import { poDisplayNumber } from "../domain/numbering";
import { dispatchGate, rollup, rollupLabel, type POStatus } from "../domain/status";
import { effectiveQty, lineTax } from "../services/orders";

export type OrderScope = { role: "ADMIN" } | { role: "CLIENT"; clientId: string };

function scopeWhere(scope: OrderScope): Prisma.OrderWhereInput {
  return scope.role === "ADMIN" ? {} : { clientId: scope.clientId };
}

export interface OrderListFilter {
  status?: string; // "open" | "attention" | POStatus | "all"
  clientId?: string;
  q?: string;
  from?: string;
  to?: string;
}

export async function listOrders(scope: OrderScope, f: OrderListFilter = {}, take = 200) {
  const where: Prisma.OrderWhereInput = { ...scopeWhere(scope) };
  if (f.clientId && scope.role === "ADMIN") where.clientId = f.clientId;
  if (f.q) {
    const q = f.q.trim();
    where.OR = [
      { number: { contains: q, mode: "insensitive" } },
      { purchaseOrders: { some: { number: { contains: q, mode: "insensitive" } } } },
      { client: { displayName: { contains: q, mode: "insensitive" } } },
    ];
  }
  if (f.from || f.to) {
    where.deliveryDate = {
      ...(f.from ? { gte: new Date(`${f.from}T00:00:00Z`) } : {}),
      ...(f.to ? { lte: new Date(`${f.to}T00:00:00Z`) } : {}),
    };
  }
  const orders = await db.order.findMany({
    where,
    orderBy: [{ placedAt: "desc" }],
    take,
    include: {
      client: { select: { id: true, displayName: true, code: true, logoPath: true } },
      purchaseOrders: {
        select: {
          id: true,
          status: true,
          isDelayed: true,
          totalPaise: true,
          branch: { select: { name: true, code: true } },
          invoice: { select: { status: true } },
        },
      },
    },
  });
  const rows = orders.map((o) => {
    const r = rollup(o.purchaseOrders);
    const active = o.purchaseOrders.filter((p) => p.status !== "REJECTED" && p.status !== "CANCELLED");
    return {
      id: o.id,
      number: o.number,
      client: o.client,
      placedAt: o.placedAt,
      deliveryDate: dbDateToYmd(o.deliveryDate),
      branchCount: o.purchaseOrders.length,
      branches: o.purchaseOrders.map((p) => p.branch.code),
      totalPaise: active.reduce((s, p) => s + p.totalPaise, 0),
      rollup: r,
      statusLabel: rollupLabel(r),
      needsAction: needsAdminAction(o.purchaseOrders),
      paymentReported: o.purchaseOrders.some((p) => p.invoice?.status === "PAYMENT_REPORTED"),
    };
  });
  const status = f.status ?? "all";
  return rows.filter((r) => {
    if (status === "all") return true;
    if (status === "open") return !["COMPLETED", "REJECTED", "CANCELLED"].includes(r.rollup.status);
    if (status === "attention") return r.needsAction;
    if (status === "delayed") return r.rollup.delayed;
    return r.rollup.status === status || (r.rollup.counts[status as POStatus] ?? 0) > 0;
  });
}

/** Something the bakery has to do: accept, confirm a reported payment, dispatch, or deliver. */
function needsAdminAction(pos: Array<{ status: POStatus; invoice: { status: string } | null }>): boolean {
  const gate = dispatchGate(pos.map((p) => p.status));
  return pos.some(
    (p) =>
      p.status === "PENDING" ||
      p.status === "PREPARING" ||
      p.invoice?.status === "PAYMENT_REPORTED" ||
      (p.status === "PAID" && gate.open) ||
      p.status === "DISPATCHED",
  );
}

export type OrderListRow = Awaited<ReturnType<typeof listOrders>>[number];

export async function getOrderDetail(scope: OrderScope, orderId: string) {
  const order = await db.order.findFirst({
    where: { id: orderId, ...scopeWhere(scope) },
    include: {
      client: true,
      placedBy: { select: { name: true, email: true } },
      purchaseOrders: {
        orderBy: { createdAt: "asc" },
        include: {
          branch: true,
          lines: { orderBy: { sortOrder: "asc" }, include: { product: { select: { imagePath: true, shelfLifeHours: true } } } },
          invoice: true,
          dispatch: { include: { transporter: true } },
        },
      },
    },
  });
  if (!order) return null;
  const events = await db.statusEvent.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "desc" }, take: 100 });
  const statuses = order.purchaseOrders.map((p) => p.status);
  const r = rollup(order.purchaseOrders);
  const gate = dispatchGate(statuses);
  const pos = order.purchaseOrders.map((po) => {
    const lines = po.lines.map((l) => ({
      ...l,
      effectiveQty: effectiveQty(l),
      tax: lineTax(l, po.interState),
      orderedTax: lineTax(l, po.interState, true),
    }));
    return { ...po, displayNumber: poDisplayNumber(po.number, po.revision), lines };
  });
  const active = pos.filter((p) => p.status !== "REJECTED" && p.status !== "CANCELLED");
  return {
    ...order,
    deliveryYmd: dbDateToYmd(order.deliveryDate),
    purchaseOrders: pos,
    events,
    rollup: r,
    statusLabel: rollupLabel(r),
    gate,
    totals: {
      orderedPaise: pos.reduce((s, p) => s + p.orderedTotalPaise, 0),
      currentPaise: active.reduce((s, p) => s + p.totalPaise, 0),
      invoicedPaise: pos.reduce((s, p) => s + (p.invoice && p.invoice.status !== "VOID" ? p.invoice.totalPaise : 0), 0),
      paidPaise: pos.reduce((s, p) => s + (p.invoice?.status === "PAID" ? p.invoice.totalPaise : 0), 0),
    },
  };
}

export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;
export type OrderDetailPo = OrderDetail["purchaseOrders"][number];

export async function listInvoices(scope: OrderScope, status?: string) {
  const invoices = await db.invoice.findMany({
    where: {
      po: { order: scopeWhere(scope) },
      ...(status && status !== "all" ? { status: status as "UNPAID" | "PAYMENT_REPORTED" | "PAID" | "VOID" } : {}),
    },
    orderBy: { issuedAt: "desc" },
    take: 300,
    include: {
      po: {
        select: {
          id: true,
          number: true,
          revision: true,
          status: true,
          branch: { select: { name: true, code: true } },
          order: { select: { id: true, number: true, deliveryDate: true, client: { select: { id: true, displayName: true } } } },
        },
      },
    },
  });
  return invoices.map((i) => ({ ...i, poDisplayNumber: poDisplayNumber(i.po.number, i.po.revision) }));
}
