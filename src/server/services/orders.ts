import "server-only";
import { now } from "../domain/clock";
import type { Tx } from "../db";
import type { POStatus as DbPOStatus, Prisma, Role } from "@/generated/prisma/client";
import { NotFoundError, UserError } from "../errors";
import { computeLine, isInterState, sumTaxes, type LineTax } from "../domain/gst";
import { dispatchGate, label, transition, type POAction, type POStatus } from "../domain/status";
import { dbDateToYmd, formatDay, isYmd, istDay, maxDeliveryDay, minDeliveryDay, ymdToDbDate } from "../domain/dates";
import { invoiceCounterKey, invoiceNumber, orderCounterKey, orderNumber, poCounterKey, poDisplayNumber, poNumber } from "../domain/numbering";
import { formatRupees } from "../domain/money";
import { nextSequence } from "./counters";
import { notifyAdmins, notifyClient, recordEvent } from "./notify";
import { getInvoiceTemplate, getPoTemplate } from "./templates";
import { billingSnapshot, shippingSnapshot } from "./snapshots";

export interface Actor {
  id: string;
  name: string;
  email: string;
  role: Role;
  clientId: string | null;
}
type After = (fn: () => Promise<unknown>) => void;

// ───────────────────────── helpers ─────────────────────────

interface LineForTotals {
  orderedQty: number;
  approvedQty: number | null;
  ratePaise: number;
  gstRateBps: number;
}

export function effectiveQty(l: { orderedQty: number; approvedQty: number | null }): number {
  return l.approvedQty ?? l.orderedQty;
}

export function lineTax(l: LineForTotals, interState: boolean, useOrdered = false): LineTax {
  return computeLine(useOrdered ? l.orderedQty : effectiveQty(l), l.ratePaise, l.gstRateBps, interState);
}

export function poTotals(lines: LineForTotals[], interState: boolean, useOrdered = false): LineTax {
  return sumTaxes(lines.map((l) => lineTax(l, interState, useOrdered)));
}

function actorRef(a: Actor) {
  return { id: a.id, name: a.name, role: a.role };
}

async function loadPo(tx: Tx, poId: string, actor: Actor) {
  const po = await tx.purchaseOrder.findUnique({
    where: { id: poId },
    include: {
      order: { select: { id: true, number: true, clientId: true, deliveryDate: true } },
      branch: { select: { name: true, code: true } },
      lines: { orderBy: { sortOrder: "asc" } },
      invoice: true,
    },
  });
  if (!po || (actor.role === "CLIENT" && po.order.clientId !== actor.clientId)) {
    throw new NotFoundError("That purchase order");
  }
  return po;
}

function must(from: POStatus, action: POAction, actor: Actor): POStatus {
  const r = transition(from, action, actor.role);
  if (!r.ok) throw new UserError(r.reason);
  return r.to;
}

/** Status update that only succeeds if nobody changed the PO since we read it. */
async function guardedUpdate(tx: Tx, poId: string, from: DbPOStatus, data: Prisma.PurchaseOrderUpdateManyMutationInput) {
  const r = await tx.purchaseOrder.updateMany({ where: { id: poId, status: from }, data });
  if (r.count !== 1) throw new UserError("Someone else just updated this branch order. Refresh the page and try again.");
}

function poName(po: { number: string; revision: number; branch: { name: string } }) {
  return `${poDisplayNumber(po.number, po.revision)} (${po.branch.name})`;
}

const orderHref = (role: "ADMIN" | "CLIENT", orderId: string) =>
  role === "ADMIN" ? `/admin/orders/${orderId}` : `/portal/orders/${orderId}`;

// ───────────────────────── place order (client) ─────────────────────────

export interface PlaceOrderInput {
  deliveryDate: string;
  notes?: string;
  lines: Array<{ branchId: string; productId: string; qty: number }>;
}

