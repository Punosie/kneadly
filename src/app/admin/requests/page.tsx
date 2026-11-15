import Link from "next/link";
import { db } from "@/server/db";
import { formatDateTime } from "@/server/domain/dates";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { ResetActions } from "./reset-actions";

export const metadata = { title: "Requests" };

export default async function Requests() {
  const [resets, history, productRequests] = await Promise.all([
    db.passwordResetRequest.findMany({ where: { status: "REQUESTED" }, include: { user: { include: { client: true } } }, orderBy: { createdAt: "asc" } }),
    db.passwordResetRequest.findMany({
      where: { status: { not: "REQUESTED" } },
      include: { user: true, decidedBy: { select: { name: true } } },
      orderBy: { decidedAt: "desc" },
      take: 10,
    }),
    db.clientProduct.findMany({
      where: { kind: "SUGGESTED", requestedAt: { not: null } },
      include: { product: true, client: true },
      orderBy: { requestedAt: "asc" },
    }),
  ]);
  return (
    <>
      <PageHeader title="Requests" subtitle="Password resets wait for your approval. Product requests come from clients asking to order a product you suggested." />
      <div className="grid gap-6">
        <Panel title="Password resets" bodyClassName="p-0">
          {resets.length === 0 ? (
            <EmptyState title="No reset requests" body="When someone asks for a password reset it appears here." className="py-10" />
          ) : (
            <ul className="divide-y divide-line">
              {resets.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                  <div>
                    <p className="font-semibold">
                      {r.user.name} <span className="font-normal text-ink-3">{r.user.email}</span>
                    </p>
                    <p className="text-[13px] text-ink-3">
                      {r.user.client ? r.user.client.displayName : "Bakery staff"}. Requested {formatDateTime(r.createdAt)}.
                    </p>
                    {r.note ? <p className="mt-1.5 text-[13.5px] text-ink-2">&ldquo;{r.note}&rdquo;</p> : null}
                  </div>
                  <ResetActions requestId={r.id} name={r.user.name} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Product requests" bodyClassName="p-0">
          {productRequests.length === 0 ? (
            <EmptyState title="No product requests" body="Clients can ask to add a suggested product from their Suggested page." className="py-10" />
          ) : (
            <ul className="divide-y divide-line">
              {productRequests.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <p>
                    <span className="font-semibold">{p.client.displayName}</span> wants to order <span className="font-semibold">{p.product.name}</span>
                    <span className="block text-[13px] text-ink-3">Asked {formatDateTime(p.requestedAt!)}</span>
                  </p>
                  <Link href={`/admin/clients/${p.clientId}?tab=products`} className="inline-flex h-8 items-center rounded-md bg-cobalt-600 px-3 text-[13px] font-medium text-white hover:bg-cobalt-700">
                    Set price and add
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {history.length ? (
          <Panel title="Recent reset decisions" bodyClassName="p-0">
            <table className="table">
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="!pl-5">{h.user.email}</td>
                    <td>{h.status === "COMPLETED" ? "Password changed" : h.status === "APPROVED" ? "Approved, link not used yet" : "Declined"}</td>
                    <td className="!pr-5 text-right text-ink-3">
                      {h.decidedBy?.name ?? ""} {h.decidedAt ? formatDateTime(h.decidedAt) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
