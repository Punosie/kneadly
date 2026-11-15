"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea, TextField } from "@/components/ui/field";
import type { ActionResult } from "@/server/action";
import { useAction } from "@/lib/use-action";
import type { TransporterOption } from "./types";

/** A confirm dialog that requires a written reason (reject, cancel). */
export function ReasonDialog<I>({
  open,
  onOpenChange,
  title,
  description,
  label,
  confirmLabel,
  danger,
  build,
  fn,
  success,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: React.ReactNode;
  label: string;
  confirmLabel: string;
  danger?: boolean;
  build: (reason: string) => I;
  fn: (input: I) => Promise<ActionResult<unknown>>;
  success: string;
}) {
  const [reason, setReason] = useState("");
  const { run, pending, errors } = useAction(fn);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Keep it
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            pending={pending}
            onClick={async () => {
              const r = await run(build(reason), {
                success: (d) => {
                  const w = (d as { warning?: string; warnings?: string[] } | undefined) ?? {};
                  const warn = w.warning ?? w.warnings?.[0];
                  return warn ? `${success}. ${warn}` : success;
                },
              });
              if (r.ok) {
                setReason("");
                onOpenChange(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label={label} error={errors.reason} required>
        {(id, d) => (
          <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby={d} rows={3} maxLength={500} autoFocus />
        )}
      </Field>
      <p className="mt-2 text-[12.5px] text-ink-3">The other side sees this reason in their notification and order history.</p>
    </Dialog>
  );
}

export function DelayDialog<I>({
  open,
  onOpenChange,
  title,
  minDate,
  defaultDate,
  build,
  fn,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  minDate: string;
  defaultDate: string;
  build: (reason: string, until: string) => I;
  fn: (input: I) => Promise<ActionResult<unknown>>;
}) {
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(defaultDate);
  const { run, pending, errors } = useAction(fn);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description="The client sees the new date and your reason. The order keeps its current stage."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            pending={pending}
            onClick={async () => {
              const r = await run(build(reason, until), { success: "Marked delayed; the client has been told" });
              if (r.ok) onOpenChange(false);
            }}
          >
            Mark delayed
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="New expected delivery date" error={errors.until} required>
          {(id, d) => <Input id={id} type="date" min={minDate} value={until} onChange={(e) => setUntil(e.target.value)} aria-describedby={d} />}
        </Field>
        <Field label="Reason" error={errors.reason} required>
          {(id, d) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby={d} rows={3} maxLength={500} />}
        </Field>
      </div>
    </Dialog>
  );
}

export function DispatchDialog<I>({
  open,
  onOpenChange,
  branchName,
  transporters,
  today,
  build,
  fn,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  branchName: string;
  transporters: TransporterOption[];
  today: string;
  build: (v: { transporterId: string; vehicleNo: string; eWayBillNo?: string; lrNo?: string; lrDate?: string }) => I;
  fn: (input: I) => Promise<ActionResult<unknown>>;
}) {
  const [transporterId, setTransporterId] = useState(transporters[0]?.id ?? "");
  const [vehicleNo, setVehicleNo] = useState(transporters[0]?.defaultVehicleNo ?? "");
  const { run, pending, errors } = useAction(fn);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Dispatch to ${branchName}`}
      description="These details print on the tax invoice."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="dispatch-form"
            pending={pending}
          >
            Dispatch
          </Button>
        </>
      }
    >
      <form
        id="dispatch-form"
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const v = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
          const r = await run(build({ transporterId, vehicleNo, eWayBillNo: v("eWayBillNo"), lrNo: v("lrNo"), lrDate: v("lrDate") }), {
            success: "Dispatched; the client has been told",
          });
          if (r.ok) onOpenChange(false);
        }}
      >
        <Field label="Transporter" error={errors.transporterId} required className="sm:col-span-2">
          {(id, d) => (
            <Select
              id={id}
              value={transporterId}
              aria-describedby={d}
              onChange={(e) => {
                setTransporterId(e.target.value);
                const t = transporters.find((x) => x.id === e.target.value);
                if (t?.defaultVehicleNo) setVehicleNo(t.defaultVehicleNo);
              }}
            >
              {transporters.length === 0 ? <option value="">Add a transporter first</option> : null}
              {transporters.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Vehicle number" error={errors.vehicleNo} required>
          {(id, d) => <Input id={id} value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value.toUpperCase())} aria-describedby={d} />}
        </Field>
        <TextField label="E-way bill number" name="eWayBillNo" errors={errors} inputMode="numeric" />
        <TextField label="LR number" name="lrNo" errors={errors} />
        <TextField label="LR date" name="lrDate" type="date" defaultValue={today} errors={errors} />
      </form>
    </Dialog>
  );
}

export function PaymentDialog<I>({
  open,
  onOpenChange,
  invoiceNumber,
  amount,
  build,
  fn,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  invoiceNumber: string;
  amount: string;
  build: (reference: string, note?: string) => I;
  fn: (input: I) => Promise<ActionResult<unknown>>;
}) {
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const { run, pending, errors } = useAction(fn);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Tell the bakery you've paid ${invoiceNumber}`}
      description={`Pay ${amount} by bank transfer as usual, then share the reference here. The bakery confirms it once it reaches their account.`}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            pending={pending}
            onClick={async () => {
              const r = await run(build(reference, note || undefined), { success: "Payment reported; the bakery will confirm it" });
              if (r.ok) onOpenChange(false);
            }}
          >
            Report payment
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="UTR or payment reference" error={errors.reference} required>
          {(id, d) => <Input id={id} value={reference} onChange={(e) => setReference(e.target.value)} aria-describedby={d} placeholder="UTR428817736521" autoFocus />}
        </Field>
        <Field label="Note" hint="Optional.">
          {(id, d) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={d} rows={2} maxLength={300} />}
        </Field>
      </div>
    </Dialog>
  );
}