export async function placeOrder(tx: Tx, actor: Actor, input: PlaceOrderInput, after: After) {
  if (actor.role !== "CLIENT" || !actor.clientId) throw new UserError("Only client accounts can place orders.");
  const clientId = actor.clientId;

  if (!isYmd(input.deliveryDate)) throw new UserError("Choose a delivery date.", { deliveryDate: "Choose a valid date." });
  const min = minDeliveryDay();
  const max = maxDeliveryDay();
  if (input.deliveryDate < min || input.deliveryDate > max) {
    throw new UserError(`Delivery date must be between ${formatDay(min)} and ${formatDay(max)}.`, {
      deliveryDate: `Pick a date from ${formatDay(min)} onwards.`,
    });
  }

  const lines = input.lines.filter((l) => l.qty > 0);
  if (lines.length === 0) throw new UserError("Add a quantity for at least one product.");
  const seen = new Set<string>();
  for (const l of lines) {
    if (!Number.isSafeInteger(l.qty) || l.qty < 1 || l.qty > 100_000) throw new UserError("Quantities must be whole numbers between 1 and 100,000.");
    const key = `${l.branchId}|${l.productId}`;
    if (seen.has(key)) throw new UserError("The same product appears twice for one branch. Refresh and try again.");
    seen.add(key);
  }

  const client = await tx.client.findUnique({ where: { id: clientId } });
  if (!client || client.status !== "ACTIVE" || !client.code) throw new UserError("Your account isn't active, so orders can't be placed.");

  const branchIds = [...new Set(lines.map((l) => l.branchId))];
  const branches = await tx.branch.findMany({ where: { id: { in: branchIds }, clientId, isActive: true } });
  if (branches.length !== branchIds.length) throw new UserError("One of the branches is no longer active. Refresh the page and try again.");
  const noAddress = branches.find((b) => !b.addressLine1);
  if (noAddress) throw new UserError(`Add a delivery address for ${noAddress.name} before ordering for it.`);

  const productIds = [...new Set(lines.map((l) => l.productId))];
  const offered = await tx.clientProduct.findMany({
    where: { clientId, kind: "OFFERED", productId: { in: productIds }, product: { status: "ACTIVE" } },
    include: { product: true },
  });
  if (offered.length !== productIds.length) {
    throw new UserError("Some products in your order are no longer available. Refresh the page to see the current list.");
  }
  const offerByProduct = new Map(offered.map((o) => [o.productId, o]));

  const poTemplate = await getPoTemplate(tx);
  const today = istDay();
  const orderSeq = await nextSequence(tx, orderCounterKey(today));
  const order = await tx.order.create({
    data: {
      number: orderNumber(today, orderSeq),
      clientId,
      placedById: actor.id,
      deliveryDate: ymdToDbDate(input.deliveryDate),
      notes: input.notes?.trim() || null,
      placedAt: now(),
    },
  });

  const billing = billingSnapshot(client);
  const sortedBranches = [...branches].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name));
  let orderTotal = 0;
  for (const branch of sortedBranches) {
    const branchLines = lines
      .filter((l) => l.branchId === branch.id)
      .map((l) => ({ l, cp: offerByProduct.get(l.productId)! }))
      .sort((a, b) => a.cp.sortOrder - b.cp.sortOrder || a.cp.product.name.localeCompare(b.cp.product.name));
    const interState = isInterState(branch.gstin ? { gstin: branch.gstin } : { stateCode: branch.stateCode });
    const lineData = branchLines.map(({ l, cp }, i) => ({
      productId: cp.productId,
      sortOrder: i + 1,
      productCode: cp.product.code,
      productName: cp.product.name,
      clientItemName: cp.clientItemName,
      clientSku: cp.clientSku,
      hsn: cp.product.hsn,
      uom: cp.product.uom,
      gstRateBps: cp.product.gstRateBps,
      ratePaise: cp.pricePaise ?? cp.product.basePricePaise,
      mrpPaise: cp.product.mrpPaise,
      orderedQty: l.qty,
      approvedQty: null,
    }));
    const totals = poTotals(lineData, interState);
    orderTotal += totals.totalPaise;
    const poSeq = await nextSequence(tx, poCounterKey(today));
    const po = await tx.purchaseOrder.create({
      data: {
        number: poNumber(today, poSeq, client.code, branch.code),
        orderId: order.id,
        branchId: branch.id,
        vendorSnapshot: poTemplate.vendor,
        billingSnapshot: billing as unknown as Prisma.InputJsonValue,
        shippingSnapshot: shippingSnapshot(client, branch) as unknown as Prisma.InputJsonValue,
        interState,
        taxablePaise: totals.taxablePaise,
        cgstPaise: totals.cgstPaise,
        sgstPaise: totals.sgstPaise,
        igstPaise: totals.igstPaise,
        totalPaise: totals.totalPaise,
        orderedTotalPaise: totals.totalPaise,
        createdAt: now(),
        lines: { create: lineData },
      },
    });
    await recordEvent(tx, { entityType: "PO", entityId: po.id, orderId: order.id, action: "raised", toStatus: "PENDING", actor: actorRef(actor) });
  }
  await recordEvent(tx, {
    entityType: "ORDER",
    entityId: order.id,
    orderId: order.id,
    action: "placed",
    note: `${sortedBranches.length} branch${sortedBranches.length > 1 ? "es" : ""}, delivery ${formatDay(input.deliveryDate)}`,
    actor: actorRef(actor),
  });
  await notifyAdmins(
    tx,
    {
      type: "order.placed",
      title: `New order ${order.number} from ${client.displayName}`,
      body: `${sortedBranches.length} branch purchase order${sortedBranches.length > 1 ? "s" : ""} worth ${formatRupees(orderTotal)} for delivery on ${formatDay(input.deliveryDate)}.`,
      href: orderHref("ADMIN", order.id),
    },
    after,
  );
  return { orderId: order.id, number: order.number };
}

