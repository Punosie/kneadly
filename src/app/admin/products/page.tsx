import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductsManager } from "./products-manager";

export const metadata = { title: "Products" };

export default async function Products() {
  const products = await db.product.findMany({
    orderBy: [{ status: "asc" }, { category: "asc" }, { name: "asc" }],
    include: { _count: { select: { clients: { where: { kind: "OFFERED" } } } } },
  });
  const categories = [...new Set(products.map((p) => p.category))].sort();
  return (
    <>
      <PageHeader title="Products" subtitle="The master catalogue. Only active products can be put on a client list or ordered." />
      <ProductsManager
        categories={categories}
        products={products.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          category: p.category,
          description: p.description,
          ingredients: p.ingredients,
          allergens: p.allergens,
          imagePath: p.imagePath,
          uom: p.uom,
          netWeightG: p.netWeightG,
          hsn: p.hsn,
          gstRateBps: p.gstRateBps,
          basePricePaise: p.basePricePaise,
          mrpPaise: p.mrpPaise,
          shelfLifeHours: p.shelfLifeHours,
          status: p.status,
          clientCount: p._count.clients,
        }))}
      />
    </>
  );
}
