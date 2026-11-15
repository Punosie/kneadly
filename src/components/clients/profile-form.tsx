"use client";
import { Button } from "@/components/ui/button";
import { Field, Select, TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import type { ActionResult } from "@/server/action";
import { INDIAN_STATES } from "@/server/services/address";

export interface ProfileValues {
  clientId: string;
  legalName: string;
  displayName: string;
  primaryContactName: string;
  primaryContactPhone: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  district: string | null;
  stateCode: string | null;
  pincode: string | null;
  gstin: string | null;
  pan: string | null;
  bankAccountNo: string | null;
  bankAccountName: string | null;
  bankName: string | null;
  bankBranchName: string | null;
  bankIfsc: string | null;
}

type ProfileInput = {
  clientId: string;
  legalName: string;
  displayName: string;
  primaryContactName: string;
  primaryContactPhone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district?: string;
  stateCode: string;
  pincode: string;
  gstin?: string;
  pan?: string;
  bankAccountNo: string;
  bankAccountName: string;
  bankName: string;
  bankBranchName: string;
  bankIfsc: string;
};

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-4 border-t border-line pt-5 first:border-0 first:pt-0 sm:grid-cols-2">
      <legend className="mb-1 text-[14px] font-semibold sm:col-span-2">{title}</legend>
      {children}
    </fieldset>
  );
}

export function ProfileForm({
  values,
  fn,
  submitLabel = "Save changes",
  onSaved,
}: {
  values: ProfileValues;
  fn: (input: ProfileInput) => Promise<ActionResult<unknown>>;
  submitLabel?: string;
  onSaved?: () => void;
}) {
  const { run, pending, errors } = useAction(fn);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const r = await run(
      {
        clientId: values.clientId,
        legalName: v("legalName"),
        displayName: v("displayName"),
        primaryContactName: v("primaryContactName"),
        primaryContactPhone: v("primaryContactPhone"),
        addressLine1: v("addressLine1"),
        addressLine2: v("addressLine2") || undefined,
        city: v("city"),
        district: v("district") || undefined,
        stateCode: v("stateCode"),
        pincode: v("pincode"),
        gstin: v("gstin") || undefined,
        pan: v("pan") || undefined,
        bankAccountNo: v("bankAccountNo"),
        bankAccountName: v("bankAccountName"),
        bankName: v("bankName"),
        bankBranchName: v("bankBranchName"),
        bankIfsc: v("bankIfsc"),
      },
      { success: "Saved" },
    );
    if (r.ok) onSaved?.();
  }
  const d = (k: keyof ProfileValues) => values[k] ?? "";
  return (
    <form onSubmit={onSubmit} className="grid gap-6" noValidate>
      <Group title="Company">
        <TextField label="Legal name" name="legalName" defaultValue={d("legalName")} required errors={errors} />
        <TextField label="Short name" name="displayName" defaultValue={d("displayName")} required errors={errors} />
        <TextField label="Primary contact" name="primaryContactName" defaultValue={d("primaryContactName")} required errors={errors} />
        <TextField label="Contact number" name="primaryContactPhone" defaultValue={d("primaryContactPhone")} required errors={errors} />
      </Group>
      <Group title="Registered address">
        <TextField label="Address line 1" name="addressLine1" defaultValue={d("addressLine1")} required errors={errors} className="sm:col-span-2" />
        <TextField label="Address line 2" name="addressLine2" defaultValue={d("addressLine2")} errors={errors} className="sm:col-span-2" />
        <TextField label="City" name="city" defaultValue={d("city")} required errors={errors} />
        <TextField label="District" name="district" defaultValue={d("district")} errors={errors} />
        <Field label="State" required error={errors.stateCode}>
          {(id, desc) => (
            <Select id={id} name="stateCode" defaultValue={values.stateCode ?? "29"} aria-describedby={desc}>
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <TextField label="PIN code" name="pincode" defaultValue={d("pincode")} inputMode="numeric" maxLength={6} required errors={errors} />
      </Group>
      <Group title="Tax">
        <TextField label="GSTIN" name="gstin" defaultValue={d("gstin")} maxLength={15} className="uppercase" errors={errors} hint="Optional. Must match the state above." />
        <TextField label="PAN" name="pan" defaultValue={d("pan")} maxLength={10} className="uppercase" errors={errors} />
      </Group>
      <Group title="Bank">
        <TextField label="Account number" name="bankAccountNo" defaultValue={d("bankAccountNo")} required errors={errors} />
        <TextField label="Account name" name="bankAccountName" defaultValue={d("bankAccountName")} required errors={errors} />
        <TextField label="Bank name" name="bankName" defaultValue={d("bankName")} required errors={errors} />
        <TextField label="Branch name" name="bankBranchName" defaultValue={d("bankBranchName")} required errors={errors} />
        <TextField label="IFSC" name="bankIfsc" defaultValue={d("bankIfsc")} maxLength={11} className="uppercase" required errors={errors} />
      </Group>
      <div className="flex justify-end border-t border-line pt-5">
        <Button type="submit" pending={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