// ───────────────────────── bakery decisions ─────────────────────────

export async function acceptPo(tx: Tx, actor: Actor, poId: string, after: After) {
  const po = await loadPo(tx, poId, actor);
  const to = must(po.status, "accept", actor);
  await tx.$executeRaw`UPDATE "PurchaseOrderLine" SET "approvedQty" = "orderedQty" WHERE "poId" = ${po.id}`;
  await guardedUpdate(tx, po.id, po.status, { status: to, acceptedAt: now() });
  await recordEvent(tx, { entityType: "PO", entityId: po.id, orderId: po.orderId, action: "accepted", fromStatus: po.status, toStatus: to, actor: actorRef(actor) });
  await notifyClient(
    tx,
    po.order.clientId,
    {
      type: "po.accepted",
      title: `${po.branch.name}: order confirmed`,
      body: `${poName(po)} is confirmed in full and is being prepared for ${formatDay(dbDateToYmd(po.order.deliveryDate))}.`,
      href: orderHref("CLIENT", po.orderId),
    },
    after,
  );
}

export interface ReviseInput {
  poId: string;
  note: string;
  lines: Array<{ lineId: string; approvedQty: number }>;
}

export async function revisePo(tx: Tx, actor: Actor, input: ReviseInput, after: After) {
  const po = await loadPo(tx, input.poId, actor);
  const to = must(po.status, "revise", actor);
  const byId = new Map(input.lines.map((l) => [l.lineId, l.approvedQty]));
  if (byId.size !== po.lines.length || po.lines.some((l) => !byId.has(l.id))) {
    throw new UserError("Set a quantity for every line, including the ones you are not changing.");
  }
  for (const l of po.lines) {
    const q = byId.get(l.id)!;
    if (!Number.isSafeInteger(q) || q < 0 || q > l.orderedQty) {
      throw new UserError(`${l.productName}: confirmed quantity must be between 0 and the ordered ${l.orderedQty}.`);
    }
  }
  if (po.lines.every((l) => byId.get(l.id) === 0)) {
    throw new UserError("Every line is set to 0. Reject the branch order instead.");
  }
  const changed = po.lines.some((l) => byId.get(l.id) !== effectiveQty(l));
  if (!changed) {
    if (po.status === "PENDING") return acceptPo(tx, actor, po.id, after);
    throw new UserError("No quantities changed.");
  }
  const note = input.note.trim();
  if (note.length < 3) throw new UserError("Add a short reason so the client knows why.", { note: "Explain the change." });

  for (const l of po.lines) {
    await tx.purchaseOrderLine.update({ where: { id: l.id }, data: { approvedQty: byId.get(l.id)! } });
  }
  const updatedLines = po.lines.map((l) => ({ ...l, approvedQty: byId.get(l.id)! }));
  const totals = poTotals(updatedLines, po.interState);
  const revision = po.revision + 1;
  await guardedUpdate(tx, po.id, po.status, {
    status: to,
    revision,
    revisionNote: note,
    acceptedAt: po.acceptedAt ?? now(),
    taxablePaise: totals.taxablePaise,
    cgstPaise: totals.cgstPaise,
    sgstPaise: totals.sgstPaise,
    igstPaise: totals.igstPaise,
    totalPaise: totals.totalPaise,
  });
  const changes = po.lines
    .filter((l) => byId.get(l.id) !== effectiveQty(l))
    .map((l) => `${l.clientItemName ?? l.productName}: ${effectiveQty(l)} → ${byId.get(l.id)}`)
    .join("; ");
  await recordEvent(tx, {
    entityType: "PO",
    entityId: po.id,
    orderId: po.orderId,
    action: `revised to R${revision}`,
    fromStatus: po.status,
    toStatus: to,
    note: `${note} (${changes})`,
    actor: actorRef(actor),
  });
  await notifyClient(
    tx,
    po.order.clientId,
    {
      type: "po.revised",
      title: `${po.branch.name}: order confirmed with changes`,
      body: `${poDisplayNumber(po.number, revision)} was revised: ${note}. New total ${formatRupees(totals.totalPaise)} (was ${formatRupees(po.orderedTotalPaise)}).`,
      href: orderHref("CLIENT", po.orderId),
    },
    after,
  );
}

