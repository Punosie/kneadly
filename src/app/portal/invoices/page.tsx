import { requireClientPage } from "@/server/auth/session";
import { listInvoices } from "@/server/queries/orders";
import { formatRupees } from "@/server/domain/money";
import { PageHeader, TabLinks } from "@/components/ui/misc";
import { InvoicesTable } from "@/components/orders/invoices-table";

export const metadata = { title: "Invoices" };

const TABS = [
  { key: "open", label: "To pay" },
  { key: "PAID", label: "Paid" },
  { key: "all", label: "All" },
];

export default async function ClientInvoices({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireClientPage();
  const sp = await searchParams;
  const status = TABS.some((t) => t.key === sp.status) ? sp.status! : "open";
  const all = await listInvoices({ role: "CLIENT", clientId: user.client.id });
  const open = all.filter((i) => i.status === "UNPAID" || i.status === "PAYMENT_REPORTED");
  const rows = status === "all" ? all : status === "open" ? open : all.filter((i) => i.status === status);
  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle={
          open.length
            ? `${formatRupees(open.reduce((s, i) => s + i.totalPaise, 0))} across ${open.length} invoice${open.length > 1 ? "s" : ""}. Pay by bank transfer, then tell the bakery with "I've paid".`
            : "You're all paid up."
        }
      />
      <TabLinks current={status} tabs={TABS.map((t) => ({ ...t, href: `/portal/invoices?status=${t.key}`, count: t.key === "open" ? open.length : undefined }))} />
      <InvoicesTable rows={rows} role="CLIENT" />
    </>
  );
}
