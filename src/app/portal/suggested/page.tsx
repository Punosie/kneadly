/* eslint-disable @next/next/no-img-element */
import { requireClientPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { formatRate } from "@/server/domain/gst";
import { formatRupees } from "@/server/domain/money";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { RequestButton } from "./request-button";

export const metadata = { title: "Suggested products" };

export default async function Suggested() {
  const user = await requireClientPage();
  const items = await db.clientProduct.findMany({
    where: { clientId: user.client.id, kind: "SUGGESTED", product: { status: "ACTIVE" } },
    include: { product: true },
    orderBy: { sortOrder: "asc" },
  });
  return (
    <>
      <PageHeader title="Suggested for you" subtitle="Products Wise Knead Bakes thinks would suit your branches. Ask for one and the bakery adds it to your order sheet." />
      {items.length === 0 ? (
        <div className="rounded-lg border border-line bg-paper">
          <EmptyState title="No suggestions right now" body="When the bakery has something new for you, it shows up here." />
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((s) => (
            <article key={s.id} className="flex flex-col overflow-hidden rounded-lg border border-line bg-paper">
              {s.product.imagePath ? <img src={s.product.imagePath} alt="" className="aspect-[4/3] w-full object-cover" /> : <div className="aspect-[4/3] bg-flour" />}
              <div className="flex flex-1 flex-col p-5">
                <h2 className="font-display text-[22px] leading-tight">{s.product.name}</h2>
                <p className="mt-2 text-[14px] text-ink-2">{s.product.description}</p>
                <p className="mt-3 text-[13px] text-ink-3">
                  <span className="font-medium text-ink-2">Ingredients:</span> {s.product.ingredients}
                </p>
                {s.product.allergens ? <p className="mt-1 text-[13px] text-clay">Contains {s.product.allergens}</p> : null}
                <div className="mt-auto flex items-end justify-between gap-3 pt-5">
                  <p className="tnum">
                    <span className="text-[19px] font-semibold">{formatRupees(s.pricePaise ?? s.product.basePricePaise)}</span>
                    <span className="ml-1 text-[12.5px] text-ink-3">per piece + {formatRate(s.product.gstRateBps)} GST</span>
                  </p>
                  <RequestButton productId={s.productId} requested={Boolean(s.requestedAt)} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
