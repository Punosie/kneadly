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
  // Bumped on every failed attempt so the message shakes again even when the text is the same.
  const [attempt, setAttempt] = useState(0);
  const delay = (ms: number) => ({ "--enter-delay": `${ms}ms` }) as React.CSSProperties;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFormError(null);
    const r = await run(
      { email: String(fd.get("email") ?? ""), password: String(fd.get("password") ?? "") },
      { silent: true },
    );
    if (r.ok) {
      const home = r.data.href;
      // Only follow ?next= when it stays inside the area this account belongs to.
      const dest = next && next.startsWith(home) ? next : home;
      router.replace(dest);
      router.refresh();
    } else {
      setFormError(r.error);
      setAttempt((n) => n + 1);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-5" noValidate>
      <div className="enter" style={delay(200)}>
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          autoFocus
          errors={errors}
        />
      </div>
      <div className="enter" style={delay(270)}>
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          errors={errors}
        />
      </div>
      {formError ? (
        <p
          key={attempt}
          role="alert"
          className="animate-shake border-brick/25 bg-brick-50 text-brick rounded-md border px-3.5 py-2.5 text-[13.5px]"
        >
          {formError}
        </p>
      ) : null}
      <Button
        type="submit"
        size="lg"
        pending={pending}
        className="enter mt-1 w-full"
        style={delay(340)}
      >
        Sign in
      </Button>
      <Link
        href="/forgot"
        className="enter text-cobalt-700 self-start text-[13.5px] hover:underline"
        style={delay(400)}
      >
        Forgot your password?
      </Link>
    </form>
  );
}
