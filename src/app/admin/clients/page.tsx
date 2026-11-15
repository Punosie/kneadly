import Link from "next/link";
import { db } from "@/server/db";
import { formatDateTime } from "@/server/domain/dates";
import { Avatar, EmptyState, PageHeader, TabLinks } from "@/components/ui/misc";
import { ClientChip } from "@/components/ui/status";
import { InviteClientButton } from "./invite-client";

export const metadata = { title: "Clients" };

const TABS = [
  { key: "active", label: "Active", statuses: ["ACTIVE"] },
  { key: "pending", label: "Awaiting approval", statuses: ["PENDING_APPROVAL"] },
  { key: "invited", label: "Invited", statuses: ["INVITED"] },
  { key: "other", label: "Declined or suspended", statuses: ["DECLINED", "SUSPENDED"] },
] as const;

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const [clients, counts] = await Promise.all([
    db.client.findMany({
      where: { status: { in: [...tab.statuses] } },
      orderBy: [{ displayName: "asc" }],
      include: {
        _count: { select: { branches: { where: { isActive: true } }, orders: true, products: { where: { kind: "OFFERED" } } } },
        invites: { where: { usedAt: null, revokedAt: null }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    db.client.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = (statuses: readonly string[]) => counts.filter((c) => statuses.includes(c.status)).reduce((s, c) => s + c._count, 0);
  return (
    <>
      <PageHeader title="Clients" subtitle="Companies that order from the bakery, their branches and the products each one can order." actions={<InviteClientButton />} />
      <TabLinks current={tab.key} tabs={TABS.map((t) => ({ key: t.key, label: t.label, href: `/admin/clients?tab=${t.key}`, count: count(t.statuses) }))} />
      {clients.length === 0 ? (
        <div className="rounded-lg border border-line bg-paper">
          <EmptyState
            title={tab.key === "pending" ? "No registrations to review" : "No clients here"}
            body={tab.key === "active" ? "Invite your first client to start taking orders." : "Clients move here as their status changes."}
            action={tab.key === "active" ? <InviteClientButton /> : undefined}
          />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-paper">
          <table className="table">
            <thead>
              <tr>
                <th className="!pl-5">Client</th>
                <th>Code</th>
                <th>Primary contact</th>
                <th className="num">Branches</th>
                <th className="num">Products</th>
                <th className="num">Orders</th>
                <th className="!pr-5">Status</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id} className="row-link">
                  <td className="!pl-5">
                    <Link href={`/admin/clients/${c.id}`} className="flex items-center gap-3 hover:text-cobalt-700">
                      <Avatar name={c.displayName} src={c.logoPath} size={34} />
                      <span>
                        <span className="block font-semibold">{c.displayName}</span>
                        <span className="block text-[12.5px] text-ink-3">{c.legalName}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="font-medium tnum">{c.code ?? <span className="text-ink-4">On approval</span>}</td>
                  <td>
                    {c.primaryContactName}
                    <span className="block text-[12.5px] text-ink-3">{c.primaryEmail}</span>
                  </td>
                  <td className="num">{c._count.branches}</td>
                  <td className="num">{c._count.products}</td>
                  <td className="num">{c._count.orders}</td>
                  <td className="!pr-5">
                    <ClientChip status={c.status} />
                    {c.status === "INVITED" && c.invites[0] ? (
                      <span className="mt-1 block text-[12px] text-ink-3">
                        {c.invites[0].expiresAt < new Date() ? "Link expired" : `Link valid until ${formatDateTime(c.invites[0].expiresAt)}`}
                      </span>
                    ) : null}
                    {c.status === "PENDING_APPROVAL" && c.submittedAt ? (
                      <span className="mt-1 block text-[12px] text-ink-3">Submitted {formatDateTime(c.submittedAt)}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
