import { Clock3 } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Stage colours follow the order's journey: grey while waiting, butter while in the oven,
 * cobalt once invoiced, teal when paid, deep cobalt on the road, leaf green when delivered.
 */
const PO_STYLES: Record<string, string> = {
  PENDING: "bg-[#eceff4] text-ink-2",
  PREPARING: "bg-butter-100 text-butter-800",
  PREPARED: "bg-cobalt-50 text-cobalt-700",
  PAID: "bg-teal-50 text-teal",
  DISPATCHED: "bg-cobalt-600 text-white",
  DELIVERED: "bg-leaf-50 text-leaf",
  COMPLETED: "bg-leaf text-white",
  REJECTED: "bg-brick-50 text-brick",
  CANCELLED: "bg-[#eceff4] text-ink-3 line-through decoration-ink-4/60",
};

const INVOICE_STYLES: Record<string, [string, string]> = {
  UNPAID: ["bg-clay-50 text-clay", "Unpaid"],
  PAYMENT_REPORTED: ["bg-butter-100 text-butter-800", "Payment reported"],
  PAID: ["bg-teal-50 text-teal", "Paid"],
  VOID: ["bg-[#eceff4] text-ink-3", "Void"],
};

const CLIENT_STYLES: Record<string, [string, string]> = {
  INVITED: ["bg-[#eceff4] text-ink-2", "Invited"],
  PENDING_APPROVAL: ["bg-butter-100 text-butter-800", "Awaiting approval"],
  ACTIVE: ["bg-leaf-50 text-leaf", "Active"],
  DECLINED: ["bg-brick-50 text-brick", "Declined"],
  SUSPENDED: ["bg-clay-50 text-clay", "Suspended"],
};

const chip = "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12.5px] font-medium whitespace-nowrap";

export function StatusChip({ status, label, className }: { status: string; label: string; className?: string }) {
  return <span className={cn(chip, PO_STYLES[status] ?? PO_STYLES.PENDING, className)}>{label}</span>;
}

export function InvoiceChip({ status }: { status: string }) {
  const [cls, text] = INVOICE_STYLES[status] ?? INVOICE_STYLES.UNPAID;
  return <span className={cn(chip, cls)}>{text}</span>;
}

export function ClientChip({ status }: { status: string }) {
  const [cls, text] = CLIENT_STYLES[status] ?? CLIENT_STYLES.INVITED;
  return <span className={cn(chip, cls)}>{text}</span>;
}

export function DelayFlag({ until }: { until?: string | null }) {
  return (
    <span className={cn(chip, "bg-clay-50 text-clay")}>
      <Clock3 className="size-3.5" aria-hidden />
      {until ? `Delayed to ${until}` : "Delayed"}
    </span>
  );
}
