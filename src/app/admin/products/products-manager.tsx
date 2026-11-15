"use client";
/* eslint-disable @next/next/no-img-element */
import { ImageUp, Plus, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea, TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import { formatRate, GST_RATES_BPS } from "@/server/domain/gst";
import { formatPaise, paiseToInput, parseRupeesToPaise } from "@/server/domain/money";
import { saveProduct, uploadProductImage } from "../actions";

export interface ProductRow {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  ingredients: string;
  allergens: string | null;
  imagePath: string | null;
  uom: string;
  netWeightG: number | null;
  hsn: string;
  gstRateBps: number;
  basePricePaise: number;
  mrpPaise: number | null;
  shelfLifeHours: number;
  status: "ACTIVE" | "INACTIVE";
  clientCount: number;
}

export function ProductsManager({ products, categories }: { products: ProductRow[]; categories: string[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "ACTIVE" | "INACTIVE">("all");
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => (status === "all" || p.status === status) && (!q || `${p.name} ${p.code} ${p.category}`.toLowerCase().includes(q)));
  }, [products, query, status]);
  // Always read the latest server data for the product being edited (after saves and uploads).
  const current = editingId === "new" ? "new" : editingId ? (products.find((p) => p.id === editingId) ?? null) : null;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[320px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-4" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, code or category" className="pl-9" aria-label="Search products" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-[160px]" aria-label="Status">
          <option value="all">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </Select>
        <Button className="ml-auto" onClick={() => setEditingId("new")}>
          <Plus className="size-4" /> Add product
        </Button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-paper">
        <table className="table">
          <thead>
            <tr>
              <th className="!pl-5">Product</th>
              <th>Category</th>
              <th>HSN</th>
              <th className="num">GST</th>
              <th className="num">Price</th>
              <th className="num">MRP</th>
              <th className="num">Shelf life</th>
              <th className="num">Clients</th>
              <th className="!pr-5">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="row-link cursor-pointer" onClick={() => setEditingId(p.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setEditingId(p.id)}>
                <td className="!pl-5">
                  <span className="flex items-center gap-3">
                    {p.imagePath ? <img src={p.imagePath} alt="" className="size-11 rounded-md object-cover" /> : <span className="size-11 rounded-md bg-flour" />}
                    <span>
                      <span className="block font-medium">{p.name}</span>
                      <span className="block text-[12px] text-ink-3">{p.code}</span>
                    </span>
                  </span>
                </td>
                <td className="text-ink-2">{p.category}</td>
                <td className="text-ink-3">{p.hsn}</td>
                <td className="num">{formatRate(p.gstRateBps)}</td>
                <td className="num font-medium">{formatPaise(p.basePricePaise)}</td>
                <td className="num text-ink-3">{p.mrpPaise ? formatPaise(p.mrpPaise) : "-"}</td>
                <td className="num">{p.shelfLifeHours} h</td>
                <td className="num">{p.clientCount}</td>
                <td className="!pr-5">
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[12.5px] font-medium", p.status === "ACTIVE" ? "bg-leaf-50 text-leaf" : "bg-flour text-ink-3")}>
                    {p.status === "ACTIVE" ? "Active" : "Inactive"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ProductDrawer product={current} categories={categories} onClose={() => setEditingId(null)} onCreated={(id) => setEditingId(id)} />
    </>
  );
}

function ProductDrawer({
  product,
  categories,
  onClose,
  onCreated,
}: {
  product: ProductRow | "new" | null;
  categories: string[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const p = product === "new" ? null : product;
  const { run, pending, errors, setErrors } = useAction(saveProduct);
  const upload = useAction(uploadProductImage);
  const file = useRef<HTMLInputElement>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const price = parseRupeesToPaise(v("price"));
    const mrp = v("mrp") ? parseRupeesToPaise(v("mrp")) : null;
    const local: Record<string, string> = {};
    if (price === null) local.basePricePaise = "Enter a price like 38.10.";
    if (v("mrp") && mrp === null) local.mrpPaise = "Enter an amount like 89.00.";
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    const r = await run(
      {
        id: p?.id,
        code: v("code"),
        name: v("name"),
        category: v("category"),
        description: v("description"),
        ingredients: v("ingredients"),
        allergens: v("allergens") || undefined,
        uom: v("uom"),
        netWeightG: v("netWeightG") ? Number(v("netWeightG")) : null,
        hsn: v("hsn"),
        gstRateBps: Number(v("gstRateBps")),
        basePricePaise: price!,
        mrpPaise: mrp,
        shelfLifeHours: Number(v("shelfLifeHours")),
        status: v("status") as "ACTIVE" | "INACTIVE",
      },
      { success: p ? "Product saved" : "Product added. Add a photo next." },
    );
    if (r.ok && !p) onCreated(r.data.id);
  }

  return (
    <Drawer
      open={product !== null}
      onOpenChange={(o) => !o && onClose()}
      width={620}
      title={p ? p.name : "Add a product"}
      description={p ? `${p.code}. On ${p.clientCount} client list${p.clientCount === 1 ? "" : "s"}.` : "Prices are per unit, before GST."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form="product-form" pending={pending}>
            {p ? "Save product" : "Add product"}
          </Button>
        </>
      }
    >
      {p ? (
        <div className="mb-6 flex items-center gap-4">
          {p.imagePath ? (
            <img src={p.imagePath} alt="" className="h-24 w-32 rounded-lg object-cover" />
          ) : (
            <div className="grid h-24 w-32 place-items-center rounded-lg bg-flour text-[12px] text-ink-4">No photo</div>
          )}
          <div>
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.set("productId", p.id);
                fd.set("file", f);
                await upload.run(fd, { success: "Photo updated" });
                e.target.value = "";
              }}
            />
            <Button variant="secondary" size="sm" pending={upload.pending} onClick={() => file.current?.click()}>
              <ImageUp className="size-4" /> {p.imagePath ? "Replace photo" : "Add photo"}
            </Button>
            <p className="mt-1.5 text-[12px] text-ink-3">PNG, JPG or WebP up to 2 MB.</p>
          </div>
        </div>
      ) : null}
      <form id="product-form" key={p?.id ?? "new"} onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <TextField label="Name" name="name" defaultValue={p?.name} required errors={errors} className="sm:col-span-2" />
        <TextField label="Product code" name="code" defaultValue={p?.code} required errors={errors} className="uppercase" placeholder="WKB-SAM-100" />
        <Field label="Category" required error={errors.category}>
          {(id, d) => (
            <>
              <Input id={id} name="category" list="product-categories" defaultValue={p?.category} aria-describedby={d} />
              <datalist id="product-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Description" required error={errors.description} className="sm:col-span-2">
          {(id, d) => <Textarea id={id} name="description" defaultValue={p?.description} rows={3} aria-describedby={d} />}
        </Field>
        <Field label="Ingredients" required error={errors.ingredients} className="sm:col-span-2">
          {(id, d) => <Textarea id={id} name="ingredients" defaultValue={p?.ingredients} rows={3} aria-describedby={d} />}
        </Field>
        <TextField label="Allergens" name="allergens" defaultValue={p?.allergens ?? ""} errors={errors} className="sm:col-span-2" placeholder="Wheat (gluten), milk" />
        <Field label="Price per unit (₹, before GST)" required error={errors.basePricePaise}>
          {(id, d) => <Input id={id} name="price" inputMode="decimal" defaultValue={p ? paiseToInput(p.basePricePaise) : ""} aria-describedby={d} />}
        </Field>
        <Field label="MRP (₹)" error={errors.mrpPaise}>
          {(id, d) => <Input id={id} name="mrp" inputMode="decimal" defaultValue={p?.mrpPaise ? paiseToInput(p.mrpPaise) : ""} aria-describedby={d} />}
        </Field>
        <TextField label="HSN code" name="hsn" defaultValue={p?.hsn} required errors={errors} inputMode="numeric" />
        <Field label="GST rate" required error={errors.gstRateBps}>
          {(id) => (
            <Select id={id} name="gstRateBps" defaultValue={String(p?.gstRateBps ?? 500)}>
              {GST_RATES_BPS.map((r) => (
                <option key={r} value={r}>
                  {formatRate(r)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <TextField label="Unit" name="uom" defaultValue={p?.uom ?? "EA"} required errors={errors} className="uppercase" hint="EA, KG or PKT" />
        <TextField label="Net weight (g)" name="netWeightG" defaultValue={p?.netWeightG ?? ""} inputMode="numeric" errors={errors} />
        <TextField label="Shelf life (hours)" name="shelfLifeHours" defaultValue={p?.shelfLifeHours ?? 48} inputMode="numeric" required errors={errors} />
        <Field label="Status" required>
          {(id) => (
            <Select id={id} name="status" defaultValue={p?.status ?? "ACTIVE"}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive (hidden from order sheets)</option>
            </Select>
          )}
        </Field>
      </form>
    </Drawer>
  );
}
