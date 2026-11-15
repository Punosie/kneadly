import { requireClientPage } from "@/server/auth/session";
import { listOrders } from "@/server/queries/orders";
import { PageHeader, TabLinks } from "@/components/ui/misc";
import { LinkButton } from "@/components/ui/button";
import { NoOrders, OrdersTable } from "@/components/orders/orders-table";

export const metadata = { title: "Orders" };

const TABS = [
  { key: "open", label: "In progress" },
  { key: "COMPLETED", label: "Completed" },
  { key: "all", label: "All" },
];

export default async function ClientOrders({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireClientPage();
  const sp = await searchParams;
  const status = TABS.some((t) => t.key === sp.status) ? sp.status! : "open";
  const rows = await listOrders({ role: "CLIENT", clientId: user.client.id }, { status });
  return (
    <>
      <PageHeader title="Orders" subtitle="Follow each branch's purchase order from confirmation to delivery." actions={<LinkButton href="/portal/order" variant="primary">New order</LinkButton>} />
      <TabLinks current={status} tabs={TABS.map((t) => ({ ...t, href: `/portal/orders?status=${t.key}` }))} />
      <OrdersTable
        rows={rows}
        base="/portal/orders"
        showClient={false}
        empty={<NoOrders body={status === "open" ? "Nothing in progress. Place an order and it shows up here." : "No orders yet."} action={<LinkButton href="/portal/order">Place an order</LinkButton>} />}
      />
    </>
  );
}
