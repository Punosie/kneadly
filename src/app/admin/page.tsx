import Link from "next/link";
import { requireAdminPage } from "@/server/auth/session";
import { adminActionQueue, kitchenBoard } from "@/server/queries/insights";
import { listOrders } from "@/server/queries/orders";
import { addDays, formatDay, istDay } from "@/server/domain/dates";
import { formatRupeesCompact } from "@/server/domain/money";
import { PageHeader, Panel, Stat } from "@/components/ui/misc";
import { LinkButton } from "@/components/ui/button";
import { NoOrders, OrdersTable } from "@/components/orders/orders-table";
import { InviteClientButton } from "./clients/invite-client";

export const metadata = { title: "Today" };

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function AdminToday() {
  const user = await requireAdminPage();
  const today = istDay();
  const tomorrow = addDays(today, 1);
  const [q, attention, board] = await Promise.all([
    adminActionQueue(),
    listOrders({ role: "ADMIN" }, { status: "attention" }, 60),
    kitchenBoard(tomorrow),
  ]);
  const first = user.name.split(" ")[0];
  const queue = [
    { n: q.pendingPos, label: "Branch orders to accept", href: "/admin/orders?status=attention" },
    { n: q.paymentReported, label: "Payments to confirm", href: "/admin/invoices?status=PAYMENT_REPORTED" },
    { n: q.readyToDispatch, label: "Ready to dispatch", href: "/admin/orders?status=PAID" },
    { n: q.inTransit, label: "On the road", href: "/admin/orders?status=DISPATCHED" },
    { n: q.pendingApprovals, label: "Registrations to approve", href: "/admin/clients?tab=pending" },
    { n: q.resetRequests + q.productRequests, label: "Requests to review", href: "/admin/requests" },
  ];
  const waiting = queue.filter((x) => x.n > 0);
  return (
    <>
      <PageHeader
        title={`${greeting()}, ${first}`}
        subtitle={
          waiting.length
            ? `${waiting.reduce((s, x) => s + x.n, 0)} things are waiting on the bakery.`
            : "Nothing is waiting on you. New orders appear here as they arrive."
        }
        actions={
          <>
            <InviteClientButton />
            <LinkButton href={`/admin/kitchen?day=${tomorrow}`} variant="primary">
              Tomorrow&apos;s kitchen
            </LinkButton>
          </>
        }
      />

      <section aria-label="Waiting on you" className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {queue.map((x) => (
          <Link
            key={x.label}
            href={x.href}
            className={
              x.n > 0
                ? "group flex items-center justify-between rounded-lg border border-butter bg-butter-100/60 px-5 py-4 transition-colors hover:border-cobalt-500"
                : "flex items-center justify-between rounded-lg border border-line bg-paper px-5 py-4 text-ink-3 transition-colors hover:border-line-strong"
            }
          >
            <span className="text-[14.5px] font-medium">{x.label}</span>
            <span className="font-display text-[30px] leading-none tnum">{x.n}</span>
          </Link>
        ))}
      </section>

      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Outstanding invoices" value={formatRupeesCompact(q.outstandingPaise)} note={`${q.unpaidInvoices + q.paymentReported} invoices open`} href="/admin/invoices?status=open" />
        <Stat label="Orders in the last 24 hours" value={q.ordersLast24h} href="/admin/orders?status=all" />
        <Stat label="Pieces to bake for tomorrow" value={board.totals.toBake.toLocaleString("en-IN")} note={`${board.totals.awaiting.toLocaleString("en-IN")} more waiting for acceptance`} href={`/admin/kitchen?day=${tomorrow}`} />
        <Stat label="Delayed branch orders" value={q.delayed} tone={q.delayed ? "attention" : "default"} href="/admin/orders?status=delayed" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[16px] font-semibold">Orders needing action</h2>
            <Link href="/admin/orders" className="text-[13.5px] text-cobalt-700 hover:underline">
              All orders
            </Link>
          </div>
          <OrdersTable rows={attention.slice(0, 12)} base="/admin/orders" showClient empty={<NoOrders body="Nothing is waiting on the bakery right now." />} />
        </div>
        <Panel title={`Kitchen for ${formatDay(tomorrow)}`} bodyClassName="p-0">
          {board.rows.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13.5px] text-ink-3">No orders for tomorrow yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {board.rows.slice(0, 9).map((r) => (
                <li key={r.productId} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <span className="min-w-0 truncate text-[13.5px]">{r.name}</span>
                  <span className="flex shrink-0 items-baseline gap-2 tnum">
                    <span className="text-[15px] font-semibold">{r.toBake || "-"}</span>
                    {r.awaiting ? <span className="text-[12px] text-ink-4">+{r.awaiting} pending</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-line px-5 py-3 text-[13px]">
            <Link href={`/admin/kitchen?day=${tomorrow}`} className="text-cobalt-700 hover:underline">
              Open the full kitchen board ({board.totals.purchaseOrders} branch orders)
            </Link>
          </div>
        </Panel>
      </div>
    </>
  );
}
