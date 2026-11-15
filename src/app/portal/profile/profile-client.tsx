"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { BranchesManager, type BranchRow } from "@/components/clients/branches";
import { ProfileForm, type ProfileValues } from "@/components/clients/profile-form";
import { LogoUpload } from "@/components/clients/logo-upload";
import { useAction } from "@/lib/use-action";
import * as portal from "../actions";

export function CompanyTab({ values, logoPath }: { values: ProfileValues; logoPath: string | null }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <div className="rounded-lg border border-line bg-paper p-6">
        <ProfileForm values={values} fn={portal.saveProfile} />
      </div>
      <div className="h-fit rounded-lg border border-line bg-paper p-5">
        <p className="mb-3 text-[14px] font-semibold">Company logo</p>
        <LogoUpload name={values.displayName} src={logoPath} fn={portal.uploadLogo} />
      </div>
    </div>
  );
}

export function BranchesTab({ clientId, branches }: { clientId: string; branches: BranchRow[] }) {
  return (
    <BranchesManager
      clientId={clientId}
      branches={branches}
      save={portal.saveBranch}
      setActive={portal.setBranchActive}
      remove={portal.deleteBranch}
    />
  );
}

export function PasswordTab({ pending: hasPending }: { pending: boolean }) {
  const { run, pending } = useAction(portal.requestMyPasswordReset);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(hasPending);
  return (
    <div className="max-w-[560px] rounded-lg border border-line bg-paper p-6">
      <h2 className="text-[16px] font-semibold">Reset your password</h2>
      <p className="mt-1.5 text-[14px] text-ink-2">
        For security, Wise Knead Bakes approves password resets. Once approved you&apos;ll get an email with a link to choose a new password; it works for 24 hours.
      </p>
      {sent ? (
        <p className="mt-5 rounded-md bg-cobalt-50 px-4 py-3 text-[14px] text-cobalt-700">Your request is with the bakery. Watch your inbox for the reset link.</p>
      ) : (
        <div className="mt-5 grid gap-4">
          <Field label="Note for the bakery" hint="Optional.">
            {(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />}
          </Field>
          <div>
            <Button pending={pending} onClick={async () => { const r = await run({ note: note || undefined }, { success: "Request sent to the bakery" }); if (r.ok) setSent(true); }}>
              Request a password reset
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
