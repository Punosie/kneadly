/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { requireClientPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { listOrders } from "@/server/queries/orders";
import { addDays, formatDay, istDay } from "@/server/domain/dates";
import { formatRupees } from "@/server/domain/money";
import { poDisplayNumber } from "@/server/domain/numbering";
import { LinkButton } from "@/components/ui/button";
import { PageHeader, Stat } from "@/components/ui/misc";
import { Odometer, RevealText, RupeeOdometer } from "@/components/ui/motion";
import { NoOrders, OrdersTable } from "@/components/orders/orders-table";

export const metadata = { title: "Home" };

export default async function ClientHome() {
  const user = await requireClientPage();
  const clientId = user.client.id;
  const today = istDay();
  const [open, toPay, toConfirm, revised, suggestions, last] = await Promise.all([
    listOrders({ role: "CLIENT", clientId }, { status: "open" }),
    db.invoice.findMany({
      where: { status: { in: ["UNPAID", "PAYMENT_REPORTED"] }, po: { order: { clientId } } },
      include: { po: { select: { orderId: true, branch: { select: { name: true } } } } },
      orderBy: { issuedAt: "asc" },
    }),
    db.purchaseOrder.findMany({
      where: { status: "DELIVERED", order: { clientId } },
      include: { branch: { select: { name: true } }, order: { select: { number: true } } },
    }),
    db.purchaseOrder.findMany({
      where: { revision: { gt: 0 }, status: { in: ["PREPARING", "PREPARED"] }, order: { clientId } },
      include: { branch: { select: { name: true } } },
      take: 5,
    }),
    db.clientProduct.findMany({ where: { clientId, kind: "SUGGESTED", product: { status: "ACTIVE" } }, include: { product: true }, take: 3 }),
    db.order.findFirst({ where: { clientId }, orderBy: { placedAt: "desc" }, select: { id: true, number: true } }),
  ]);
  const unpaid = toPay.filter((i) => i.status === "UNPAID");
  const dueSoon = open.filter((o) => o.deliveryDate <= addDays(today, 1));
  const first = user.name.split(" ")[0];

  const tasks = [
    ...unpaid.map((i) => ({
      key: i.id,
      text: `Pay invoice ${i.number} for ${i.po.branch.name}`,
      meta: formatRupees(i.totalPaise),
      href: `/portal/orders/${i.po.orderId}`,
      cta: "Pay and report",
    })),
    ...toConfirm.map((p) => ({
      key: p.id,
      text: `Confirm ${p.branch.name} received ${p.order.number}`,
      meta: "Delivered",
      href: `/portal/orders/${p.orderId}`,
      cta: "Confirm receipt",
    })),
    ...revised.map((p) => ({
      key: `r${p.id}`,
      text: `${p.branch.name}: the bakery confirmed ${poDisplayNumber(p.number, p.revision)} with changes`,
      meta: p.revisionNote ?? "",
      href: `/portal/orders/${p.orderId}`,
      cta: "See changes",
    })),
  ];

  return (
    <>
      <PageHeader
        title={<RevealText text={`Hello, ${first}`} />}
        subtitle={tasks.length ? `${tasks.length} thing${tasks.length > 1 ? "s" : ""} need${tasks.length > 1 ? "" : "s"} your attention.` : "You're all caught up."}
        actions={
          <>
            {last ? (
              <LinkButton href={`/portal/order?from=${last.id}`} variant="secondary">
                Repeat {last.number}
              </LinkButton>
            ) : null}
            <LinkButton href="/portal/order" variant="primary">
              New order
            </LinkButton>
          </>
        }
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Orders in progress" value={<Odometer value={open.length} />} href="/portal/orders" />
        <Stat label="Arriving today or tomorrow" value={<Odometer value={dueSoon.length} />} />
        <Stat
          label="Invoices to pay"
          value={<RupeeOdometer paise={unpaid.reduce((s, i) => s + i.totalPaise, 0)} />}
          note={`${unpaid.length} unpaid, ${toPay.length - unpaid.length} awaiting the bakery's confirmation`}
          tone={unpaid.length ? "attention" : "default"}
          href="/portal/invoices"
        />
        <Stat label="Deliveries to confirm" value={<Odometer value={toConfirm.length} />} tone={toConfirm.length ? "attention" : "default"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          {tasks.length ? (
            <section className="mb-8">
              <h2 className="mb-3 text-[16px] font-semibold">Needs your attention</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-butter bg-paper">
                {tasks.map((t, i) => (
                  <li
                    key={t.key}
                    className="enter flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                    style={{ "--enter-delay": `${250 + i * 70}ms` } as React.CSSProperties}
                  >
                    <span className="min-w-0">
                      <span className="block text-[14px] font-medium">{t.text}</span>
                      {t.meta ? <span className="block truncate text-[12.5px] text-ink-3">{t.meta}</span> : null}
                    </span>
                    <LinkButton href={t.href} size="sm" variant="secondary">
                      {t.cta}
                    </LinkButton>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <h2 className="mb-3 text-[16px] font-semibold">Orders in progress</h2>
          <OrdersTable
            rows={open.slice(0, 10)}
            base="/portal/orders"
            showClient={false}
            empty={<NoOrders body="Nothing in progress right now." action={<LinkButton href="/portal/order">Place an order</LinkButton>} />}
          />
        </div>

        <aside className="min-w-0 space-y-6">
          <section className="rounded-lg border border-line bg-paper p-5">
            <h2 className="text-[15px] font-semibold">Next deliveries</h2>
            {open.length === 0 ? (
              <p className="mt-2 text-[13.5px] text-ink-3">No deliveries scheduled.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {open
                  .slice()
                  .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate))
                  .slice(0, 5)
                  .map((o) => (
                    <li key={o.id}>
                      <Link href={`/portal/orders/${o.id}`} className="flex items-baseline justify-between gap-3 hover:text-cobalt-700">
                        <span>
                          <span className="block text-[14px] font-medium">{formatDay(o.deliveryDate)}</span>
                          <span className="text-[12.5px] text-ink-3">
                            {o.number}, {o.branches.join(", ")}
                          </span>
                        </span>
                        <span className="text-[12.5px] whitespace-nowrap text-ink-2">{o.statusLabel}</span>
                      </Link>
                    </li>
                  ))}
              </ul>
            )}
          </section>
          {suggestions.length ? (
            <section className="rounded-lg border border-line bg-paper p-5">
              <h2 className="text-[15px] font-semibold">Suggested for you</h2>
              <ul className="mt-3 space-y-3">
                {suggestions.map((s) => (
                  <li key={s.id} className="flex items-center gap-3">
                    {s.product.imagePath ? <img src={s.product.imagePath} alt="" className="size-11 rounded-md object-cover" /> : null}
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium">{s.product.name}</span>
                      <span className="text-[12.5px] text-ink-3">{formatRupees(s.pricePaise ?? s.product.basePricePaise)} per piece</span>
                    </span>
                  </li>
                ))}
              </ul>
              <Link href="/portal/suggested" className="mt-4 inline-block text-[13.5px] text-cobalt-700 hover:underline">
                See suggestions
              </Link>
            </section>
          ) : null}
          <p className="text-[12.5px] text-ink-4">Client code {user.client.code}. Today is {formatDay(today)}.</p>
        </aside>
      </div>
    </>
  );
}

export const dynamic = "force-dynamic";