export async function rejectPo(tx: Tx, actor: Actor, poId: string, reason: string, after: After) {
  const po = await loadPo(tx, poId, actor);
  const to = must(po.status, "reject", actor);
  await guardedUpdate(tx, po.id, po.status, { status: to, rejectReason: reason, closedAt: now(), isDelayed: false });
  await recordEvent(tx, { entityType: "PO", entityId: po.id, orderId: po.orderId, action: "rejected", fromStatus: po.status, toStatus: to, note: reason, actor: actorRef(actor) });
  await notifyClient(
    tx,
    po.order.clientId,
    { type: "po.rejected", title: `${po.branch.name}: order not accepted`, body: `${poName(po)} was rejected: ${reason}`, href: orderHref("CLIENT", po.orderId) },
    after,
  );
}

async function orderPos(tx: Tx, orderId: string, actor: Actor) {
  const order = await tx.order.findUnique({ where: { id: orderId }, include: { purchaseOrders: { select: { id: true, status: true } } } });
  if (!order || (actor.role === "CLIENT" && order.clientId !== actor.clientId)) throw new NotFoundError("That order");
  return order;
}

export async function acceptAllPending(tx: Tx, actor: Actor, orderId: string, after: After) {
  const order = await orderPos(tx, orderId, actor);
  const pending = order.purchaseOrders.filter((p) => p.status === "PENDING");
  if (pending.length === 0) throw new UserError("There are no pending branch orders to accept.");
  for (const p of pending) await acceptPo(tx, actor, p.id, after);
  return pending.length;
}

export async function rejectAllPending(tx: Tx, actor: Actor, orderId: string, reason: string, after: After) {
  const order = await orderPos(tx, orderId, actor);
  const pending = order.purchaseOrders.filter((p) => p.status === "PENDING");
  if (pending.length === 0) throw new UserError("There are no pending branch orders to reject.");
  for (const p of pending) await rejectPo(tx, actor, p.id, reason, after);
  return pending.length;
}

