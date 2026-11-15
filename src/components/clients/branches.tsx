"use client";
import { MapPin, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import type { ActionResult } from "@/server/action";
import { INDIAN_STATES, oneLineAddress } from "@/server/services/address";

export interface BranchRow {
  id: string;
  code: string;
  name: string;
  isPrimary: boolean;
  isActive: boolean;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  gstin: string | null;
  contactName: string | null;
  contactPhone: string | null;
  poCount: number;
}

type BranchInput = {
  clientId: string;
  id?: string;
  code: string;
  name: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district?: string;
  stateCode: string;
  pincode: string;
  gstin?: string;
  contactName?: string;
  contactPhone?: string;
};

export function BranchesManager({
  clientId,
  branches,
  save,
  setActive,
  makePrimary,
  remove,
}: {
  clientId: string;
  branches: BranchRow[];
  save: (i: BranchInput) => Promise<ActionResult<unknown>>;
  setActive: (i: { branchId: string; active: boolean }) => Promise<ActionResult<unknown>>;
  makePrimary?: (i: { branchId: string }) => Promise<ActionResult<unknown>>;
  remove?: (i: { branchId: string }) => Promise<ActionResult<unknown>>;
}) {
  const [editing, setEditing] = useState<BranchRow | "new" | null>(null);
  const toggle = useAction(setActive);
  const primary = useAction(makePrimary ?? (async () => ({ ok: true as const, data: null })));
  const del = useAction(remove ?? (async () => ({ ok: true as const, data: null })));
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[13.5px] text-ink-3">Each branch receives its own purchase order and tax invoice. A branch can have its own GSTIN.</p>
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" /> Add branch
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {branches.map((b) => (
          <div key={b.id} className={cn("rounded-lg border bg-paper p-5", b.isActive ? "border-line" : "border-dashed border-line-strong opacity-70")}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-[15px] font-semibold">
                  {b.name}
                  <span className="rounded bg-flour px-1.5 py-0.5 text-[12px] text-ink-2">{b.code}</span>
                </p>
                <p className="mt-0.5 text-[12.5px] text-ink-3">
                  {b.isPrimary ? "Primary branch" : "Branch"}
                  {!b.isActive ? ", inactive" : ""}
                  {b.poCount ? `, ${b.poCount} purchase orders` : ""}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setEditing(b)}>
                Edit
              </Button>
            </div>
            <p className="mt-3 flex items-start gap-2 text-[13.5px] text-ink-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-ink-4" />
              {b.addressLine1 ? oneLineAddress(b) : <span className="text-ink-4">Address not set. Add it before ordering for this branch.</span>}
            </p>
            <p className="mt-1.5 text-[13px] text-ink-3">
              {b.gstin ? `GSTIN ${b.gstin}` : "Uses the company GSTIN"}
              {b.contactName ? `. ${b.contactName}${b.contactPhone ? `, ${b.contactPhone}` : ""}` : ""}
            </p>
            {!b.isPrimary ? (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                <Button
                  size="sm"
                  variant="ghost"
                  pending={toggle.pending}
                  onClick={() => toggle.run({ branchId: b.id, active: !b.isActive }, { success: b.isActive ? "Branch deactivated" : "Branch reactivated" })}
                >
                  {b.isActive ? "Deactivate" : "Reactivate"}
                </Button>
                {makePrimary && b.isActive ? (
                  <Button size="sm" variant="ghost" pending={primary.pending} onClick={() => primary.run({ branchId: b.id }, { success: `${b.name} is now the primary branch` })}>
                    Make primary
                  </Button>
                ) : null}
                {remove && b.poCount === 0 ? (
                  <Button size="sm" variant="ghost" className="ml-auto text-brick hover:bg-brick-50 hover:text-brick" pending={del.pending} onClick={() => del.run({ branchId: b.id }, { success: "Branch deleted" })}>
                    Delete
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <BranchDialog clientId={clientId} branch={editing === "new" ? null : editing} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} save={save} />
    </>
  );
}

function BranchDialog({
  clientId,
  branch,
  open,
  onOpenChange,
  save,
}: {
  clientId: string;
  branch: BranchRow | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  save: (i: BranchInput) => Promise<ActionResult<unknown>>;
}) {
  const { run, pending, errors } = useAction(save);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const r = await run(
      {
        clientId,
        id: branch?.id,
        code: v("code"),
        name: v("name"),
        addressLine1: v("addressLine1"),
        addressLine2: v("addressLine2") || undefined,
        city: v("city"),
        district: v("district") || undefined,
        stateCode: v("stateCode"),
        pincode: v("pincode"),
        gstin: v("gstin") || undefined,
        contactName: v("contactName") || undefined,
        contactPhone: v("contactPhone") || undefined,
      },
      { success: branch ? "Branch updated" : "Branch added" },
    );
    if (r.ok) onOpenChange(false);
  }
  const d = (k: keyof BranchRow) => (branch?.[k] as string | null | undefined) ?? "";
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={branch ? `Edit ${branch.name}` : "Add a branch"}
      description="Deliveries, purchase orders and invoices use this address. A GSTIN from another state switches the branch to IGST."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="branch-form" pending={pending}>
            {branch ? "Save branch" : "Add branch"}
          </Button>
        </>
      }
    >
      <form id="branch-form" key={branch?.id ?? "new"} onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-3" noValidate>
        <TextField label="Branch name" name="name" defaultValue={d("name")} required errors={errors} className="sm:col-span-2" />
        <TextField label="Code" name="code" defaultValue={d("code")} required maxLength={6} className="uppercase" errors={errors} hint="2–6 letters, printed on POs" />
        <TextField label="Address line 1" name="addressLine1" defaultValue={d("addressLine1")} required errors={errors} className="sm:col-span-3" />
        <TextField label="Address line 2" name="addressLine2" defaultValue={d("addressLine2")} errors={errors} className="sm:col-span-3" />
        <TextField label="City" name="city" defaultValue={d("city")} required errors={errors} />
        <TextField label="District" name="district" defaultValue={d("district")} errors={errors} />
        <TextField label="PIN code" name="pincode" defaultValue={d("pincode")} inputMode="numeric" maxLength={6} required errors={errors} />
        <Field label="State" required error={errors.stateCode}>
          {(id, desc) => (
            <Select id={id} name="stateCode" defaultValue={branch?.stateCode ?? "29"} aria-describedby={desc}>
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <TextField label="Branch GSTIN" name="gstin" defaultValue={d("gstin")} maxLength={15} className="uppercase sm:col-span-2" errors={errors} hint="Optional; leave empty to use the company GSTIN." />
        <TextField label="Contact person" name="contactName" defaultValue={d("contactName")} errors={errors} />
        <TextField label="Contact number" name="contactPhone" defaultValue={d("contactPhone")} errors={errors} />
      </form>
    </Dialog>
  );
}
