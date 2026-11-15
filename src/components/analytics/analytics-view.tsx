"use client";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Stat } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { formatDay, formatDayShort } from "@/server/domain/dates";
import { formatRupees, formatRupeesCompact } from "@/server/domain/money";
import type { Analytics } from "@/server/queries/insights";

const SERIES = "#2f5bb5"; // cobalt-500, validated against the paper surface
const pct = (v: number | null) => (v === null ? "No data" : `${(v * 100).toFixed(v >= 0.995 ? 0 : 1)}%`);

export function RangeTabs({ days, base }: { days: number; base: string }) {
  return (
    <div className="flex rounded-md border border-line-strong bg-paper p-0.5" role="group" aria-label="Period">
      {[14, 30, 60].map((d) => (
        <Link
          key={d}
          href={`${base}?days=${d}`}
          aria-current={d === days ? "true" : undefined}
          className={cn("rounded px-3 py-1.5 text-[13px]", d === days ? "bg-cobalt-600 font-medium text-white" : "text-ink-2 hover:bg-flour")}
        >
          {d} days
        </Link>
      ))}
    </div>
  );
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: { day: string; valuePaise: number; orders: number } }> }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border border-line bg-paper px-3 py-2 text-[13px] shadow-pop">
      <p className="font-medium">{formatDay(p.day)}</p>
      <p className="tnum text-ink-2">{formatRupees(p.valuePaise)}</p>
      <p className="text-ink-3">
        {p.orders} order{p.orders === 1 ? "" : "s"}
      </p>
    </div>
  );
}

/** Horizontal bar inside a table cell: the table is the accessible view, the bar is the glance. */
function InlineBar({ value, max }: { value: number; max: number }) {
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <span className="block h-2 w-full rounded-full bg-flour" aria-hidden>
      <span className="block h-2 rounded-full" style={{ width: `${w}%`, background: SERIES }} />
    </span>
  );
}

export function AnalyticsView({ data, scope }: { data: Analytics; scope: "bakery" | "client" }) {
  const k = data.kpis;
  const groupLabel = scope === "bakery" ? "Client" : "Branch";
  const maxGroup = Math.max(0, ...data.byGroup.map((g) => g.valuePaise));
  const maxProduct = Math.max(0, ...data.byProduct.map((p) => p.taxablePaise));
  const trend = data.trend.map((t) => ({ ...t, rupees: t.valuePaise / 100 }));
  const tickEvery = Math.ceil(trend.length / 8);

  return (
    <div className="grid gap-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={scope === "bakery" ? "Order value" : "Spend on orders"} value={formatRupeesCompact(k.orderValuePaise)} note={`${k.orders} orders, average ${formatRupeesCompact(k.avgOrderPaise)}`} />
        <Stat label={scope === "bakery" ? "Collected" : "Paid"} value={formatRupeesCompact(k.collectedPaise)} note={`of ${formatRupeesCompact(k.invoicedPaise)} invoiced`} />
        <Stat label="Outstanding now" value={formatRupeesCompact(k.outstandingPaise)} note={`${k.outstandingCount} invoice${k.outstandingCount === 1 ? "" : "s"} open`} tone={k.outstandingCount ? "attention" : "default"} />
        <Stat
          label={scope === "bakery" ? "Fill rate" : "Quantity confirmed"}
          value={pct(k.fulfilment)}
          note={`${pct(k.onTime)} delivered on the promised day (${k.deliveredCount} deliveries)`}
          tone={k.fulfilment !== null && k.fulfilment >= 0.97 ? "good" : "default"}
        />
      </div>

      <section className="rounded-lg border border-line bg-paper p-5" aria-labelledby="trend-title">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="trend-title" className="text-[15px] font-semibold">
            Order value by day placed
          </h2>
          <p className="text-[12.5px] text-ink-3">
            {formatDay(data.range.from)} to {formatDay(data.range.to)}, including GST
          </p>
        </div>
        <div className="h-[260px]" role="img" aria-label={`Daily order value from ${data.range.from} to ${data.range.to}; see the tables below for exact figures.`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ top: 4, right: 4, left: 4, bottom: 0 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke="#e6e9f0" />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={{ stroke: "#c4ccda" }}
                tick={{ fill: "#5a6478", fontSize: 12 }}
                interval={tickEvery - 1}
                tickFormatter={(d: string) => formatDayShort(d).replace(/^\w+, /, "")}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={64}
                tick={{ fill: "#5a6478", fontSize: 12 }}
                tickFormatter={(v: number) => formatRupeesCompact(Math.round(v * 100))}
              />
              <Tooltip content={<TrendTooltip />} cursor={{ fill: "rgba(31,71,153,0.07)" }} />
              <Bar dataKey="rupees" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="overflow-hidden rounded-lg border border-line bg-paper" aria-labelledby="groups-title">
          <h2 id="groups-title" className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">
            By {groupLabel.toLowerCase()}
          </h2>
          <table className="table">
            <thead>
              <tr>
                <th className="!pl-5">{groupLabel}</th>
                <th className="w-[30%]" aria-label="Share" />
                <th className="num">Value</th>
                <th className="num">Orders</th>
                <th className="num !pr-5">Fill rate</th>
              </tr>
            </thead>
            <tbody>
              {data.byGroup.length === 0 ? (
                <tr>
                  <td colSpan={5} className="!pl-5 text-ink-3">
                    No orders in this period.
                  </td>
                </tr>
              ) : (
                data.byGroup.map((g) => (
                  <tr key={g.id}>
                    <td className="!pl-5 font-medium">{g.name}</td>
                    <td>
                      <InlineBar value={g.valuePaise} max={maxGroup} />
                    </td>
                    <td className="num">{formatRupees(g.valuePaise)}</td>
                    <td className="num">{g.orders}</td>
                    <td className="num !pr-5">{pct(g.fulfilment)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>

        <section className="overflow-hidden rounded-lg border border-line bg-paper" aria-labelledby="products-title">
          <h2 id="products-title" className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">
            By product
          </h2>
          <div className="max-h-[520px] overflow-y-auto">
            <table className="table">
              <thead className="sticky top-0 bg-paper">
                <tr>
                  <th className="!pl-5">Product</th>
                  <th className="w-[26%]" aria-label="Share" />
                  <th className="num">Pieces</th>
                  <th className="num !pr-5">Value before GST</th>
                </tr>
              </thead>
              <tbody>
                {data.byProduct.map((p) => (
                  <tr key={p.id}>
                    <td className="!pl-5">
                      <span className="font-medium">{p.name}</span>
                      <span className="block text-[12px] text-ink-3">
                        {p.category}, {p.reach} {scope === "bakery" ? (p.reach === 1 ? "client" : "clients") : p.reach === 1 ? "branch" : "branches"}
                      </span>
                    </td>
                    <td>
                      <InlineBar value={p.taxablePaise} max={maxProduct} />
                    </td>
                    <td className="num">{p.qty.toLocaleString("en-IN")}</td>
                    <td className="num !pr-5">{formatRupees(p.taxablePaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
