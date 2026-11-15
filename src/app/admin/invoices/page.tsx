import { listInvoices } from "@/server/queries/orders";
import { formatRupees } from "@/server/domain/money";
import { PageHeader, TabLinks } from "@/components/ui/misc";
import { InvoicesTable } from "@/components/orders/invoices-table";

export const metadata = { title: "Invoices" };

const TABS = [
  { key: "open", label: "To collect" },
  { key: "PAYMENT_REPORTED", label: "Payment reported" },
  { key: "PAID", label: "Paid" },
  { key: "VOID", label: "Void" },
  { key: "all", label: "All" },
];

export default async function AdminInvoices({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const status = TABS.some((t) => t.key === sp.status) ? sp.status! : "open";
  const all = await listInvoices({ role: "ADMIN" });
  const rows = all.filter((i) => (status === "all" ? true : status === "open" ? i.status === "UNPAID" || i.status === "PAYMENT_REPORTED" : i.status === status));
  const outstanding = all.filter((i) => i.status === "UNPAID" || i.status === "PAYMENT_REPORTED").reduce((s, i) => s + i.totalPaise, 0);
  const counts: Record<string, number> = {
    open: all.filter((i) => i.status === "UNPAID" || i.status === "PAYMENT_REPORTED").length,
    PAYMENT_REPORTED: all.filter((i) => i.status === "PAYMENT_REPORTED").length,
  };
  return (
    <>
      <PageHeader title="Invoices" subtitle={`One tax invoice per branch order. ${formatRupees(outstanding)} is waiting to be collected.`} />
      <TabLinks current={status} tabs={TABS.map((t) => ({ ...t, href: `/admin/invoices?status=${t.key}`, count: counts[t.key] }))} />
      <InvoicesTable rows={rows} role="ADMIN" />
    </>
  );
}
