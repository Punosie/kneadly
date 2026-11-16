"use client";
import Image from "next/image";
import { LogoLoop, type LogoItem } from "@/components/reactbits/LogoLoop";
import { cn } from "@/lib/cn";

export type Bake = { src: string; label: string };

/**
 * A product photo as it appears on the rails: the photo at its own 4:3 shape, with its name.
 * "column" cards fill a third of the photo panel (sized from the panel via container units).
 */
function BakeCard({ bake, size }: { bake: Bake; size: "column" | "small" }) {
  return (
    <figure
      className={cn(
        "bg-cobalt-800 relative aspect-[4/3] shrink-0 overflow-hidden",
        size === "column"
          ? "w-[calc((100cqw-3rem)/3)] rounded-[14px] shadow-[0_14px_32px_-16px_rgb(5_15_40/0.65)]"
          : "w-[148px] rounded-[14px] shadow-[0_8px_18px_-10px_rgb(14_34_73/0.45)]",
      )}
    >
      <Image
        src={bake.src}
        alt=""
        fill
        sizes={size === "column" ? "(min-width: 1024px) 18vw, 148px" : "148px"}
        quality={85}
        loading="eager"
        className="object-cover"
        draggable={false}
      />
      <figcaption
        className={cn(
          "from-cobalt-900/85 absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent text-white",
          size === "column" ? "px-3 pt-8 pb-2.5 text-[12.5px]" : "px-2 pt-6 pb-1.5 text-[11px]",
        )}
      >
        {bake.label}
      </figcaption>
    </figure>
  );
}

const items = (bakes: Bake[]): LogoItem[] => bakes.map((b) => ({ node: b.label, title: b.label }));

/** Vertical rails of the bakery's range, drifting past like trays on a cooling rack (wide screens). */
export function BakeColumns({ columns }: { columns: Bake[][] }) {
  const speeds = [22, 30, 18];
  return (
    // Three equal columns edge to edge (12px gutters), so no empty bands show beside them.
    <div className="@container absolute inset-0 grid grid-cols-3 gap-3 px-3" aria-hidden>
      {columns.map((bakes, i) => (
        <LogoLoop
          key={i}
          logos={items(bakes)}
          direction={i % 2 ? "down" : "up"}
          speed={speeds[i % speeds.length]}
          gap={12}
          width="100%"
          fadeOut={false}
          draggable={false}
          pauseOnHover={false}
          ariaLabel="Wise Knead Bakes products"
          className="h-full min-w-0"
          renderItem={(item) => (
            <BakeCard bake={bakes.find((b) => b.label === item.title)!} size="column" />
          )}
        />
      ))}
    </div>
  );
}

/** One horizontal rail for narrower screens, where the photo panel is hidden. */
export function BakeStrip({ bakes }: { bakes: Bake[] }) {
  return (
    <div className="-mx-6 sm:-mx-12" aria-hidden>
      <LogoLoop
        logos={items(bakes)}
        direction="left"
        speed={28}
        gap={12}
        fadeOut
        draggable={false}
        className="py-4"
        pauseOnHover={false}
        ariaLabel="Wise Knead Bakes products"
        renderItem={(item) => (
          <BakeCard bake={bakes.find((b) => b.label === item.title)!} size="small" />
        )}
      />
    </div>
  );
}