// ───────────────────────── prepared → invoice ─────────────────────────

export async function preparePo(tx: Tx, actor: Actor, poId: string, after: After) {
  const po = await loadPo(tx, poId, actor);
  const to = must(po.status, "prepare", actor);
  // One invoice per PO (a voided invoice only exists on cancelled POs, which can't be prepared).
  if (po.invoice) throw new UserError("An invoice already exists for this branch order.");
  if (po.lines.every((l) => effectiveQty(l) === 0)) throw new UserError("Nothing to invoice: every line is 0.");
  const tpl = await getInvoiceTemplate(tx);
  const today = istDay();
  const seq = await nextSequence(tx, invoiceCounterKey(today));
  const totals = poTotals(po.lines, po.interState);
  const number = invoiceNumber(tpl.numberPrefix, today, seq);
  const invoice = await tx.invoice.create({
    data: {
      number,
      poId: po.id,
      taxablePaise: totals.taxablePaise,
      cgstPaise: totals.cgstPaise,
      sgstPaise: totals.sgstPaise,
      igstPaise: totals.igstPaise,
      totalPaise: totals.totalPaise,
      issuedAt: now(),
    },
  });
  await guardedUpdate(tx, po.id, po.status, { status: to, preparedAt: now() });
  await recordEvent(tx, { entityType: "PO", entityId: po.id, orderId: po.orderId, action: "prepared", fromStatus: po.status, toStatus: to, actor: actorRef(actor) });
  await recordEvent(tx, { entityType: "INVOICE", entityId: invoice.id, orderId: po.orderId, action: `invoice ${number} issued`, toStatus: "UNPAID", actor: actorRef(actor) });
  await notifyClient(
    tx,
    po.order.clientId,
    {
      type: "invoice.issued",
      title: `Invoice ${number} for ${po.branch.name}`,
      body: `Your ${po.branch.name} order is prepared. Invoice ${number} for ${formatRupees(totals.totalPaise)} is ready. Once paid, let us know from the order page.`,
      href: orderHref("CLIENT", po.orderId),
    },
    after,
  );
  return { invoiceNumber: number };
}

// ───────────────────────── payments ─────────────────────────

async function loadInvoice(tx: Tx, invoiceId: string, actor: Actor) {
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { po: { include: { order: { select: { id: true, number: true, clientId: true } }, branch: { select: { name: true } } } } },
  });
  if (!inv || (actor.role === "CLIENT" && inv.po.order.clientId !== actor.clientId)) throw new NotFoundError("That invoice");
  return inv;
}

export async function reportPayment(tx: Tx, actor: Actor, input: { invoiceId: string; reference: string; note?: string }, after: After) {
  const inv = await loadInvoice(tx, input.invoiceId, actor);
  if (inv.status !== "UNPAID" && inv.status !== "PAYMENT_REPORTED") {
    throw new UserError(inv.status === "PAID" ? "This invoice is already marked paid." : "This invoice was cancelled.");
  }
  const r = await tx.invoice.updateMany({
    where: { id: inv.id, status: inv.status },
    data: { status: "PAYMENT_REPORTED", paymentRef: input.reference.trim(), paymentNote: input.note?.trim() || null, paymentReportedAt: now() },
  });
  if (r.count !== 1) throw new UserError("This invoice was just updated. Refresh and try again.");
  await recordEvent(tx, {
    entityType: "INVOICE",
    entityId: inv.id,
    orderId: inv.po.order.id,
    action: `payment reported for ${inv.number}`,
    fromStatus: inv.status,
    toStatus: "PAYMENT_REPORTED",
    note: `Reference ${input.reference.trim()}`,
    actor: actorRef(actor),
  });
  await notifyAdmins(
    tx,
    {
      type: "invoice.payment_reported",
      title: `Payment reported for ${inv.number}`,
      body: `${inv.po.branch.name} says ${formatRupees(inv.totalPaise)} was paid (reference ${input.reference.trim()}). Confirm it once it reaches the bank.`,
      href: orderHref("ADMIN", inv.po.order.id),
    },
    after,
  );
}

