import Link from "next/link";
import { db } from "@/server/db";
import { requireClientPage } from "@/server/auth/session";
import { isInterState } from "@/server/domain/gst";
import { maxDeliveryDay, minDeliveryDay } from "@/server/domain/dates";
import { effectiveQty } from "@/server/services/orders";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { LinkButton } from "@/components/ui/button";
import { OrderGrid } from "@/components/order-grid/order-grid";

export const metadata = { title: "New order" };

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requireClientPage();
  const sp = await searchParams;
  const clientId = user.client.id;
  const [offers, branches, last] = await Promise.all([
    db.clientProduct.findMany({
      where: { clientId, kind: "OFFERED", product: { status: "ACTIVE" } },
      include: { product: true },
      orderBy: [{ sortOrder: "asc" }],
    }),
    db.branch.findMany({ where: { clientId, isActive: true }, orderBy: [{ isPrimary: "desc" }, { name: "asc" }] }),
    db.order.findFirst({ where: { clientId }, orderBy: { placedAt: "desc" }, select: { id: true, number: true } }),
  ]);

  // Repeat an earlier order: prefill with its (confirmed) quantities for branches and products still available.
  const initialQty: Record<string, number> = {};
  let repeatedFrom: string | null = null;
  if (sp.from) {
    const src = await db.order.findFirst({
      where: { id: sp.from, clientId },
      include: { purchaseOrders: { include: { lines: true } } },
    });
    if (src) {
      repeatedFrom = src.number;
      const okProducts = new Set(offers.map((o) => o.productId));
      const okBranches = new Set(branches.map((b) => b.id));
      for (const po of src.purchaseOrders) {
        if (!okBranches.has(po.branchId)) continue;
        for (const l of po.lines) {
          const q = po.status === "PENDING" || po.status === "REJECTED" || po.status === "CANCELLED" ? l.orderedQty : effectiveQty(l);
          if (okProducts.has(l.productId) && q > 0) initialQty[`${l.productId}|${po.branchId}`] = q;
        }
      }
    }
  }

  const ready = branches.filter((b) => b.addressLine1);
  if (offers.length === 0 || ready.length === 0) {
    return (
      <>
        <PageHeader title="New order" />
        <div className="rounded-lg border border-line bg-paper">
          <EmptyState
            title={offers.length === 0 ? "Your product list is being set up" : "Add a delivery address first"}
            body={
              offers.length === 0
                ? "Wise Knead Bakes hasn't added products to your list yet. They'll let you know when you can order."
                : "Each branch needs an address before you can order for it."
            }
            action={offers.length === 0 ? undefined : <LinkButton href="/portal/profile?tab=branches">Add branch address</LinkButton>}
          />
        </div>
      </>
    );
  }

  const min = minDeliveryDay();
  return (
    <>
      <PageHeader
        title="New order"
        subtitle="Type quantities under each branch. Every branch gets its own purchase order and invoice."
        actions={
          last && !sp.from ? (
            <LinkButton href={`/portal/order?from=${last.id}`} variant="secondary">
              Repeat {last.number}
            </LinkButton>
          ) : sp.from ? (
            <Link href="/portal/order" className="text-[13.5px] text-cobalt-700 hover:underline">
              Start from an empty sheet
            </Link>
          ) : null
        }
      />
      <OrderGrid
        key={sp.from ?? "new"}
        products={offers.map((o) => ({
          productId: o.productId,
          code: o.product.code,
          name: o.product.name,
          clientItemName: o.clientItemName,
          category: o.product.category,
          description: o.product.description,
          ingredients: o.product.ingredients,
          allergens: o.product.allergens,
          imagePath: o.product.imagePath,
          uom: o.product.uom,
          netWeightG: o.product.netWeightG,
          hsn: o.product.hsn,
          gstRateBps: o.product.gstRateBps,
          ratePaise: o.pricePaise ?? o.product.basePricePaise,
          mrpPaise: o.product.mrpPaise,
          shelfLifeHours: o.product.shelfLifeHours,
        }))}
        branches={ready.map((b) => ({
          id: b.id,
          code: b.code,
          name: b.name,
          city: b.city,
          isPrimary: b.isPrimary,
          interState: isInterState(b.gstin ? { gstin: b.gstin } : { stateCode: b.stateCode }),
        }))}
        minDate={min}
        maxDate={maxDeliveryDay()}
        defaultDate={min}
        initialQty={initialQty}
        repeatedFrom={repeatedFrom}
      />
    </>
  );
}
