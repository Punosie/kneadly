"use client";
import { UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, TextField } from "@/components/ui/field";
import { CopyLink } from "@/components/copy-link";
import { useAction } from "@/lib/use-action";
import { inviteClient } from "../actions";

export function InviteClientButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ link: string; expiresAt: string; clientId: string; emailed: boolean } | null>(null);
  const { run, pending, errors } = useAction(inviteClient);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const send = fd.get("sendEmail") === "on";
    const r = await run(
      {
        legalName: v("legalName"),
        displayName: v("displayName") || undefined,
        primaryBranchName: v("primaryBranchName"),
        primaryBranchCity: v("primaryBranchCity") || undefined,
        contactName: v("contactName"),
        contactPhone: v("contactPhone"),
        email: v("email"),
        sendEmail: send,
      },
      { success: send ? "Invitation created and emailed" : "Invitation created" },
    );
    if (r.ok) setResult({ ...r.data, emailed: send });
  }

  function close(o: boolean) {
    setOpen(o);
    if (!o) {
      if (result) router.push(`/admin/clients/${result.clientId}`);
      setResult(null);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <UserPlus className="size-4" /> Invite a client
      </Button>
      <Dialog
        open={open}
        onOpenChange={close}
        title={result ? "Invitation ready" : "Invite a client"}
        description={
          result
            ? result.emailed
              ? "We emailed this link to the client's primary email. You can also copy it and share it directly."
              : "Share this link with the client's primary contact."
            : "The client registers with the primary email you enter here. Any other email is refused."
        }
        size="md"
        footer={
          result ? (
            <Button onClick={() => close(false)}>Open client</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button type="submit" form="invite-form" pending={pending}>
                Create invitation
              </Button>
            </>
          )
        }
      >
        {result ? (
          <CopyLink link={result.link} expiresAt={result.expiresAt} note="Registration link" />
        ) : (
          <form id="invite-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
            <TextField label="Company legal name" name="legalName" required errors={errors} className="sm:col-span-2" placeholder="Brew & Bake Cafés Private Limited" />
            <TextField label="Short name" name="displayName" errors={errors} hint="Shown around the app. Defaults to the legal name." placeholder="Brew & Bake" />
            <TextField label="Primary branch" name="primaryBranchName" required errors={errors} placeholder="Indiranagar" />
            <TextField label="Branch city" name="primaryBranchCity" errors={errors} placeholder="Bengaluru" />
            <TextField label="Primary contact" name="contactName" required errors={errors} />
            <TextField label="Contact number" name="contactPhone" type="tel" required errors={errors} />
            <TextField label="Primary email" name="email" type="email" required errors={errors} className="sm:col-span-2" />
            <Checkbox name="sendEmail" defaultChecked className="sm:col-span-2" label="Email the link to the primary email" description="The link is valid for 24 hours and can be regenerated." />
          </form>
        )}
      </Dialog>
    </>
  );
}
