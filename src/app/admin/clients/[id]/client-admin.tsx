"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, TextField } from "@/components/ui/field";
import { CopyLink } from "@/components/copy-link";
import { BranchesManager, type BranchRow } from "@/components/clients/branches";
import { ProfileForm, type ProfileValues } from "@/components/clients/profile-form";
import { LogoUpload } from "@/components/clients/logo-upload";
import { ReasonDialog } from "@/components/orders/dialogs";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import { formatPaise, paiseToInput, parseRupeesToPaise } from "@/server/domain/money";
import { formatRate } from "@/server/domain/gst";
import * as admin from "../../actions";

export function ApprovalBar({ clientId, name }: { clientId: string; name: string }) {
  const approve = useAction(admin.approveClient);
  const [declining, setDeclining] = useState(false);
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-butter bg-butter-100/60 px-5 py-4">
      <div>
        <p className="font-semibold">{name} is waiting for approval</p>
        <p className="text-[13.5px] text-ink-2">Check the details below and correct anything before approving. Approval creates their client code and opens ordering.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="danger" onClick={() => setDeclining(true)}>
          Decline
        </Button>
        <Button pending={approve.pending} onClick={() => approve.run({ clientId }, { success: (d) => `Approved. Client code ${d.code}` })}>
          Approve account
        </Button>
      </div>
      <ReasonDialog
        open={declining}
        onOpenChange={setDeclining}
        title={`Decline ${name}?`}
        description="They see this reason when they sign in."
        label="Reason"
        confirmLabel="Decline registration"
        danger
        build={(reason) => ({ clientId, reason })}
        fn={admin.declineClient}
        success="Registration declined"
      />
    </div>
  );
}

export function InviteBar({ clientId, email, expired }: { clientId: string; email: string; expired: boolean }) {
  const { run, pending } = useAction(admin.regenerateInvite);
  const [send, setSend] = useState(true);
  const [result, setResult] = useState<{ link: string; expiresAt: string } | null>(null);
  return (
    <div className="mb-6 rounded-lg border border-line bg-paper px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-semibold">Waiting for the client to register</p>
          <p className="text-[13.5px] text-ink-3">
            Invitation for {email}. {expired ? "The last link has expired." : "The last link is still valid."} Generating a new link cancels the old one.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Checkbox checked={send} onChange={(e) => setSend(e.target.checked)} label="Email it too" />
          <Button variant="secondary" pending={pending} onClick={async () => {
            const r = await run({ clientId, send }, { success: send ? "New link emailed" : "New link created" });
            if (r.ok) setResult(r.data);
          }}>
            Generate new link
          </Button>
        </div>
      </div>
      {result ? <div className="mt-4"><CopyLink link={result.link} expiresAt={result.expiresAt} note="Registration link" /></div> : null}
    </div>
  );
}

export function SuspendToggle({ clientId, suspended }: { clientId: string; suspended: boolean }) {
  const { run, pending } = useAction(admin.setClientSuspended);
  return (
    <Button variant={suspended ? "secondary" : "danger"} pending={pending} onClick={() => run({ clientId, suspended: !suspended }, { success: suspended ? "Ordering reopened" : "Client suspended" })}>
      {suspended ? "Reactivate client" : "Suspend ordering"}
    </Button>
  );
}

export function AdminProfile({ values, logoPath, name }: { values: ProfileValues; logoPath: string | null; name: string }) {
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_260px]">
      <div className="rounded-lg border border-line bg-paper p-6">
        <ProfileForm values={values} fn={admin.saveClientProfile} />
      </div>
      <div className="rounded-lg border border-line bg-paper p-5">
        <p className="mb-3 text-[14px] font-semibold">Logo</p>
        <LogoUpload name={name} src={logoPath} extra={{ clientId: values.clientId }} fn={admin.uploadClientLogo} />
      </div>
    </div>
  );
}

export function AdminBranches({ clientId, branches }: { clientId: string; branches: BranchRow[] }) {
  return (
    <BranchesManager
      clientId={clientId}
      branches={branches}
      save={admin.saveBranch}
      setActive={(i) => admin.setBranchActive({ clientId, ...i })}
      makePrimary={(i) => admin.makePrimaryBranch({ clientId, ...i })}
    />
  );
}

export interface ProductRow {
  id: string;
  code: string;
  name: string;
  category: string;
  imagePath: string | null;
  basePricePaise: number;
  gstRateBps: number;
  status: "ACTIVE" | "INACTIVE";
  mapping: null | { kind: "OFFERED" | "SUGGESTED"; pricePaise: number | null; clientItemName: string | null; clientSku: string | null; requestedAt: string | null };
}

