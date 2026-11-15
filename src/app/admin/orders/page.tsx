import { Search } from "lucide-react";
import { listOrders } from "@/server/queries/orders";
import { db } from "@/server/db";
import { PageHeader, TabLinks } from "@/components/ui/misc";
import { Input, Select } from "@/components/ui/field";
import { NoOrders, OrdersTable } from "@/components/orders/orders-table";

export const metadata = { title: "Orders" };

const TABS = [
  { key: "attention", label: "Needs action" },
  { key: "open", label: "Open" },
  { key: "delayed", label: "Delayed" },
  { key: "COMPLETED", label: "Completed" },
  { key: "all", label: "All" },
];

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; client?: string }> }) {
  const sp = await searchParams;
  const STAGE_FILTERS = ["PENDING", "PREPARING", "PREPARED", "PAID", "DISPATCHED", "DELIVERED", "REJECTED", "CANCELLED"];
  const status = TABS.some((t) => t.key === sp.status) || STAGE_FILTERS.includes(sp.status ?? "") ? sp.status! : "attention";
  const [rows, all, clients] = await Promise.all([
    listOrders({ role: "ADMIN" }, { status, q: sp.q, clientId: sp.client }),
    listOrders({ role: "ADMIN" }, { status: "all" }),
    db.client.findMany({ where: { status: { in: ["ACTIVE", "SUSPENDED"] } }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } }),
  ]);
  const counts: Record<string, number> = {
    attention: all.filter((r) => r.needsAction).length,
    open: all.filter((r) => !["COMPLETED", "REJECTED", "CANCELLED"].includes(r.rollup.status)).length,
    delayed: all.filter((r) => r.rollup.delayed).length,
  };
  const qs = (s: string) => `/admin/orders?${new URLSearchParams({ status: s, ...(sp.q ? { q: sp.q } : {}), ...(sp.client ? { client: sp.client } : {}) })}`;
  return (
    <>
      <PageHeader
        title="Orders"
        subtitle={
          STAGE_FILTERS.includes(status)
            ? `Showing orders with a branch at "${status.charAt(0) + status.slice(1).toLowerCase()}".`
            : "Each order holds one purchase order per branch. Open one to accept, invoice and dispatch it."
        }
      />
      <TabLinks current={status} tabs={TABS.map((t) => ({ ...t, href: qs(t.key), count: counts[t.key] }))} />
      <form className="mb-4 flex flex-wrap gap-2" action="/admin/orders">
        <input type="hidden" name="status" value={status} />
        <div className="relative w-full max-w-[340px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-4" />
          <Input name="q" defaultValue={sp.q} placeholder="Order, PO number or client" className="pl-9" aria-label="Search orders" />
        </div>
        <Select name="client" defaultValue={sp.client ?? ""} className="w-[220px]" aria-label="Client">
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.displayName}
            </option>
          ))}
        </Select>
        <button className="h-10 rounded-md border border-line-strong bg-paper px-4 text-sm font-medium hover:border-cobalt-500">Apply</button>
      </form>
      <OrdersTable
        rows={rows}
        base="/admin/orders"
        showClient
        empty={<NoOrders body={status === "attention" ? "Nothing is waiting on the bakery right now." : "Try another filter."} />}
      />
    </>
  );
}
