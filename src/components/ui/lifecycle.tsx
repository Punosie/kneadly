import { Check, X } from "lucide-react";
import { cn } from "@/lib/cn";

const STEPS = [
  { key: "PENDING", label: "Placed" },
  { key: "PREPARING", label: "Accepted" },
  { key: "PREPARED", label: "Invoiced" },
  { key: "PAID", label: "Paid" },
  { key: "DISPATCHED", label: "Dispatched" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "COMPLETED", label: "Received" },
] as const;

/** The PO journey as a stepped track. The lifecycle really is a sequence, so steps are numbered. */
export function LifecycleTrack({ status, compact = false }: { status: string; compact?: boolean }) {
  const closed = status === "REJECTED" || status === "CANCELLED";
  const idx = STEPS.findIndex((s) => s.key === status);
  if (closed) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-brick">
        <span className="grid size-6 place-items-center rounded-full bg-brick-50">
          <X className="size-3.5" aria-hidden />
        </span>
        {status === "REJECTED" ? "Rejected by the bakery" : "Cancelled"}
      </div>
    );
  }
  return (
    <ol className="flex w-full items-start" aria-label="Order progress">
      {STEPS.map((s, i) => {
        const done = i < idx || status === "COMPLETED";
        const current = i === idx && status !== "COMPLETED";
        return (
          <li key={s.key} className="flex min-w-0 flex-1 flex-col items-center" aria-current={current ? "step" : undefined}>
            <div className="flex w-full items-center">
              <span className={cn("h-[2px] flex-1", i === 0 ? "bg-transparent" : done || current ? "bg-cobalt-600" : "bg-line")} />
              <span
                className={cn(
                  "grid shrink-0 place-items-center rounded-full text-[11px] font-semibold",
                  compact ? "size-5" : "size-7",
                  done && "bg-cobalt-600 text-white",
                  current && "bg-butter text-ink ring-4 ring-butter-100",
                  !done && !current && "border border-line-strong bg-paper text-ink-4",
                )}
              >
                {done ? <Check className={compact ? "size-3" : "size-3.5"} aria-hidden /> : i + 1}
              </span>
              <span className={cn("h-[2px] flex-1", i === STEPS.length - 1 ? "bg-transparent" : done ? "bg-cobalt-600" : "bg-line")} />
            </div>
            {!compact ? (
              <span className={cn("mt-1.5 truncate text-[12px]", current ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-4")}>
                {s.label}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
