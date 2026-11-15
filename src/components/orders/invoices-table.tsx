"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { InvoiceChip } from "@/components/ui/status";
import { useAction } from "@/lib/use-action";
import { dbDateToYmd, formatDay, formatDateTime } from "@/server/domain/dates";
import { formatRupees } from "@/server/domain/money";
import type { listInvoices } from "@/server/queries/orders";
import * as admin from "@/app/admin/actions";
import * as portal from "@/app/portal/actions";
import { PaymentDialog } from "./dialogs";

type Row = Awaited<ReturnType<typeof listInvoices>>[number];

export function InvoicesTable({ rows, role }: { rows: Row[]; role: "ADMIN" | "CLIENT" }) {
  const [paying, setPaying] = useState<Row | null>(null);
  const confirm = useAction(admin.confirmPayment);
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-paper">
        <EmptyState title="No invoices here" body="Invoices are issued when the bakery marks a branch order prepared." />
      </div>
    );
  }
  const orderBase = role === "ADMIN" ? "/admin/orders" : "/portal/orders";
  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-line bg-paper">
        <table className="table">
          <thead>
            <tr>
              <th className="!pl-5">Invoice</th>
              {role === "ADMIN" ? <th>Client</th> : null}
              <th>Branch</th>
              <th>Order</th>
              <th>Delivery</th>
              <th className="num">Amount</th>
              <th>Status</th>
              <th className="!pr-5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id}>
                <td className="!pl-5">
                  <span className="font-semibold whitespace-nowrap tnum">{i.number}</span>
                  <span className="block text-[12.5px] whitespace-nowrap text-ink-3">Issued {formatDateTime(i.issuedAt)}</span>
                </td>
                {role === "ADMIN" ? <td className="font-medium">{i.po.order.client.displayName}</td> : null}
                <td>
                  {i.po.branch.name} <span className="text-[12px] text-ink-3">({i.po.branch.code})</span>
                </td>
                <td>
                  <Link href={`${orderBase}/${i.po.order.id}`} className="whitespace-nowrap text-cobalt-700 hover:underline tnum">
                    {i.po.order.number}
                  </Link>
                </td>
                <td className="whitespace-nowrap">{formatDay(dbDateToYmd(i.po.order.deliveryDate))}</td>
                <td className="num font-medium">{formatRupees(i.totalPaise)}</td>
                <td>
                  <InvoiceChip status={i.status} />
                  {i.paymentRef ? <span className="mt-1 block text-[12px] text-ink-3">Ref {i.paymentRef}</span> : null}
                </td>
                <td className="!pr-5 text-right whitespace-nowrap">
                  <a href={`/api/docs/invoice/${i.id}`} target="_blank" rel="noreferrer" className="mr-2 text-[13px] text-cobalt-700 hover:underline">
                    PDF
                  </a>
                  {role === "ADMIN" && (i.status === "UNPAID" || i.status === "PAYMENT_REPORTED") && i.po.status === "PREPARED" ? (
                    <Button
                      size="sm"
                      variant={i.status === "PAYMENT_REPORTED" ? "butter" : "secondary"}
                      pending={confirm.pending}
                      onClick={() => confirm.run({ invoiceId: i.id }, { success: `${i.number} marked paid` })}
                    >
                      {i.status === "PAYMENT_REPORTED" ? "Confirm payment" : "Mark paid"}
                    </Button>
                  ) : null}
                  {role === "CLIENT" && (i.status === "UNPAID" || i.status === "PAYMENT_REPORTED") ? (
                    <Button size="sm" variant={i.status === "UNPAID" ? "butter" : "ghost"} onClick={() => setPaying(i)}>
                      {i.status === "UNPAID" ? "I've paid" : "Update reference"}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {role === "CLIENT" && paying ? (
        <PaymentDialog
          open
          onOpenChange={(o) => !o && setPaying(null)}
          invoiceNumber={paying.number}
          amount={formatRupees(paying.totalPaise)}
          build={(reference, note) => ({ invoiceId: paying.id, reference, note })}
          fn={portal.reportPayment}
        />
      ) : null}
    </>
  );
}
