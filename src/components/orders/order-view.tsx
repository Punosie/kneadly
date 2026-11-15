"use client";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { DelayFlag, StatusChip } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { useAction } from "@/lib/use-action";
import type { ActionResult } from "@/server/action";
import { formatDay, formatDateTime } from "@/server/domain/dates";
import { formatRupees } from "@/server/domain/money";
import { label, transition, type POStatus } from "@/server/domain/status";
import * as admin from "@/app/admin/actions";
import * as portal from "@/app/portal/actions";
import { DelayDialog, ReasonDialog } from "./dialogs";
import { PoPanel } from "./po-panel";
import type { Detail, Role, TransporterOption } from "./types";

export function OrderView({
  order,
  role,
  transporters = [],
  today,
  tomorrow,
  backHref,
}: {
  order: Detail;
  role: Role;
  transporters?: TransporterOption[];
  today: string;
  tomorrow: string;
  backHref: string;
}) {
  const [tab, setTab] = useState<string>(order.purchaseOrders[0]?.id ?? "gross");
  const [dialog, setDialog] = useState<null | "cancel" | "rejectAll" | "delay">(null);
  const isAdmin = role === "ADMIN";
  const statuses = order.purchaseOrders.map((p) => p.status as POStatus);
  const pendingCount = statuses.filter((s) => s === "PENDING").length;
  const canCancel = statuses.some((s) => transition(s, "cancel", role).ok);
  const canDelay = isAdmin && statuses.some((s) => transition(s, "delay", "ADMIN").ok);
  const acceptAll = useActionLite(admin.acceptAll);

  return (
    <>
      <PageHeader
        back={{ href: backHref, label: "Orders" }}
        title={<span className="tnum">{order.number}</span>}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {isAdmin ? <span className="font-medium text-ink-2">{order.client.displayName}</span> : null}
            <span>Delivery {formatDay(order.deliveryYmd)}</span>
            <span>
              Placed {formatDateTime(order.placedAt)} by {order.placedBy.name}
            </span>
          </span>
        }
        actions={
          <>
            <a
              href={`/api/docs/gross/${order.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-line-strong bg-paper px-4 text-sm font-medium hover:border-cobalt-500 hover:text-cobalt-700"
            >
              <Download className="size-4" /> Gross PO
            </a>
            {canDelay ? (
              <Button variant="secondary" onClick={() => setDialog("delay")}>
                Delay order
              </Button>
            ) : null}
            {isAdmin && pendingCount > 0 ? (
              <>
                <Button variant="secondary" onClick={() => setDialog("rejectAll")}>
                  Reject all pending
                </Button>
                <Button pending={acceptAll.pending} onClick={() => acceptAll.run({ orderId: order.id }, `Accepted ${pendingCount} branch order${pendingCount > 1 ? "s" : ""}`)}>
                  Accept all {pendingCount} pending
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {/* Summary strip */}
      <div className="mb-6 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
        <Summary label="Status">
          <span className="flex flex-wrap items-center gap-2">
            <StatusChip status={order.rollup.status} label={order.statusLabel} />
            {order.rollup.delayed ? <DelayFlag /> : null}
          </span>
        </Summary>
        <Summary label="Order value">{formatRupees(order.totals.currentPaise)}</Summary>
        <Summary label="As ordered">{formatRupees(order.totals.orderedPaise)}</Summary>
        <Summary label="Invoiced">{formatRupees(order.totals.invoicedPaise)}</Summary>
        <Summary label="Paid">
          <span className={cn(order.totals.invoicedPaise > 0 && order.totals.paidPaise === order.totals.invoicedPaise && "text-teal")}>
            {formatRupees(order.totals.paidPaise)}
          </span>
        </Summary>
      </div>

      <div className="grid gap-6 2xl:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg border border-line bg-paper p-1" role="tablist" aria-label="Branch purchase orders">
            {order.purchaseOrders.map((po) => (
              <button
                key={po.id}
                role="tab"
                aria-selected={tab === po.id}
                onClick={() => setTab(po.id)}
                className={cn(
                  "flex min-w-[150px] flex-col items-start rounded-md px-3.5 py-2 text-left transition-colors",
                  tab === po.id ? "bg-cobalt-600 text-white" : "hover:bg-flour",
                )}
              >
                <span className="text-[14px] font-semibold">{po.branch.name}</span>
                <span className={cn("text-[12px]", tab === po.id ? "text-white/80" : "text-ink-3")}>
                  {label(po.status as POStatus)}
                  {po.isDelayed ? ", delayed" : ""}, {formatRupees(po.totalPaise)}
                </span>
              </button>
            ))}
            <button
              role="tab"
              aria-selected={tab === "gross"}
              onClick={() => setTab("gross")}
              className={cn(
                "flex min-w-[130px] flex-col items-start rounded-md px-3.5 py-2 text-left transition-colors",
                tab === "gross" ? "bg-cobalt-600 text-white" : "hover:bg-flour",
              )}
            >
              <span className="text-[14px] font-semibold">Gross order</span>
              <span className={cn("text-[12px]", tab === "gross" ? "text-white/80" : "text-ink-3")}>All branches together</span>
            </button>
          </div>

          {tab === "gross" ? (
            <GrossTable order={order} />
          ) : (
            order.purchaseOrders
              .filter((p) => p.id === tab)
              .map((po) => (
                <PoPanel
                  key={po.id}
                  po={po}
                  role={role}
                  gateOpen={order.gate.open}
                  gateUnpaid={order.gate.unpaid}
                  transporters={transporters}
                  today={today}
                  tomorrow={tomorrow}
                />
              ))
          )}

          {canCancel ? (
            <div className="mt-6 text-right">
              <button onClick={() => setDialog("cancel")} className="text-[13.5px] text-brick hover:underline">
                {isAdmin ? "Cancel every open branch order" : "Cancel the branch orders still waiting for confirmation"}
              </button>
            </div>
          ) : null}
        </div>

        <aside className="min-w-0">
          {order.notes ? (
            <div className="mb-4 rounded-lg border border-line bg-paper p-4 text-[13.5px]">
              <p className="mb-1 text-[12.5px] text-ink-3">Order note</p>
              {order.notes}
            </div>
          ) : null}
          <div className="rounded-lg border border-line bg-paper">
            <p className="border-b border-line px-4 py-3 text-[14px] font-semibold">History</p>
            <ol className="max-h-[640px] overflow-y-auto px-4 py-3">
              {order.events.map((e) => (
                <li key={e.id} className="relative border-l border-line pb-4 pl-4 last:pb-0">
                  <span
                    className={cn(
                      "absolute top-1.5 -left-[5px] size-[9px] rounded-full border-2 border-paper",
                      e.toStatus === "REJECTED" || e.toStatus === "CANCELLED" || e.toStatus === "VOID" ? "bg-brick" : e.actorRole === "CLIENT" ? "bg-butter" : "bg-cobalt-600",
                    )}
                    aria-hidden
                  />
                  <p className="text-[13.5px]">
                    <span className="font-medium capitalize">{e.action}</span>
                    {e.entityType === "PO" ? (
                      <span className="text-ink-3">, {order.purchaseOrders.find((p) => p.id === e.entityId)?.branch.name}</span>
                    ) : null}
                  </p>
                  {e.note ? <p className="mt-0.5 text-[12.5px] text-ink-2">{e.note}</p> : null}
                  <p className="mt-0.5 text-[12px] text-ink-4">
                    {formatDateTime(e.createdAt)}
                    {e.actorName ? `, ${e.actorName}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      <ReasonDialog
        open={dialog === "cancel"}
        onOpenChange={(o) => setDialog(o ? "cancel" : null)}
        title="Cancel this order?"
        description={isAdmin ? "Every branch order that hasn't been delivered is cancelled and any invoices are voided." : "Branch orders still waiting for the bakery are cancelled. Confirmed ones stay as they are."}
        label="Reason"
        confirmLabel="Cancel order"
        danger
        build={(reason) => ({ orderId: order.id, reason })}
        fn={isAdmin ? admin.cancelOrder : portal.cancelOrder}
        success="Order cancelled"
      />
      {isAdmin ? (
        <>
          <ReasonDialog
            open={dialog === "rejectAll"}
            onOpenChange={(o) => setDialog(o ? "rejectAll" : null)}
            title="Reject every pending branch order?"
            label="Reason"
            confirmLabel="Reject all pending"
            danger
            build={(reason) => ({ orderId: order.id, reason })}
            fn={admin.rejectAll}
            success="Rejected"
          />
          <DelayDialog
            open={dialog === "delay"}
            onOpenChange={(o) => setDialog(o ? "delay" : null)}
            title="Delay every open branch order"
            minDate={today}
            defaultDate={tomorrow}
            build={(reason, until) => ({ orderId: order.id, reason, until })}
            fn={admin.delayOrder}
          />
        </>
      ) : null}
    </>
  );
}

function Summary({ label: l, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-paper px-5 py-3.5">
      <p className="text-[12.5px] text-ink-3">{l}</p>
      <div className="mt-1 text-[17px] font-semibold tnum">{children}</div>
    </div>
  );
}

function GrossTable({ order }: { order: Detail }) {
  const pos = order.purchaseOrders;
  const products = new Map<string, { name: string; code: string; byPo: Record<string, number>; total: number }>();
  for (const po of pos) {
    const closed = po.status === "REJECTED" || po.status === "CANCELLED";
    for (const l of po.lines) {
      const row = products.get(l.productId) ?? { name: l.clientItemName ?? l.productName, code: l.productCode, byPo: {}, total: 0 };
      const q = closed ? 0 : po.status === "PENDING" ? l.orderedQty : l.effectiveQty;
      row.byPo[po.id] = q;
      row.total += q;
      products.set(l.productId, row);
    }
  }
  const rows = [...products.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-paper">
      <table className="table">
        <thead>
          <tr>
            <th className="!pl-5">Product</th>
            {pos.map((po) => (
              <th key={po.id} className="num">
                {po.branch.code}
              </th>
            ))}
            <th className="num !pr-5">All branches</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.code}>
              <td className="!pl-5">
                <span className="font-medium">{r.name}</span>
                <span className="ml-2 text-[12px] text-ink-4">{r.code}</span>
              </td>
              {pos.map((po) => (
                <td key={po.id} className="num">
                  {r.byPo[po.id] ? r.byPo[po.id] : <span className="text-ink-4">-</span>}
                </td>
              ))}
              <td className="num !pr-5 font-semibold">{r.total}</td>
            </tr>
          ))}
          <tr>
            <td className="!pl-5 font-semibold">Value</td>
            {pos.map((po) => (
              <td key={po.id} className="num text-ink-2">
                {po.status === "REJECTED" || po.status === "CANCELLED" ? <StatusChip status={po.status} label={label(po.status as POStatus)} /> : formatRupees(po.totalPaise)}
              </td>
            ))}
            <td className="num !pr-5 font-semibold">{formatRupees(order.totals.currentPaise)}</td>
          </tr>
        </tbody>
      </table>
      <p className="border-t border-line px-5 py-3 text-[12.5px] text-ink-3">
        Pending branches show ordered quantities; confirmed branches show confirmed quantities. Rejected and cancelled branches count as zero.
      </p>
    </div>
  );
}

/** Small wrapper so header buttons can run an action with a success toast. */
function useActionLite<I, O>(fn: (i: I) => Promise<ActionResult<O>>) {
  const a = useAction(fn);
  return { pending: a.pending, run: (input: I, success: string) => a.run(input, { success }) };
}