export async function confirmPayment(tx: Tx, actor: Actor, invoiceId: string, after: After) {
  const inv = await loadInvoice(tx, invoiceId, actor);
  if (inv.status !== "UNPAID" && inv.status !== "PAYMENT_REPORTED") {
    throw new UserError(inv.status === "PAID" ? "This invoice is already paid." : "This invoice was cancelled.");
  }
  const poTo = must(inv.po.status, "markPaid", actor);
  const r = await tx.invoice.updateMany({ where: { id: inv.id, status: inv.status }, data: { status: "PAID", paidAt: now() } });
  if (r.count !== 1) throw new UserError("This invoice was just updated. Refresh and try again.");
  await guardedUpdate(tx, inv.poId, inv.po.status, { status: poTo, paidAt: now() });
  await recordEvent(tx, { entityType: "INVOICE", entityId: inv.id, orderId: inv.po.order.id, action: `${inv.number} marked paid`, fromStatus: inv.status, toStatus: "PAID", actor: actorRef(actor) });
  await recordEvent(tx, { entityType: "PO", entityId: inv.poId, orderId: inv.po.order.id, action: "paid", fromStatus: inv.po.status, toStatus: poTo, actor: actorRef(actor) });

  const siblings = await tx.purchaseOrder.findMany({ where: { orderId: inv.po.order.id }, select: { status: true } });
  const gate = dispatchGate(siblings.map((s) => s.status));
  await notifyClient(
    tx,
    inv.po.order.clientId,
    {
      type: "invoice.paid",
      title: `Payment received for ${inv.number}`,
      body: gate.open
        ? `Thank you. All invoices for ${inv.po.order.number} are paid, so dispatch can begin.`
        : `Thank you. ${gate.unpaid} more invoice${gate.unpaid > 1 ? "s" : ""} in ${inv.po.order.number} must be paid before dispatch.`,
      href: orderHref("CLIENT", inv.po.order.id),
    },
    after,
  );
  if (gate.open) {
    await notifyAdmins(tx, {
      type: "order.ready_to_dispatch",
      title: `${inv.po.order.number} is ready to dispatch`,
      body: "Every branch invoice in this order is paid.",
      href: orderHref("ADMIN", inv.po.order.id),
    });
  }
}

// ───────────────────────── dispatch & delivery ─────────────────────────

export interface DispatchInput {
  poId: string;
  transporterId: string;
  vehicleNo: string;
  eWayBillNo?: string;
  lrNo?: string;
  lrDate?: string;
}

export async function dispatchPo(tx: Tx, actor: Actor, input: DispatchInput, after: After) {
  const po = await loadPo(tx, input.poId, actor);
  const to = must(po.status, "dispatch", actor);
  const siblings = await tx.purchaseOrder.findMany({ where: { orderId: po.orderId }, select: { status: true } });
  const gate = dispatchGate(siblings.map((s) => s.status));
  if (!gate.open) {
    throw new UserError(
      `Dispatch opens once every branch invoice in ${po.order.number} is paid. ${gate.unpaid} of ${gate.active} still unpaid.`,
    );
  }
  const transporter = await tx.transporter.findFirst({ where: { id: input.transporterId, isActive: true } });
  if (!transporter) throw new UserError("Choose an active transporter.", { transporterId: "Choose a transporter." });
  if (input.lrDate && !isYmd(input.lrDate)) throw new UserError("LR date is not a valid date.", { lrDate: "Invalid date." });
  await tx.dispatch.create({
    data: {
      poId: po.id,
      transporterId: transporter.id,
      vehicleNo: input.vehicleNo.trim().toUpperCase(),
      eWayBillNo: input.eWayBillNo?.trim() || null,
      lrNo: input.lrNo?.trim() || null,
      lrDate: input.lrDate ? ymdToDbDate(input.lrDate) : null,
      dispatchedAt: now(),
    },
  });
  await guardedUpdate(tx, po.id, po.status, { status: to, dispatchedAt: now() });
  await recordEvent(tx, {
    entityType: "PO",
    entityId: po.id,
    orderId: po.orderId,
    action: "dispatched",
    fromStatus: po.status,
    toStatus: to,
    note: `${transporter.name}, vehicle ${input.vehicleNo.trim().toUpperCase()}`,
    actor: actorRef(actor),
  });
  await notifyClient(
    tx,
    po.order.clientId,
    {
      type: "po.dispatched",
      title: `${po.branch.name}: on the way`,
      body: `${poName(po)} left the bakery with ${transporter.name} (vehicle ${input.vehicleNo.trim().toUpperCase()}).`,
      href: orderHref("CLIENT", po.orderId),
    },
    after,
  );
}

