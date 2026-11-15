"use client";
/* eslint-disable @next/next/no-img-element */
import { Info, RotateCcw, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Drawer } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import { computeLine, formatRate, sumTaxes } from "@/server/domain/gst";
import { formatPaise, formatRupees } from "@/server/domain/money";
import { formatDay } from "@/server/domain/dates";
import { placeOrder } from "@/app/portal/actions";

export interface GridProduct {
  productId: string;
  code: string;
  name: string;
  clientItemName: string | null;
  category: string;
  description: string;
  ingredients: string;
  allergens: string | null;
  imagePath: string | null;
  uom: string;
  netWeightG: number | null;
  hsn: string;
  gstRateBps: number;
  ratePaise: number;
  mrpPaise: number | null;
  shelfLifeHours: number;
}

export interface GridBranch {
  id: string;
  code: string;
  name: string;
  city: string | null;
  interState: boolean;
  isPrimary: boolean;
}

function shelfLife(h: number): string {
  if (h < 72) return `${h} h`;
  const d = Math.round(h / 24);
  return d >= 60 ? `${Math.round(d / 30)} months` : `${d} days`;
}

const key = (p: string, b: string) => `${p}|${b}`;

export function OrderGrid({
  products,
  branches,
  minDate,
  maxDate,
  defaultDate,
  initialQty,
  repeatedFrom,
}: {
  products: GridProduct[];
  branches: GridBranch[];
  minDate: string;
  maxDate: string;
  defaultDate: string;
  initialQty: Record<string, number>;
  repeatedFrom: string | null;
}) {
  const router = useRouter();
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initialQty).map(([k, v]) => [k, String(v)])),
  );
  const [date, setDate] = useState(defaultDate);
  const [notes, setNotes] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [info, setInfo] = useState<GridProduct | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const { run, pending } = useAction(placeOrder);
  const cells = useRef(new Map<string, HTMLInputElement>());

  const categories = useMemo(() => [...new Set(products.map((p) => p.category))], [products]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (category === "all" || p.category === category) &&
        (!q || p.name.toLowerCase().includes(q) || (p.clientItemName ?? "").toLowerCase().includes(q) || p.code.toLowerCase().includes(q)),
    );
  }, [products, query, category]);

  const n = (p: string, b: string) => {
    const v = Number(qty[key(p, b)]);
    return Number.isInteger(v) && v > 0 ? v : 0;
  };

  const perBranch = useMemo(
    () =>
      branches.map((b) => {
        const lines = products
          .map((p) => ({ p, q: n(p.productId, b.id) }))
          .filter((x) => x.q > 0)
          .map((x) => ({ ...x, tax: computeLine(x.q, x.p.ratePaise, x.p.gstRateBps, b.interState) }));
        return { branch: b, lines, totals: sumTaxes(lines.map((l) => l.tax)), pieces: lines.reduce((s, l) => s + l.q, 0) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qty, branches, products],
  );
  const grand = sumTaxes(perBranch.map((b) => b.totals));
  const activeBranches = perBranch.filter((b) => b.lines.length > 0);
  const invalid = Object.values(qty).some((v) => v !== "" && !/^\d+$/.test(v));

  const setCell = (p: string, b: string, v: string) => setQty((s) => ({ ...s, [key(p, b)]: v.replace(/[^\d]/g, "").slice(0, 6) }));

  const move = useCallback(
    (pi: number, bi: number, dRow: number, dCol: number) => {
      const r = Math.min(Math.max(pi + dRow, 0), visible.length - 1);
      const c = Math.min(Math.max(bi + dCol, 0), branches.length - 1);
      const el = cells.current.get(key(visible[r].productId, branches[c].id));
      el?.focus();
      el?.select();
    },
    [visible, branches],
  );

  function onKey(e: React.KeyboardEvent<HTMLInputElement>, pi: number, bi: number) {
    if (e.key === "ArrowDown" || e.key === "Enter") {
      e.preventDefault();
      move(pi, bi, 1, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(pi, bi, -1, 0);
    } else if (e.key === "ArrowRight" && e.currentTarget.selectionStart === e.currentTarget.value.length) {
      e.preventDefault();
      move(pi, bi, 0, 1);
    } else if (e.key === "ArrowLeft" && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      move(pi, bi, 0, -1);
    }
  }

  function clearBranch(b: string) {
    setQty((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !k.endsWith(`|${b}`))));
  }

  async function submit() {
    const lines = activeBranches.flatMap((b) => b.lines.map((l) => ({ branchId: b.branch.id, productId: l.p.productId, qty: l.q })));
    const r = await run(
      { deliveryDate: date, notes: notes.trim() || undefined, lines },
      { success: (d) => `Order ${d.number} placed. ${activeBranches.length} purchase order${activeBranches.length > 1 ? "s" : ""} sent to the bakery.` },
    );
    if (r.ok) {
      setReviewing(false);
      router.push(`/portal/orders/${r.data.orderId}`);
    }
  }

  return (
    <div>
      {/* Controls */}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Delivery date" className="w-[190px]">
          {(id) => <Input id={id} type="date" min={minDate} max={maxDate} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <div className="relative w-full max-w-[300px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-4" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a product" className="pl-9" aria-label="Find a product" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-[200px]" aria-label="Category">
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        {repeatedFrom ? (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-cobalt-50 px-3 py-1 text-[12.5px] text-cobalt-700">
            <RotateCcw className="size-3.5" /> Quantities copied from {repeatedFrom}
          </span>
        ) : null}
      </div>

      {/* The sheet */}
      <div className="overflow-hidden rounded-xl border border-line bg-paper shadow-lift">
        <div className="max-h-[calc(100dvh-330px)] min-h-[360px] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-[14px] tnum">
            <thead className="sticky top-0 z-20">
              <tr>
                <th className="sticky left-0 z-30 w-[340px] min-w-[340px] border-b border-line bg-paper px-5 py-3 text-left align-bottom text-[12.5px] font-medium text-ink-3">
                  {visible.length} of {products.length} products
                </th>
                <th className="w-[104px] border-b border-line bg-paper px-3 py-3 text-right align-bottom text-[12.5px] font-medium whitespace-nowrap text-ink-3">Price / unit</th>
                {branches.map((b) => (
                  <th key={b.id} className="w-[118px] min-w-[112px] border-b border-l border-line bg-paper px-3 pt-3 pb-2 text-left align-bottom">
                    <span className="font-display block text-[22px] leading-none text-cobalt-700">{b.code}</span>
                    <span className="mt-1 block truncate text-[12.5px] font-medium text-ink-2" title={b.name}>
                      {b.name}
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-[11.5px] font-normal text-ink-4">
                      {b.interState ? <span className="text-cobalt-700">IGST</span> : <span>{b.city ?? ""}</span>}
                      {perBranch.find((x) => x.branch.id === b.id)?.lines.length ? (
                        <button className="text-ink-3 hover:text-brick" onClick={() => clearBranch(b.id)} type="button">
                          Clear
                        </button>
                      ) : null}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((p, pi) => {
                const rowFilled = branches.some((b) => n(p.productId, b.id) > 0);
                return (
                  <tr key={p.productId} className={cn("group", rowFilled && "bg-butter-100/25")}>
                    <td className={cn("sticky left-0 z-10 w-[340px] max-w-[340px] border-b border-line px-5 py-2.5", rowFilled ? "bg-[#fffbee]" : "bg-paper group-hover:bg-flour")}>
                      <div className="flex items-center gap-3">
                        <button type="button" onClick={() => setInfo(p)} className="relative shrink-0 overflow-hidden rounded-md" aria-label={`About ${p.name}`}>
                          {p.imagePath ? <img src={p.imagePath} alt="" className="size-12 object-cover" /> : <span className="block size-12 bg-flour" />}
                        </button>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink" title={p.clientItemName ?? p.name}>
                            {p.clientItemName ?? p.name}
                          </p>
                          <p className="truncate text-[12.5px] text-ink-3" title={p.description}>
                            {p.description}
                          </p>
                          <p className="mt-0.5 flex items-center gap-3 text-[12px] text-ink-4">
                            <span>Keeps {shelfLife(p.shelfLifeHours)}</span>
                            <button type="button" onClick={() => setInfo(p)} className="inline-flex items-center gap-1 text-cobalt-700 hover:underline">
                              <Info className="size-3.5" /> Ingredients
                            </button>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="border-b border-line px-3 py-2.5 text-right whitespace-nowrap">
                      <span className="font-medium">{formatPaise(p.ratePaise)}</span>
                      <span className="block text-[11.5px] text-ink-4">+{formatRate(p.gstRateBps)} GST</span>
                    </td>
                    {branches.map((b, bi) => {
                      const k = key(p.productId, b.id);
                      const v = qty[k] ?? "";
                      const filled = Number(v) > 0;
                      return (
                        <td key={b.id} className="border-b border-l border-line px-2 py-1.5">
                          <input
                            ref={(el) => {
                              if (el) cells.current.set(k, el);
                              else cells.current.delete(k);
                            }}
                            value={v}
                            inputMode="numeric"
                            placeholder="0"
                            onChange={(e) => setCell(p.productId, b.id, e.target.value)}
                            onKeyDown={(e) => onKey(e, pi, bi)}
                            onFocus={(e) => e.currentTarget.select()}
                            aria-label={`${p.clientItemName ?? p.name} for ${b.name}`}
                            className={cn(
                              "h-10 w-full rounded-md border px-2.5 text-right text-[15px] transition-colors placeholder:text-ink-4/60 focus:outline-none focus:ring-3",
                              filled
                                ? "border-butter bg-butter font-semibold text-ink focus:ring-butter/40"
                                : "border-transparent bg-flour/70 hover:border-line-strong focus:border-cobalt-500 focus:bg-paper focus:ring-cobalt-500/15",
                            )}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={branches.length + 2} className="px-5 py-12 text-center text-ink-3">
                    No products match. Clear the search to see your whole list.
                  </td>
                </tr>
              ) : null}
            </tbody>
            <tfoot className="sticky bottom-0 z-20">
              <tr>
                <td className="sticky left-0 z-30 border-t-2 border-cobalt-600 bg-paper px-5 py-3 text-[13px] text-ink-3" colSpan={2}>
                  Branch totals include GST
                </td>
                {perBranch.map((b) => (
                  <td key={b.branch.id} className="border-t-2 border-l border-t-cobalt-600 border-l-line bg-paper px-3 py-3 text-right">
                    {b.lines.length ? (
                      <>
                        <span className="block text-[15px] font-semibold">{formatRupees(b.totals.totalPaise)}</span>
                        <span className="block text-[11.5px] text-ink-3">
                          {b.pieces.toLocaleString("en-IN")} pcs, {b.lines.length} items
                        </span>
                      </>
                    ) : (
                      <span className="text-[12.5px] text-ink-4">Nothing yet</span>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Checkout bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-cobalt-800 px-6 py-4 text-white">
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1">
          <span className="text-[14px] text-white/75">
            {activeBranches.length ? `${activeBranches.length} of ${branches.length} branches, delivery ${formatDay(date)}` : "Enter quantities under each branch"}
          </span>
          <span className="text-[14px] text-white/75 tnum">Before GST {formatRupees(grand.taxablePaise)}</span>
          <span className="font-display text-[28px] leading-none tnum">{formatRupees(grand.totalPaise)}</span>
        </div>
        <Button variant="butter" size="lg" disabled={!activeBranches.length || invalid} onClick={() => setReviewing(true)}>
          Review order
        </Button>
      </div>

      {/* Product info */}
      <Drawer open={info !== null} onOpenChange={(o) => !o && setInfo(null)} title={info?.clientItemName ?? info?.name ?? ""} description={info?.clientItemName ? info.name : undefined}>
        {info ? (
          <div className="grid gap-5">
            {info.imagePath ? <img src={info.imagePath} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" /> : null}
            <p className="text-[15px] leading-relaxed text-ink-2">{info.description}</p>
            <div>
              <p className="mb-1 text-[13px] font-semibold">Ingredients</p>
              <p className="text-[14px] leading-relaxed text-ink-2">{info.ingredients}</p>
            </div>
            {info.allergens ? (
              <div className="rounded-md bg-clay-50 px-4 py-3">
                <p className="text-[13px] font-semibold text-clay">Allergens</p>
                <p className="text-[14px] text-ink-2">{info.allergens}</p>
              </div>
            ) : null}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4 text-[13.5px]">
              <div>
                <dt className="text-ink-3">Price per unit</dt>
                <dd className="font-medium">
                  {formatRupees(info.ratePaise)} + {formatRate(info.gstRateBps)} GST
                </dd>
              </div>
              {info.mrpPaise ? (
                <div>
                  <dt className="text-ink-3">MRP</dt>
                  <dd>{formatRupees(info.mrpPaise)}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-ink-3">Shelf life</dt>
                <dd>{shelfLife(info.shelfLifeHours)}</dd>
              </div>
              {info.netWeightG ? (
                <div>
                  <dt className="text-ink-3">Net weight</dt>
                  <dd>{info.netWeightG} g</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-ink-3">HSN</dt>
                <dd>{info.hsn}</dd>
              </div>
              <div>
                <dt className="text-ink-3">Product code</dt>
                <dd>{info.code}</dd>
              </div>
            </dl>
          </div>
        ) : null}
      </Drawer>

      {/* Review */}
      <Dialog
        open={reviewing}
        onOpenChange={setReviewing}
        size="lg"
        title="Review your order"
        description={`Delivery on ${formatDay(date)}. Each branch gets its own purchase order and, later, its own tax invoice.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReviewing(false)}>
              Keep editing
            </Button>
            <Button pending={pending} onClick={submit}>
              Place order for {formatRupees(grand.totalPaise)}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {activeBranches.map((b) => (
            <div key={b.branch.id} className="rounded-lg border border-line">
              <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-2.5">
                <p className="font-semibold">
                  {b.branch.name} <span className="text-[12.5px] font-normal text-ink-3">({b.branch.code})</span>
                </p>
                <p className="font-semibold tnum">{formatRupees(b.totals.totalPaise)}</p>
              </div>
              <ul className="px-4 py-2 text-[13.5px]">
                {b.lines.map((l) => (
                  <li key={l.p.productId} className="flex justify-between gap-3 py-0.5 tnum">
                    <span className="text-ink-2">
                      {l.p.clientItemName ?? l.p.name} <span className="text-ink-4">x {l.q}</span>
                    </span>
                    <span>{formatPaise(l.tax.totalPaise)}</span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-4 py-2 text-[12.5px] text-ink-3 tnum">
                Before GST {formatRupees(b.totals.taxablePaise)},{" "}
                {b.branch.interState ? `IGST ${formatRupees(b.totals.igstPaise)}` : `CGST + SGST ${formatRupees(b.totals.cgstPaise + b.totals.sgstPaise)}`}
              </p>
            </div>
          ))}
          <Field label="Note for the bakery" hint="Optional. For example, a delivery window.">
            {(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} />}
          </Field>
        </div>
      </Dialog>
    </div>
  );
}
