"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Select, TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { registerClient } from "../../../(auth)/actions";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-line py-8 md:grid-cols-[220px_1fr]">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {hint ? <p className="mt-1 text-[13px] text-ink-3">{hint}</p> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

export function RegisterForm({
  token,
  maskedEmail,
  primaryBranchName,
  states,
  expiresAt,
}: {
  token: string;
  maskedEmail: string;
  primaryBranchName: string;
  states: Array<{ code: string; name: string }>;
  expiresAt: string;
}) {
  const router = useRouter();
  const { run, pending, errors } = useAction(registerClient);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const r = await run(
      {
        token,
        email: v("email"),
        password: String(fd.get("password") ?? ""),
        confirm: String(fd.get("confirm") ?? ""),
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
        branchSameAsAddress: fd.get("branchSameAsAddress") === "on",
      },
      { success: "Registration sent for approval" },
    );
    if (r.ok) {
      router.replace(r.data.href);
      router.refresh();
    } else {
      const first = Object.keys(r.ok ? {} : (r.fieldErrors ?? {}))[0];
      if (first) document.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    }
  }

  const expires = new Date(expiresAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

  return (
    <form onSubmit={onSubmit} className="mt-8" noValidate>
      <Section title="Sign-in" hint={`Use the email this invitation was sent to (${maskedEmail}).`}>
        <TextField label="Email" name="email" type="email" autoComplete="username" required errors={errors} className="sm:col-span-2" />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters, with a letter and a number." errors={errors} />
        <TextField label="Repeat password" name="confirm" type="password" autoComplete="new-password" required errors={errors} />
      </Section>

      <Section title="Registered address" hint="Printed as the billing address on purchase orders and invoices.">
        <TextField label="Address line 1" name="addressLine1" required errors={errors} className="sm:col-span-2" />
        <TextField label="Address line 2" name="addressLine2" errors={errors} className="sm:col-span-2" />
        <TextField label="City" name="city" required errors={errors} />
        <TextField label="District" name="district" errors={errors} />
        <Field label="State" required error={errors.stateCode}>
          {(id, d) => (
            <Select id={id} name="stateCode" defaultValue="29" aria-describedby={d} aria-invalid={errors.stateCode ? true : undefined}>
              {states.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <TextField label="PIN code" name="pincode" inputMode="numeric" maxLength={6} required errors={errors} />
        <Checkbox
          name="branchSameAsAddress"
          defaultChecked
          className="sm:col-span-2"
          label={`${primaryBranchName} receives deliveries at this address`}
          description="Untick if your primary branch is somewhere else; you can add its address from your profile later."
        />
      </Section>

      <Section title="Tax details" hint="GSTIN is optional. When given, it must belong to the state above.">
        <TextField label="GSTIN" name="gstin" placeholder="29AADCW8308B1ZC" maxLength={15} className="uppercase" errors={errors} />
        <TextField label="PAN" name="pan" placeholder="AADCW8308B" maxLength={10} className="uppercase" errors={errors} />
      </Section>

      <Section title="Bank details" hint="For refunds and payment reconciliation.">
        <TextField label="Account number" name="bankAccountNo" inputMode="numeric" required errors={errors} />
        <TextField label="Account name" name="bankAccountName" required errors={errors} />
        <TextField label="Bank name" name="bankName" required errors={errors} />
        <TextField label="Branch name" name="bankBranchName" required errors={errors} />
        <TextField label="IFSC" name="bankIfsc" placeholder="SBIN0004337" maxLength={11} className="uppercase" required errors={errors} />
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        <p className="text-[13px] text-ink-3">This link works until {expires}.</p>
        <Button type="submit" size="lg" pending={pending}>
          Send for approval
        </Button>
      </div>
    </form>
  );
}
