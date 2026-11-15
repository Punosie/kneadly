/* eslint-disable @next/next/no-img-element */

const MOSAIC = [
  { src: "/products/wkb-crs-but-70.jpg", label: "Butter croissant" },
  { src: "/products/wkb-sam-100.jpg", label: "Samosa" },
  { src: "/products/wkb-brw-wal-100.jpg", label: "Walnut brownie" },
  { src: "/products/wkb-lav-ses-100.jpg", label: "Sesame lavash" },
  { src: "/products/wkb-bun-kcg-150.jpg", label: "Cream cheese garlic bun" },
  { src: "/products/wkb-muf-blu-100.jpg", label: "Blueberry muffin" },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(460px,1fr)_minmax(0,1.15fr)]">
      <main className="flex flex-col bg-paper px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center gap-3">
          <img src="/brand/craev-foods.png" alt="Craev Foods" className="h-9 w-auto" />
          <span className="h-6 w-px bg-line" aria-hidden />
          <span className="text-[13.5px] leading-tight text-ink-3">
            Wise Knead Bakes
            <br />
            Private Limited
          </span>
        </div>
        <div className="flex flex-1 items-center py-10">
          <div className="w-full max-w-[400px] animate-rise">{children}</div>
        </div>
        <p className="text-[12px] text-ink-4">Powered by Kneadly</p>
      </main>

      <aside className="relative hidden overflow-hidden bg-cobalt-700 lg:block" aria-hidden>
        <div className="absolute inset-0 grid grid-cols-3 grid-rows-2 gap-[3px] opacity-[0.92]">
          {MOSAIC.map((m) => (
            <figure key={m.src} className="relative overflow-hidden">
              <img src={m.src} alt="" className="h-full w-full object-cover" />
              <figcaption className="absolute bottom-2 left-2 rounded bg-cobalt-900/70 px-2 py-0.5 text-[11.5px] text-white/90">
                {m.label}
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-cobalt-900 via-cobalt-900/85 to-transparent px-12 pt-40 pb-12">
          <p className="font-display max-w-[17ch] text-[44px] leading-[1.05] text-white">
            Baked overnight, on your shelves by seven.
          </p>
          <p className="mt-4 max-w-[46ch] text-[15px] text-white/75">
            Order for all your branches in one sheet, follow every purchase order and invoice, and know when the van leaves.
          </p>
        </div>
      </aside>
    </div>
  );
}
