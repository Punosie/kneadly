/* eslint-disable @next/next/no-img-element */
import { BakeColumns, BakeStrip, type Bake } from "./product-rail";

const BAKES: Bake[] = [
  { src: "/products/wkb-crs-but-70.jpg", label: "Butter croissant" },
  { src: "/products/wkb-sam-100.jpg", label: "Samosa" },
  { src: "/products/wkb-brw-wal-100.jpg", label: "Walnut brownie" },
  { src: "/products/wkb-lav-ses-100.jpg", label: "Sesame lavash" },
  { src: "/products/wkb-bun-kcg-150.jpg", label: "Cream cheese garlic bun" },
  { src: "/products/wkb-muf-blu-100.jpg", label: "Blueberry muffin" },
  { src: "/products/wkb-puf-pan-120.jpg", label: "Paneer puff" },
  { src: "/products/wkb-cak-ban-110.jpg", label: "Banana cake" },
  { src: "/products/wkb-bun-csn-110.jpg", label: "Coconut snow bun" },
  { src: "/products/wkb-sub-pan-190.jpg", label: "Paneer tikka sub roll" },
  { src: "/products/wkb-grs-cho-100.jpg", label: "Cheese grissini" },
  { src: "/products/wkb-puf-chs-120.jpg", label: "Cheese burst puff" },
];

// Three rails for wide screens, each starting at a different point in the range.
const COLUMNS = [0, 1, 2].map((c) => BAKES.filter((_, i) => i % 3 === c));

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(460px,1fr)_minmax(0,1.15fr)]">
      <main className="bg-paper relative flex flex-col overflow-hidden px-6 py-8 sm:px-12 lg:px-16">
        {/* Soft cobalt and butter glows so the form column isn't a flat white sheet. */}
        <div className="auth-glow pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative flex items-center gap-3">
          <img src="/brand/craev-foods.png" alt="Craev Foods" className="h-9 w-auto" />
          <span className="bg-line h-6 w-px" aria-hidden />
          <span className="text-ink-3 text-[13.5px] leading-tight">
            Wise Knead Bakes
            <br />
            Private Limited
          </span>
        </div>
        <div className="relative mt-4 lg:hidden">
          <BakeStrip bakes={BAKES} />
        </div>
        <div className="relative flex flex-1 items-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
        <p className="text-ink-4 relative text-[12px]">Powered by Kneadly</p>
      </main>

      <aside className="bg-cobalt-700 relative hidden overflow-hidden lg:block">
        <BakeColumns columns={COLUMNS} />
        <div className="grain pointer-events-none absolute inset-0" aria-hidden />
        <div className="from-cobalt-900 via-cobalt-900/90 absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent px-12 pt-48 pb-12">
          <p className="font-display max-w-[17ch] text-[44px] leading-[1.05] text-white">
            Baked overnight, on your shelves by seven.
          </p>
          <p className="mt-4 max-w-[46ch] text-[15px] text-white/75">
            Order for all your branches in one sheet, follow every purchase order and invoice, and
            know when the van leaves.
          </p>
        </div>
        <div
          className="from-cobalt-900/70 pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b to-transparent"
          aria-hidden
        />
      </aside>
    </div>
  );
}
