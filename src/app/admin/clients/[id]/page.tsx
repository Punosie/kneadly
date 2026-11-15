import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { listOrders } from "@/server/queries/orders";
import { formatDateTime } from "@/server/domain/dates";
import { Avatar, KeyValue, PageHeader, Panel, TabLinks } from "@/components/ui/misc";
import { ClientChip } from "@/components/ui/status";
import { NoOrders, OrdersTable } from "@/components/orders/orders-table";
import { oneLineAddress } from "@/server/services/address";
import { AdminBranches, AdminProfile, ApprovalBar, InviteBar, ProductList, SuspendToggle } from "./client-admin";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const c = await db.client.findUnique({ where: { id: (await params).id }, select: { displayName: true } });
  return { title: c?.displayName ?? "Client" };
}

const TABS = ["details", "branches", "products", "orders"] as const;

export default async function ClientDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as (typeof TABS)[number]) : "details";
  const client = await db.client.findUnique({
    where: { id },
    include: {
      branches: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }], include: { _count: { select: { purchaseOrders: true } } } },
      users: { select: { id: true, name: true, email: true, lastLoginAt: true, isActive: true } },
      invites: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!client) notFound();
  const [products, mappings, orders] = await Promise.all([
    db.product.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] }),
    db.clientProduct.findMany({ where: { clientId: id } }),
    tab === "orders" ? listOrders({ role: "ADMIN" }, { clientId: id, status: "all" }) : Promise.resolve([]),
  ]);
  const mapBy = new Map(mappings.map((m) => [m.productId, m]));
  const productRows = products
    .filter((p) => p.status === "ACTIVE" || mapBy.has(p.id))
    .map((p) => {
      const m = mapBy.get(p.id);
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        category: p.category,
        imagePath: p.imagePath,
        basePricePaise: p.basePricePaise,
        gstRateBps: p.gstRateBps,
        status: p.status,
        mapping: m ? { kind: m.kind, pricePaise: m.pricePaise, clientItemName: m.clientItemName, clientSku: m.clientSku, requestedAt: m.requestedAt?.toISOString() ?? null } : null,
      };
    })
    .sort((a, b) => Number(Boolean(b.mapping?.requestedAt)) - Number(Boolean(a.mapping?.requestedAt)) || (a.mapping ? 0 : 1) - (b.mapping ? 0 : 1));
  const requested = mappings.filter((m) => m.requestedAt).length;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/clients", label: "Clients" }}
        title={
          <span className="flex items-center gap-4">
            <Avatar name={client.displayName} src={client.logoPath} size={52} className="border border-line" />
            {client.displayName}
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-3">
            <ClientChip status={client.status} />
            <span>{client.legalName}</span>
            {client.code ? <span className="font-semibold text-ink-2 tnum">{client.code}</span> : null}
          </span>
        }
        actions={client.status === "ACTIVE" || client.status === "SUSPENDED" ? <SuspendToggle clientId={client.id} suspended={client.status === "SUSPENDED"} /> : null}
      />

      {client.status === "PENDING_APPROVAL" ? <ApprovalBar clientId={client.id} name={client.displayName} /> : null}
      {client.status === "INVITED" ? (
        <InviteBar clientId={client.id} email={client.primaryEmail} expired={!client.invites[0] || client.invites[0].expiresAt < new Date()} />
      ) : null}
      {client.status === "DECLINED" && client.declineReason ? (
        <p className="mb-6 rounded-lg border border-brick/25 bg-brick-50 px-5 py-3 text-[14px] text-brick">Declined: {client.declineReason}</p>
      ) : null}

      <TabLinks
        current={tab}
        tabs={[
          { key: "details", label: "Details", href: `?tab=details` },
          { key: "branches", label: "Branches", href: `?tab=branches`, count: client.branches.length },
          { key: "products", label: "Product list", href: `?tab=products`, count: requested || undefined },
          { key: "orders", label: "Orders", href: `?tab=orders` },
        ]}
      />

      {tab === "details" ? (
        <div className="grid gap-6">
          {client.status === "INVITED" ? (
            <Panel title="Invitation">
              <KeyValue
                items={[
                  ["Primary contact", `${client.primaryContactName}, ${client.primaryContactPhone}`],
                  ["Primary email", client.primaryEmail],
                  ["Primary branch", client.branches[0]?.name],
                ]}
              />
              <p className="mt-4 text-[13.5px] text-ink-3">Company, tax and bank details appear here once the client registers.</p>
            </Panel>
          ) : (
            <AdminProfile
              name={client.displayName}
              logoPath={client.logoPath}
              values={{
                clientId: client.id,
                legalName: client.legalName,
                displayName: client.displayName,
                primaryContactName: client.primaryContactName,
                primaryContactPhone: client.primaryContactPhone,
                addressLine1: client.addressLine1,
                addressLine2: client.addressLine2,
                city: client.city,
                district: client.district,
                stateCode: client.stateCode,
                pincode: client.pincode,
                gstin: client.gstin,
                pan: client.pan,
                bankAccountNo: client.bankAccountNo,
                bankAccountName: client.bankAccountName,
                bankName: client.bankName,
                bankBranchName: client.bankBranchName,
                bankIfsc: client.bankIfsc,
              }}
            />
          )}
          <Panel title="People" bodyClassName="p-0">
            {client.users.length === 0 ? (
              <p className="px-5 py-6 text-[13.5px] text-ink-3">No one has registered yet.</p>
            ) : (
              <table className="table">
                <tbody>
                  {client.users.map((u) => (
                    <tr key={u.id}>
                      <td className="!pl-5 font-medium">{u.name}</td>
                      <td>{u.email}</td>
                      <td className="!pr-5 text-right text-ink-3">{u.lastLoginAt ? `Last signed in ${formatDateTime(u.lastLoginAt)}` : "Never signed in"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
          {client.addressLine1 ? (
            <p className="text-[13px] text-ink-3">Billing address on documents: {oneLineAddress(client)}</p>
          ) : null}
        </div>
      ) : null}

      {tab === "branches" ? (
        <AdminBranches
          clientId={client.id}
          branches={client.branches.map((b) => ({ ...b, poCount: b._count.purchaseOrders }))}
        />
      ) : null}

      {tab === "products" ? <ProductList clientId={client.id} clientName={client.displayName} products={productRows} /> : null}

      {tab === "orders" ? <OrdersTable rows={orders} base="/admin/orders" showClient={false} empty={<NoOrders body="This client hasn't ordered yet." />} /> : null}
    </>
  );
}
