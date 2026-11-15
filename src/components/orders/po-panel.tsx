"use client";
/* eslint-disable @next/next/no-img-element */
import { CheckCircle2, Download, FileText, MapPin, PencilLine, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { LifecycleTrack } from "@/components/ui/lifecycle";
import { DelayFlag, InvoiceChip, StatusChip } from "@/components/ui/status";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import { computeLine, formatRate, sumTaxes } from "@/server/domain/gst";
import { formatPaise, formatRupees } from "@/server/domain/money";
import { dbDateToYmd, formatDay, formatDateTime } from "@/server/domain/dates";
import { label, nextStepForClient, type POStatus } from "@/server/domain/status";
import * as admin from "@/app/admin/actions";
import * as portal from "@/app/portal/actions";
import { DelayDialog, DispatchDialog, PaymentDialog, ReasonDialog } from "./dialogs";
import type { DetailPo, Role, TransporterOption } from "./types";

type DialogKind = null | "reject" | "cancel" | "delay" | "dispatch" | "pay";

export function PoPanel({
  po,
  role,
  gateOpen,
  gateUnpaid,
  transporters,
  today,
  tomorrow,
}: {
  po: DetailPo;
  role: Role;
  gateOpen: boolean;
  gateUnpaid: number;
  transporters: TransporterOption[];
  today: string;
  tomorrow: string;
}) {
  const status = po.status as POStatus;
  const isAdmin = role === "ADMIN";
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [revising, setRevising] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");

  const accept = useAction(admin.acceptPo);
  const prepare = useAction(admin.preparePo);
  const confirm = useAction(admin.confirmPayment);
  const deliver = useAction(admin.deliverPo);
  const clearDelay = useAction(admin.clearDelay);
  const revise = useAction(admin.revisePo);
  const receipt = useAction(portal.confirmReceipt);

  const open = !["COMPLETED", "REJECTED", "CANCELLED", "DELIVERED"].includes(status);
  const showOriginal = po.revision > 0;

  function startRevise() {
    setQty(Object.fromEntries(po.lines.map((l) => [l.id, String(l.effectiveQty)])));
    setNote("");
    setRevising(true);
  }

  // Live totals while revising, using the same GST rules as the server.
  const draft = useMemo(() => {
    if (!revising) return null;
    const lines = po.lines.map((l) => {
      const n = Number(qty[l.id]);
      const valid = qty[l.id] !== "" && Number.isInteger(n) && n >= 0 && n <= l.orderedQty;
      return { id: l.id, valid, qty: valid ? n : 0, tax: computeLine(valid ? n : 0, l.ratePaise, l.gstRateBps, po.interState) };
    });
    return { lines, totals: sumTaxes(lines.map((l) => l.tax)), allValid: lines.every((l) => l.valid), allZero: lines.every((l) => l.qty === 0) };
  }, [revising, qty, po.lines, po.interState]);

  async function saveRevision() {
    if (!draft) return;
    const r = await revise.run(
      { poId: po.id, note, lines: draft.lines.map((l) => ({ lineId: l.id, approvedQty: l.qty })) },
      { success: status === "PENDING" ? "Confirmed with changes; the client has been told" : "Revision saved; the client has been told" },
    );
    if (r.ok) setRevising(false);
  }

  const delivery = po.delayedUntil ? dbDateToYmd(po.delayedUntil) : null;
  const ship = po.shippingSnapshot as unknown as { addressLines: string[]; gstin: string | null; contactName: string | null; contactPhone: string | null };
  const totals = draft?.totals ?? { taxablePaise: po.taxablePaise, cgstPaise: po.cgstPaise, sgstPaise: po.sgstPaise, igstPaise: po.igstPaise, totalPaise: po.totalPaise };

  return (
    <div className="rounded-lg border border-line bg-paper">
      {/* Head */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-6 pt-5 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-[24px] leading-tight">{po.branch.name}</h2>
            <span className="rounded bg-flour px-1.5 py-0.5 text-[12px] font-semibold text-ink-2">{po.branch.code}</span>
            <StatusChip status={status} label={label(status)} />
            {po.isDelayed && delivery ? <DelayFlag until={formatDay(delivery)} /> : null}
            {po.interState ? <span className="rounded-full bg-cobalt-50 px-2.5 py-0.5 text-[12.5px] text-cobalt-700">IGST, inter-state</span> : null}
          </div>
          <p className="mt-1 text-[13px] text-ink-3 tnum">
            {po.displayNumber}
            {po.invoice ? `, invoice ${po.invoice.number}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong px-3 text-[13px] hover:border-cobalt-500 hover:text-cobalt-700" href={`/api/docs/po/${po.id}`} target="_blank" rel="noreferrer">
            <FileText className="size-4" /> {showOriginal ? `PO R${po.revision}` : "Purchase order"}
          </a>
          {showOriginal ? (
            <a className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-3 hover:text-cobalt-700" href={`/api/docs/po/${po.id}?version=original`} target="_blank" rel="noreferrer">
              Original PO
            </a>
          ) : null}
          {po.invoice ? (
            <a className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong px-3 text-[13px] hover:border-cobalt-500 hover:text-cobalt-700" href={`/api/docs/invoice/${po.invoice.id}`} target="_blank" rel="noreferrer">
              <Download className="size-4" /> Invoice
            </a>
          ) : null}
        </div>
      </div>

      <div className="px-6 pt-5 pb-2">
        <LifecycleTrack status={status} />
      </div>

      {/* What happens next */}
      <NextStep
        po={po}
        status={status}
        isAdmin={isAdmin}
        gateOpen={gateOpen}
        gateUnpaid={gateUnpaid}
        revising={revising}
        busy={accept.pending || prepare.pending || confirm.pending || deliver.pending || receipt.pending}
        onAccept={() => accept.run({ poId: po.id }, { success: "Accepted in full; the client has been told" })}
        onRevise={startRevise}
        onReject={() => setDialog("reject")}
        onPrepare={() => prepare.run({ poId: po.id }, { success: (d) => `Invoice ${d.invoiceNumber} issued` })}
        onConfirmPaid={() => po.invoice && confirm.run({ invoiceId: po.invoice.id }, { success: "Payment confirmed" })}
        onDispatch={() => setDialog("dispatch")}
        onDeliver={() => deliver.run({ poId: po.id }, { success: "Marked delivered" })}
        onPay={() => setDialog("pay")}
        onReceive={() => receipt.run({ poId: po.id }, { success: "Thanks, this branch order is complete" })}
      />

      {/* Lines */}
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th className="!pl-6">Product</th>
              <th>HSN</th>
              <th className="num">Rate</th>
              <th className="num">Ordered</th>
              <th className="num">{revising ? "Confirm" : "Confirmed"}</th>
              <th className="num">Taxable</th>
              <th className="num">GST</th>
              <th className="num !pr-6">Total</th>
            </tr>
          </thead>
          <tbody>
            {po.lines.map((l, i) => {
              const d = draft?.lines[i];
              const tax = d?.tax ?? l.tax;
              const confirmedQty = d ? d.qty : status === "PENDING" ? null : l.effectiveQty;
              const changed = confirmedQty !== null && confirmedQty !== l.orderedQty;
              return (
                <tr key={l.id}>
                  <td className="!pl-6">
                    <div className="flex items-center gap-3">
                      {l.product.imagePath ? (
                        <img src={l.product.imagePath} alt="" className="size-10 shrink-0 rounded-md object-cover" />
                      ) : (
                        <span className="size-10 shrink-0 rounded-md bg-flour" />
                      )}
                      <div className="min-w-[180px]">
                        <p className="font-medium">{l.clientItemName ?? l.productName}</p>
                        <p className="text-[12.5px] text-ink-3">
                          {l.clientSku ?? l.productCode}
                          {l.clientItemName ? `, ${l.productName}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="text-ink-3">{l.hsn}</td>
                  <td className="num">{formatPaise(l.ratePaise)}</td>
                  <td className="num">{l.orderedQty}</td>
                  <td className="num">
                    {revising ? (
                      <Input
                        aria-label={`Confirmed quantity for ${l.productName}`}
                        inputMode="numeric"
                        value={qty[l.id] ?? ""}
                        onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value.replace(/[^\d]/g, "") }))}
                        aria-invalid={d && !d.valid ? true : undefined}
                        className={cn("ml-auto h-9 w-20 text-right tnum", d && d.qty !== l.orderedQty && "border-butter bg-butter-100")}
                      />
                    ) : confirmedQty === null ? (
                      <span className="text-ink-4">Awaiting</span>
                    ) : (
                      <span className={cn(changed && "rounded bg-butter-100 px-1.5 font-semibold text-butter-800")}>{confirmedQty}</span>
                    )}
                  </td>
                  <td className="num">{formatPaise(tax.taxablePaise)}</td>
                  <td className="num text-ink-3">
                    {formatPaise(tax.cgstPaise + tax.sgstPaise + tax.igstPaise)}
                    <span className="ml-1 text-[11.5px]">({formatRate(l.gstRateBps)})</span>
                  </td>
                  <td className="num !pr-6 font-medium">{formatPaise(tax.totalPaise)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {revising ? (
        <div className="border-t border-line bg-butter-100/40 px-6 py-4">
          <label className="text-[13px] font-medium text-ink-2" htmlFor={`note-${po.id}`}>
            Reason for the change (shown to the client)
          </label>
          <Textarea id={`note-${po.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1.5" placeholder="For example: only 60 egg puffs possible tomorrow, agreed with Umapathy on call." />
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {draft && !draft.allValid ? <span className="mr-auto text-[13px] text-brick">Each quantity must be a whole number from 0 up to what was ordered.</span> : null}
            {draft?.allZero ? <span className="mr-auto text-[13px] text-brick">Every line is 0. Reject the branch order instead.</span> : null}
            <Button variant="ghost" onClick={() => setRevising(false)}>
              Discard changes
            </Button>
            <Button pending={revise.pending} disabled={!draft?.allValid || draft.allZero} onClick={saveRevision}>
              {status === "PENDING" ? "Confirm with these quantities" : "Save revision"}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Footer: totals + address + secondary actions */}
      <div className="grid gap-6 border-t border-line px-6 py-5 md:grid-cols-[1fr_auto]">
        <div className="grid gap-4 text-[13.5px] sm:grid-cols-2">
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-[12.5px] text-ink-3">
              <MapPin className="size-3.5" /> Ships to
            </p>
            <p className="text-ink-2">{ship.addressLines.join(", ")}</p>
            <p className="mt-1 text-ink-3">
              {[ship.contactName, ship.contactPhone].filter(Boolean).join(", ")}
              {ship.gstin ? `. GSTIN ${ship.gstin}` : ""}
            </p>
          </div>
          <div className="space-y-2">
            {po.revisionNote ? (
              <p className="rounded-md bg-butter-100/70 px-3 py-2 text-ink-2">
                <span className="font-semibold">Revision R{po.revision}:</span> {po.revisionNote}
              </p>
            ) : null}
            {po.isDelayed && po.delayReason ? <p className="rounded-md bg-clay-50 px-3 py-2 text-clay">{po.delayReason}</p> : null}
            {po.rejectReason ? <p className="rounded-md bg-brick-50 px-3 py-2 text-brick">Rejected: {po.rejectReason}</p> : null}
            {po.cancelReason ? (
              <p className="rounded-md bg-flour px-3 py-2 text-ink-2">
                Cancelled by {po.cancelledBy === "ADMIN" ? "the bakery" : "the client"}: {po.cancelReason}
              </p>
            ) : null}
            {po.dispatch ? (
              <p className="flex items-start gap-2 text-ink-2">
                <Truck className="mt-0.5 size-4 shrink-0 text-ink-3" />
                <span>
                  {po.dispatch.transporter.name}, vehicle {po.dispatch.vehicleNo}
                  {po.dispatch.eWayBillNo ? `, e-way bill ${po.dispatch.eWayBillNo}` : ""}
                  {po.dispatch.lrNo ? `, LR ${po.dispatch.lrNo}` : ""}. Left {formatDateTime(po.dispatch.dispatchedAt)}.
                </span>
              </p>
            ) : null}
            {po.invoice ? (
              <p className="flex flex-wrap items-center gap-2 text-ink-2">
                Invoice {po.invoice.number} <InvoiceChip status={po.invoice.status} />
                {po.invoice.paymentRef ? <span className="text-ink-3">Ref {po.invoice.paymentRef}</span> : null}
              </p>
            ) : null}
            {po.clientRemark ? <p className="text-ink-2">Client remark: {po.clientRemark}</p> : null}
          </div>
        </div>
        <dl className="min-w-[240px] space-y-1.5 text-[13.5px] tnum">
          <div className="flex justify-between gap-8">
            <dt className="text-ink-3">Taxable</dt>
            <dd>{formatRupees(totals.taxablePaise)}</dd>
          </div>
          {po.interState ? (
            <div className="flex justify-between gap-8">
              <dt className="text-ink-3">IGST</dt>
              <dd>{formatRupees(totals.igstPaise)}</dd>
            </div>
          ) : (
            <div className="flex justify-between gap-8">
              <dt className="text-ink-3">CGST + SGST</dt>
              <dd>{formatRupees(totals.cgstPaise + totals.sgstPaise)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-8 border-t border-line pt-1.5 text-[16px] font-semibold">
            <dt>Total</dt>
            <dd>{formatRupees(totals.totalPaise)}</dd>
          </div>
          {po.revision > 0 ? (
            <div className="flex justify-between gap-8 text-[12.5px] text-ink-3">
              <dt>As ordered</dt>
              <dd className="line-through">{formatRupees(po.orderedTotalPaise)}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      {open && !revising ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-6 py-3">
          {isAdmin && po.isDelayed ? (
            <Button variant="ghost" size="sm" pending={clearDelay.pending} onClick={() => clearDelay.run({ poId: po.id }, { success: "Back on schedule" })}>
              Clear delay
            </Button>
          ) : null}
          {isAdmin ? (
            <Button variant="ghost" size="sm" onClick={() => setDialog("delay")}>
              {po.isDelayed ? "Change delay" : "Mark delayed"}
            </Button>
          ) : null}
          {isAdmin || status === "PENDING" ? (
            <Button variant="ghost" size="sm" className="ml-auto text-brick hover:bg-brick-50 hover:text-brick" onClick={() => setDialog("cancel")}>
              Cancel this branch order
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Dialogs */}
      <ReasonDialog
        open={dialog === "reject"}
        onOpenChange={(o) => setDialog(o ? "reject" : null)}
        title={`Reject ${po.branch.name}'s order?`}
        description="Use this when you can't fulfil any of it. To supply part of it, confirm with changed quantities instead."
        label="Reason"
        confirmLabel="Reject branch order"
        danger
        build={(reason) => ({ poId: po.id, reason })}
        fn={admin.rejectPo}
        success="Rejected; the client has been told"
      />
      <ReasonDialog
        open={dialog === "cancel"}
        onOpenChange={(o) => setDialog(o ? "cancel" : null)}
        title={`Cancel ${po.branch.name}'s order?`}
        description={
          po.invoice?.status === "PAID"
            ? "This invoice is already paid. Cancelling voids it; settle the refund outside the app."
            : po.invoice
              ? `Invoice ${po.invoice.number} will be voided.`
              : "This can't be undone."
        }
        label="Reason"
        confirmLabel="Cancel branch order"
        danger
        build={(reason) => ({ poId: po.id, reason })}
        fn={isAdmin ? admin.cancelPo : portal.cancelPo}
        success="Cancelled"
      />
      {isAdmin ? (
        <>
          <DelayDialog
            open={dialog === "delay"}
            onOpenChange={(o) => setDialog(o ? "delay" : null)}
            title={`Delay ${po.branch.name}'s delivery`}
            minDate={today}
            defaultDate={tomorrow}
            build={(reason, until) => ({ poId: po.id, reason, until })}
            fn={admin.delayPo}
          />
          <DispatchDialog
            open={dialog === "dispatch"}
            onOpenChange={(o) => setDialog(o ? "dispatch" : null)}
            branchName={po.branch.name}
            transporters={transporters}
            today={today}
            build={(v) => ({ poId: po.id, ...v })}
            fn={admin.dispatchPo}
          />
        </>
      ) : po.invoice ? (
        <PaymentDialog
          open={dialog === "pay"}
          onOpenChange={(o) => setDialog(o ? "pay" : null)}
          invoiceNumber={po.invoice.number}
          amount={formatRupees(po.invoice.totalPaise)}
          build={(reference, note) => ({ invoiceId: po.invoice!.id, reference, note })}
          fn={portal.reportPayment}
        />
      ) : null}
    </div>
  );
}

function NextStep(props: {
  po: DetailPo;
  status: POStatus;
  isAdmin: boolean;
  gateOpen: boolean;
  gateUnpaid: number;
  revising: boolean;
  busy: boolean;
  onAccept: () => void;
  onRevise: () => void;
  onReject: () => void;
  onPrepare: () => void;
  onConfirmPaid: () => void;
  onDispatch: () => void;
  onDeliver: () => void;
  onPay: () => void;
  onReceive: () => void;
}) {
  const { po, status, isAdmin, revising, busy } = props;
  if (revising) return null;
  const inv = po.invoice;
  let text: React.ReactNode = null;
  let actions: React.ReactNode = null;

  if (isAdmin) {
    switch (status) {
      case "PENDING":
        text = "New branch order. Accept it in full, confirm it with changed quantities, or reject it.";
        actions = (
          <>
            <Button variant="ghost" onClick={props.onReject}>
              Reject
            </Button>
            <Button variant="secondary" onClick={props.onRevise}>
              <PencilLine className="size-4" /> Change quantities
            </Button>
            <Button pending={busy} onClick={props.onAccept}>
              Accept in full
            </Button>
          </>
        );
        break;
      case "PREPARING":
        text = "In the kitchen. When it's baked and packed, mark it prepared to issue the tax invoice.";
        actions = (
          <>
            <Button variant="secondary" onClick={props.onRevise}>
              <PencilLine className="size-4" /> Change quantities
            </Button>
            <Button pending={busy} onClick={props.onPrepare}>
              Mark prepared and issue invoice
            </Button>
          </>
        );
        break;
      case "PREPARED":
        text =
          inv?.status === "PAYMENT_REPORTED" ? (
            <>
              The client reported paying {inv ? formatRupees(inv.totalPaise) : ""} (reference <b>{inv.paymentRef}</b>). Confirm once it reaches the bank.
            </>
          ) : (
            `Invoice ${inv?.number ?? ""} is waiting for payment.`
          );
        actions = (
          <Button pending={busy} variant={inv?.status === "PAYMENT_REPORTED" ? "butter" : "secondary"} onClick={props.onConfirmPaid}>
            <CheckCircle2 className="size-4" /> {inv?.status === "PAYMENT_REPORTED" ? "Confirm payment received" : "Mark paid"}
          </Button>
        );
        break;
      case "PAID":
        text = props.gateOpen
          ? "Paid. Every invoice in this order is paid, so it can leave the bakery."
          : `Paid. Dispatch opens once all branch invoices in this order are paid (${props.gateUnpaid} still unpaid).`;
        actions = (
          <Button disabled={!props.gateOpen} onClick={props.onDispatch}>
            <Truck className="size-4" /> Dispatch
          </Button>
        );
        break;
      case "DISPATCHED":
        text = "On the road.";
        actions = (
          <Button pending={busy} onClick={props.onDeliver}>
            Mark delivered
          </Button>
        );
        break;
      case "DELIVERED":
        text = "Delivered. Waiting for the client to confirm receipt.";
        break;
      case "COMPLETED":
        text = "The client confirmed receipt. Nothing left to do.";
        break;
      default:
        return null;
    }
  } else {
    text = nextStepForClient(status);
    if (status === "PREPARED" && inv) {
      if (inv.status === "UNPAID") {
        text = `Invoice ${inv.number} for ${formatRupees(inv.totalPaise)} is ready. Pay by bank transfer, then let the bakery know.`;
        actions = (
          <Button variant="butter" onClick={props.onPay}>
            I&apos;ve paid this invoice
          </Button>
        );
      } else if (inv.status === "PAYMENT_REPORTED") {
        text = `You reported payment (reference ${inv.paymentRef}). The bakery will confirm it shortly.`;
        actions = (
          <Button variant="ghost" onClick={props.onPay}>
            Update reference
          </Button>
        );
      }
    }
    if (status === "PAID" && !props.gateOpen) {
      text = `Paid, thank you. Dispatch starts once all invoices in this order are paid (${props.gateUnpaid} still unpaid).`;
    }
    if (status === "DELIVERED") {
      actions = (
        <Button pending={busy} onClick={props.onReceive}>
          <CheckCircle2 className="size-4" /> Confirm we received it
        </Button>
      );
    }
  }
  if (!text && !actions) return null;
  return (
    <div className="mx-6 my-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-cobalt-100 bg-cobalt-50/60 px-4 py-3">
      <p className="max-w-[70ch] text-[14px] text-ink-2">{text}</p>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
