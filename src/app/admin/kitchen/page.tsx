/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { kitchenBoard, kitchenDays } from "@/server/queries/insights";
import { addDays, formatDay, formatDayShort, isYmd, istDay } from "@/server/domain/dates";
import { EmptyState, PageHeader, Stat } from "@/components/ui/misc";
import { cn } from "@/lib/cn";

export const metadata = { title: "Kitchen" };

export default async function Kitchen({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const sp = await searchParams;
  const today = istDay();
  const day = sp.day && isYmd(sp.day) ? sp.day : addDays(today, 1);
  const [board, days] = await Promise.all([kitchenBoard(day), kitchenDays()]);
  // Group rows by category up front (rows are already sorted by category).
  const groups: Array<{ category: string; rows: typeof board.rows }> = [];
  for (const r of board.rows) {
    const g = groups[groups.length - 1];
    if (g && g.category === r.category) g.rows.push(r);
    else groups.push({ category: r.category, rows: [r] });
  }
  return (
    <>
      <PageHeader
        title={`Kitchen for ${formatDay(day)}`}
        subtitle="What to bake, by delivery date. Counts include delayed orders on their new date."
        actions={
          <a href={`/api/docs/kitchen/${day}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md bg-cobalt-600 px-4 text-sm font-medium text-white hover:bg-cobalt-700">
            Print kitchen sheet
          </a>
        }
      />
      <nav className="mb-6 flex gap-2 overflow-x-auto pb-1" aria-label="Delivery day">
        {days.map((d) => (
          <Link
            key={d.day}
            href={`/admin/kitchen?day=${d.day}`}
            aria-current={d.day === day ? "page" : undefined}
            className={cn(
              "flex min-w-[112px] flex-col rounded-lg border px-3.5 py-2.5 transition-colors",
              d.day === day ? "border-cobalt-600 bg-cobalt-600 text-white" : "border-line bg-paper hover:border-cobalt-500",
            )}
          >
            <span className="text-[13.5px] font-semibold">{d.day === today ? "Today" : d.day === addDays(today, 1) ? "Tomorrow" : formatDayShort(d.day)}</span>
            <span className={cn("text-[12px]", d.day === day ? "text-white/80" : "text-ink-3")}>
              {d.preparing + d.pending ? `${d.preparing} baking, ${d.pending} pending` : "Nothing yet"}
            </span>
          </Link>
        ))}
      </nav>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Pieces to bake" value={board.totals.toBake.toLocaleString("en-IN")} note="Accepted branch orders" />
        <Stat label="Waiting for acceptance" value={board.totals.awaiting.toLocaleString("en-IN")} note="Not confirmed yet" tone={board.totals.awaiting ? "attention" : "default"} />
        <Stat label="Already prepared" value={board.totals.ready.toLocaleString("en-IN")} note="Invoiced, paid or ready to go" />
        <Stat label="Branch orders" value={board.totals.purchaseOrders} note={board.totals.delayed ? `${board.totals.delayed} delayed onto this day` : undefined} />
      </div>
      {board.rows.length === 0 ? (
        <div className="rounded-lg border border-line bg-paper">
          <EmptyState title="Nothing to bake for this day" body="Orders for this delivery date will appear here once clients place them." />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-paper">
          <table className="table">
            <thead>
              <tr>
                <th className="!pl-5">Product</th>
                <th className="num">To bake</th>
                <th className="num">Pending</th>
                <th className="num">Prepared</th>
                <th className="!pr-5">Branches (to bake, pending, prepared)</th>
              </tr>
            </thead>
            <tbody>
              {groups.flatMap((g) => [
                <tr key={`c-${g.category}`}>
                  <td colSpan={5} className="!pl-5 bg-flour !py-2 text-[12.5px] font-semibold text-ink-2">
                    {g.category}
                  </td>
                </tr>,
                ...g.rows.map((r) => (
                  <tr key={r.productId}>
                    <td className="!pl-5">
                      <span className="flex items-center gap-3">
                        {r.imagePath ? <img src={r.imagePath} alt="" className="size-10 rounded-md object-cover" /> : null}
                        <span>
                          <span className="block font-medium">{r.name}</span>
                          <span className="block text-[12px] text-ink-3">{r.code}</span>
                        </span>
                      </span>
                    </td>
                    <td className="num">
                      <span className={cn("font-display text-[22px]", r.toBake ? "text-ink" : "text-ink-4")}>{r.toBake || "-"}</span>
                    </td>
                    <td className="num text-ink-3">{r.awaiting || "-"}</td>
                    <td className="num text-ink-3">{r.ready || "-"}</td>
                    <td className="!pr-5 text-[12.5px] text-ink-2">
                      {r.branches.map((b) => (
                        <span
                          key={`${b.client}-${b.code}-${b.stage}`}
                          title={`${b.client}, ${b.branch}: ${b.stage === "pending" ? "waiting for acceptance" : b.stage === "baking" ? "to bake" : "already prepared"}`}
                          className={cn(
                            "mr-1.5 mb-1 inline-block rounded px-1.5 py-0.5",
                            b.stage === "pending" ? "bg-flour text-ink-3" : b.stage === "baking" ? "bg-butter-100 text-butter-800" : "bg-teal-50 text-teal",
                          )}
                        >
                          {b.client} {b.code}: {b.qty}
                        </span>
                      ))}
                    </td>
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