export async function deliverPo(tx: Tx, actor: Actor, poId: string, after: After) {
  const po = await loadPo(tx, poId, actor);
  const to = must(po.status, "deliver", actor);
  await guardedUpdate(tx, po.id, po.status, { status: to, deliveredAt: now(), isDelayed: false });
  await recordEvent(tx, { entityType: "PO", entityId: po.id, orderId: po.orderId, action: "delivered", fromStatus: po.status, toStatus: to, actor: actorRef(actor) });
  await notifyClient(
    tx,
    po.order.clientId,
    {
      type: "po.delivered",
      title: `${po.branch.name}: delivered`,
      body: `${poName(po)} was delivered. Confirm you received it to close the order.`,
      href: orderHref("CLIENT", po.orderId),
    },
    after,
  );
}

export async function completePo(tx: Tx, actor: Actor, input: { poId: string; remark?: string }, after: After) {
  const po = await loadPo(tx, input.poId, actor);
  const to = must(po.status, "complete", actor);
  await guardedUpdate(tx, po.id, po.status, { status: to, completedAt: now(), clientRemark: input.remark?.trim() || null });
  await recordEvent(tx, {
    entityType: "PO",
    entityId: po.id,
    orderId: po.orderId,
    action: "received and accepted",
    fromStatus: po.status,
    toStatus: to,
    note: input.remark?.trim() || null,
    actor: actorRef(actor),
  });
  await notifyAdmins(
    tx,
    {
      type: "po.completed",
      title: `${po.branch.name} confirmed receipt`,
      body: `${poName(po)} is complete.${input.remark?.trim() ? ` Remark: ${input.remark.trim()}` : ""}`,
      href: orderHref("ADMIN", po.orderId),
    },
    after,
  );
}

// ───────────────────────── cancel & delay ─────────────────────────

export async function cancelPo(tx: Tx, actor: Actor, poId: string, reason: string, after: After) {
  const po = await loadPo(tx, poId, actor);
  const to = must(po.status, "cancel", actor);
  let warning: string | null = null;
  if (po.invoice && po.invoice.status !== "VOID") {
    if (po.invoice.status === "PAID") warning = `Invoice ${po.invoice.number} was already paid; settle the refund outside the app.`;
    await tx.invoice.update({ where: { id: po.invoice.id }, data: { status: "VOID", voidedAt: now(), voidReason: `Order cancelled: ${reason}` } });
    await recordEvent(tx, { entityType: "INVOICE", entityId: po.invoice.id, orderId: po.orderId, action: `${po.invoice.number} voided`, fromStatus: po.invoice.status, toStatus: "VOID", actor: actorRef(actor) });
  }
  await guardedUpdate(tx, po.id, po.status, { status: to, cancelReason: reason, cancelledBy: actor.role, closedAt: now(), isDelayed: false });
  await recordEvent(tx, { entityType: "PO", entityId: po.id, orderId: po.orderId, action: "cancelled", fromStatus: po.status, toStatus: to, note: reason, actor: actorRef(actor) });
  const note = {
    type: "po.cancelled",
    title: `${po.branch.name}: order cancelled`,
    body: `${poName(po)} was cancelled by ${actor.role === "ADMIN" ? "Wise Knead Bakes" : actor.name}: ${reason}`,
  };
  if (actor.role === "ADMIN") await notifyClient(tx, po.order.clientId, { ...note, href: orderHref("CLIENT", po.orderId) }, after);
  else await notifyAdmins(tx, { ...note, href: orderHref("ADMIN", po.orderId) }, after);
  return { warning };
}

