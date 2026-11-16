"use client";
import Image from "next/image";
import { LogoLoop, type LogoItem } from "@/components/reactbits/LogoLoop";
import { cn } from "@/lib/cn";

export type Bake = { src: string; label: string };

/** A product photo as it appears on the rails: rounded photo with its name. */
function BakeCard({ bake, size }: { bake: Bake; size: "tall" | "small" }) {
  return (
    <figure
      className={cn(
        "bg-cobalt-800 relative shrink-0 overflow-hidden",
        size === "tall"
          ? "aspect-[4/5] w-[min(15vw,220px)] rounded-[18px] shadow-[0_18px_40px_-18px_rgb(5_15_40/0.7)]"
          : "aspect-[4/3] w-[148px] rounded-[14px] shadow-[0_8px_18px_-10px_rgb(14_34_73/0.45)]",
      )}
    >
      <Image
        src={bake.src}
        alt=""
        fill
        sizes={size === "tall" ? "220px" : "148px"}
        loading="eager"
        className="object-cover"
        draggable={false}
      />
      <figcaption
        className={cn(
          "from-cobalt-900/85 absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent text-white",
          size === "tall" ? "px-3 pt-8 pb-2.5 text-[12.5px]" : "px-2 pt-6 pb-1.5 text-[11px]",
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
    <div className="absolute inset-0 flex justify-center gap-4 px-6" aria-hidden>
      {columns.map((bakes, i) => (
        <LogoLoop
          key={i}
          logos={items(bakes)}
          direction={i % 2 ? "down" : "up"}
          speed={speeds[i % speeds.length]}
          gap={16}
          width="auto"
          fadeOut={false}
          draggable={false}
          pauseOnHover={false}
          ariaLabel="Wise Knead Bakes products"
          className="h-full"
          renderItem={(item) => (
            <BakeCard bake={bakes.find((b) => b.label === item.title)!} size="tall" />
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