export function ProductList({ clientId, clientName, products }: { clientId: string; clientName: string; products: ProductRow[] }) {
  const [filter, setFilter] = useState<"all" | "OFFERED" | "SUGGESTED" | "none">("all");
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const remove = useAction(admin.removeClientProduct);
  const rows = products.filter((p) =>
    filter === "all" ? true : filter === "none" ? !p.mapping : p.mapping?.kind === filter,
  );
  const offered = products.filter((p) => p.mapping?.kind === "OFFERED").length;
  const suggested = products.filter((p) => p.mapping?.kind === "SUGGESTED").length;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-ink-3">
          {clientName} can order {offered} products. {suggested} more are suggested to them. Only active products can be added.
        </p>
        <Select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="w-[220px]" aria-label="Show">
          <option value="all">All products</option>
          <option value="OFFERED">On their list</option>
          <option value="SUGGESTED">Suggested to them</option>
          <option value="none">Not offered</option>
        </Select>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-paper">
        <table className="table">
          <thead>
            <tr>
              <th className="!pl-5">Product</th>
              <th>For this client</th>
              <th>Their item name / SKU</th>
              <th className="num">Base price</th>
              <th className="num">Their price</th>
              <th className="!pr-5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={cn(p.mapping?.requestedAt && "bg-butter-100/50")}>
                <td className="!pl-5">
                  <span className="flex items-center gap-3">
                    {p.imagePath ? <img src={p.imagePath} alt="" className="size-10 rounded-md object-cover" /> : <span className="size-10 rounded-md bg-flour" />}
                    <span>
                      <span className="block font-medium">{p.name}</span>
                      <span className="block text-[12.5px] text-ink-3">
                        {p.code}, GST {formatRate(p.gstRateBps)}
                        {p.status === "INACTIVE" ? ", inactive" : ""}
                      </span>
                    </span>
                  </span>
                </td>
                <td>
                  {p.mapping?.kind === "OFFERED" ? (
                    <span className="rounded-full bg-leaf-50 px-2.5 py-0.5 text-[12.5px] font-medium text-leaf">On their list</span>
                  ) : p.mapping?.kind === "SUGGESTED" ? (
                    <span className="rounded-full bg-cobalt-50 px-2.5 py-0.5 text-[12.5px] font-medium text-cobalt-700">
                      {p.mapping.requestedAt ? "Suggested, they asked for it" : "Suggested"}
                    </span>
                  ) : (
                    <span className="text-[13px] text-ink-4">Not offered</span>
                  )}
                </td>
                <td className="text-[13px]">
                  {p.mapping?.clientItemName ?? <span className="text-ink-4">Same as ours</span>}
                  {p.mapping?.clientSku ? <span className="block text-[12px] text-ink-3">{p.mapping.clientSku}</span> : null}
                </td>
                <td className="num text-ink-3">{formatPaise(p.basePricePaise)}</td>
                <td className="num font-medium">{p.mapping ? formatPaise(p.mapping.pricePaise ?? p.basePricePaise) : ""}</td>
                <td className="!pr-5 text-right whitespace-nowrap">
                  {p.mapping ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-brick hover:bg-brick-50 hover:text-brick" pending={remove.pending} onClick={() => remove.run({ clientId, productId: p.id }, { success: `${p.name} removed` })}>
                        Remove
                      </Button>
                    </>
                  ) : p.status === "ACTIVE" ? (
                    <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                      Add
                    </Button>
                  ) : (
                    <span className="text-[12.5px] text-ink-4">Inactive</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ClientProductDialog clientId={clientId} product={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function ClientProductDialog({ clientId, product, onClose }: { clientId: string; product: ProductRow | null; onClose: () => void }) {
  const { run, pending, errors, setErrors } = useAction(admin.setClientProduct);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!product) return;
    const fd = new FormData(e.currentTarget);
    const priceText = String(fd.get("price") ?? "").trim();
    const price = priceText ? parseRupeesToPaise(priceText) : null;
    if (priceText && price === null) {
      setErrors({ pricePaise: "Enter an amount like 38.10." });
      return;
    }
    const r = await run(
      {
        clientId,
        productId: product.id,
        kind: String(fd.get("kind")) as "OFFERED" | "SUGGESTED",
        pricePaise: price,
        clientItemName: String(fd.get("clientItemName") ?? "").trim() || null,
        clientSku: String(fd.get("clientSku") ?? "").trim() || null,
      },
      { success: "Saved" },
    );
    if (r.ok) onClose();
  }
  return (
    <Dialog
      open={product !== null}
      onOpenChange={(o) => !o && onClose()}
      title={product ? product.name : ""}
      description="Their price and item name print on their purchase orders and invoices."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="cp-form" pending={pending}>
            Save
          </Button>
        </>
      }
    >
      {product ? (
        <form id="cp-form" key={product.id} onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Show this product as" className="sm:col-span-2">
            {(id) => (
              <Select id={id} name="kind" defaultValue={product.mapping?.kind ?? "OFFERED"}>
                <option value="OFFERED">On their order list</option>
                <option value="SUGGESTED">Suggested (they can ask to add it)</option>
              </Select>
            )}
          </Field>
          <Field label="Their price per unit (₹, before GST)" error={errors.pricePaise} hint={`Leave empty to use the base price, ₹${paiseToInput(product.basePricePaise)}.`}>
            {(id, d) => <Input id={id} name="price" inputMode="decimal" defaultValue={product.mapping?.pricePaise != null ? paiseToInput(product.mapping.pricePaise) : ""} aria-describedby={d} />}
          </Field>
          <TextField label="Their SKU" name="clientSku" defaultValue={product.mapping?.clientSku ?? ""} errors={errors} />
          <TextField label="Their item name" name="clientItemName" defaultValue={product.mapping?.clientItemName ?? ""} errors={errors} className="sm:col-span-2" placeholder={product.name} />
        </form>
      ) : null}
    </Dialog>
  );
}
