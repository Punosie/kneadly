"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Textarea, TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { forgotPassword } from "../actions";

export default function ForgotPage() {
  const { run, pending, errors } = useAction(forgotPassword);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await run({ email: String(fd.get("email") ?? ""), note: String(fd.get("note") ?? "") || undefined });
    if (r.ok) setSent(true);
  }

  if (sent) {
    return (
      <>
        <h1 className="font-display text-[34px] leading-tight">Request sent</h1>
        <p className="mt-3 text-[14.5px] text-ink-2">
          If that email has an account, the bakery team will review your request. Once they approve it you&apos;ll receive a link to choose a new
          password. The link works for 24 hours.
        </p>
        <Link href="/login" className="mt-8 inline-block text-[14px] font-medium text-cobalt-700 hover:underline">
          Back to sign in
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="font-display text-[34px] leading-tight">Reset your password</h1>
      <p className="mt-2 text-[14.5px] text-ink-3">
        For your security, the bakery approves every reset. Send a request and you&apos;ll get a reset link once it&apos;s approved.
      </p>
      <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-5" noValidate>
        <TextField label="Email" name="email" type="email" autoComplete="username" autoFocus errors={errors} />
        <Field label="Note for the bakery" hint="Optional. For example, why you need a reset.">
          {(id, d) => <Textarea id={id} name="note" aria-describedby={d} maxLength={300} rows={2} />}
        </Field>
        <Button type="submit" size="lg" pending={pending} className="w-full">
          Request a reset
        </Button>
        <Link href="/login" className="self-start text-[13.5px] text-cobalt-700 hover:underline">
          Back to sign in
        </Link>
      </form>
    </>
  );
}
