"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { login } from "../actions";

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const { run, pending, errors } = useAction(login);
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFormError(null);
    const r = await run({ email: String(fd.get("email") ?? ""), password: String(fd.get("password") ?? "") }, { silent: true });
    if (r.ok) {
      const home = r.data.href;
      // Only follow ?next= when it stays inside the area this account belongs to.
      const dest = next && next.startsWith(home) ? next : home;
      router.replace(dest);
      router.refresh();
    } else setFormError(r.error);
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-5" noValidate>
      <TextField label="Email" name="email" type="email" autoComplete="username" autoFocus errors={errors} />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" errors={errors} />
      {formError ? (
        <p role="alert" className="rounded-md border border-brick/25 bg-brick-50 px-3.5 py-2.5 text-[13.5px] text-brick">
          {formError}
        </p>
      ) : null}
      <Button type="submit" size="lg" pending={pending} className="mt-1 w-full">
        Sign in
      </Button>
      <Link href="/forgot" className="self-start text-[13.5px] text-cobalt-700 hover:underline">
        Forgot your password?
      </Link>
    </form>
  );
}