export async function cancelOrder(tx: Tx, actor: Actor, orderId: string, reason: string, after: After) {
  const order = await orderPos(tx, orderId, actor);
  const cancellable = order.purchaseOrders.filter((p) => transition(p.status, "cancel", actor.role).ok);
  if (cancellable.length === 0) {
    throw new UserError(
      actor.role === "CLIENT"
        ? "Nothing left to cancel: the bakery has already confirmed every branch. Contact them to change it."
        : "Nothing in this order can be cancelled any more.",
    );
  }
  const warnings: string[] = [];
  for (const p of cancellable) {
    const r = await cancelPo(tx, actor, p.id, reason, after);
    if (r.warning) warnings.push(r.warning);
  }
  return { cancelled: cancellable.length, skipped: order.purchaseOrders.length - cancellable.length, warnings };
}

export async function delayPo(tx: Tx, actor: Actor, input: { poId: string; reason: string; until: string }, after: After) {
  const po = await loadPo(tx, input.poId, actor);
  must(po.status, "delay", actor);
  if (!isYmd(input.until) || input.until < istDay()) {
    throw new UserError("Choose a new expected date from today onwards.", { until: "Today or later." });
  }
  await tx.purchaseOrder.update({ where: { id: po.id }, data: { isDelayed: true, delayReason: input.reason, delayedUntil: ymdToDbDate(input.until) } });
  await recordEvent(tx, {
    entityType: "PO",
    entityId: po.id,
    orderId: po.orderId,
    action: "delayed",
    note: `${input.reason} New date ${formatDay(input.until)}.`,
    actor: actorRef(actor),
  });
  await notifyClient(
    tx,
    po.order.clientId,
    {
      type: "po.delayed",
      title: `${po.branch.name}: delivery moved to ${formatDay(input.until)}`,
      body: `${poName(po)} is delayed: ${input.reason}`,
      href: orderHref("CLIENT", po.orderId),
    },
    after,
  );
}

export async function clearDelay(tx: Tx, actor: Actor, poId: string, after: After) {
  const po = await loadPo(tx, poId, actor);
  must(po.status, "clearDelay", actor);
  if (!po.isDelayed) throw new UserError("This branch order isn't marked delayed.");
  await tx.purchaseOrder.update({ where: { id: po.id }, data: { isDelayed: false, delayReason: null, delayedUntil: null } });
  await recordEvent(tx, { entityType: "PO", entityId: po.id, orderId: po.orderId, action: "back on schedule", actor: actorRef(actor) });
  await notifyClient(
    tx,
    po.order.clientId,
    { type: "po.on_schedule", title: `${po.branch.name}: back on schedule`, body: `${poName(po)} is back on its original schedule.`, href: orderHref("CLIENT", po.orderId) },
    after,
  );
}

export async function delayOrder(tx: Tx, actor: Actor, input: { orderId: string; reason: string; until: string }, after: After) {
  const order = await orderPos(tx, input.orderId, actor);
  const open = order.purchaseOrders.filter((p) => transition(p.status, "delay", actor.role).ok);
  if (open.length === 0) throw new UserError("No open branch orders to delay.");
  for (const p of open) await delayPo(tx, actor, { poId: p.id, reason: input.reason, until: input.until }, after);
  return open.length;
}

export { label as poStatusLabel };
