"use client";
import { useRouter } from "next/navigation";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { DelayFlag, StatusChip } from "@/components/ui/status";
import { formatDayShort, formatDateTime } from "@/server/domain/dates";
import { formatRupees } from "@/server/domain/money";
import type { OrderListRow } from "@/server/queries/orders";

export function OrdersTable({ rows, base, showClient, empty }: { rows: OrderListRow[]; base: string; showClient: boolean; empty: React.ReactNode }) {
  const router = useRouter();
  if (rows.length === 0) return <>{empty}</>;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-paper">
      <table className="table">
        <thead>
          <tr>
            <th className="!pl-5">Order</th>
            {showClient ? <th>Client</th> : null}
            <th>Branches</th>
            <th>Delivery</th>
            <th>Status</th>
            <th className="num !pr-5">Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className="row-link cursor-pointer"
              onClick={() => router.push(`${base}/${r.id}`)}
              onKeyDown={(e) => e.key === "Enter" && router.push(`${base}/${r.id}`)}
              tabIndex={0}
              aria-label={`Open ${r.number}`}
            >
              <td className="!pl-5">
                <span className="font-semibold whitespace-nowrap tnum">{r.number}</span>
                <span className="block text-[12.5px] whitespace-nowrap text-ink-3">Placed {formatDateTime(r.placedAt)}</span>
              </td>
              {showClient ? (
                <td>
                  <span className="flex items-center gap-2.5">
                    <Avatar name={r.client.displayName} src={r.client.logoPath} size={28} />
                    <span className="font-medium">{r.client.displayName}</span>
                  </span>
                </td>
              ) : null}
              <td>
                <span className="flex flex-wrap gap-1">
                  {r.branches.map((b, i) => (
                    <span key={`${b}-${i}`} className="rounded bg-flour px-1.5 py-0.5 text-[12px] font-semibold text-ink-2">
                      {b}
                    </span>
                  ))}
                </span>
              </td>
              <td className="whitespace-nowrap">{formatDayShort(r.deliveryDate)}</td>
              <td>
                <span className="flex flex-wrap items-center gap-1.5">
                  <StatusChip status={r.rollup.status} label={r.statusLabel} />
                  {r.rollup.delayed ? <DelayFlag /> : null}
                  {r.paymentReported && showClient ? (
                    <span className="rounded-full bg-butter-100 px-2 py-0.5 text-[12px] font-medium text-butter-800">Payment to confirm</span>
                  ) : null}
                </span>
              </td>
              <td className="num !pr-5 font-medium">{formatRupees(r.totalPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function NoOrders({ body, action }: { body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-paper">
      <EmptyState title="No orders here" body={body} action={action} />
    </div>
  );
}
