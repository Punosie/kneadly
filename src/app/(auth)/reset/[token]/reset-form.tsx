"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { resetPassword } from "../../actions";

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const { run, pending, errors } = useAction(resetPassword);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await run({ token, password: String(fd.get("password") ?? ""), confirm: String(fd.get("confirm") ?? "") });
    if (r.ok) router.replace(r.data.href);
  }
  return (
    <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-5" noValidate>
      <TextField label="New password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number." errors={errors} />
      <TextField label="Repeat new password" name="confirm" type="password" autoComplete="new-password" errors={errors} />
      <Button type="submit" size="lg" pending={pending} className="w-full">
        Save new password
      </Button>
    </form>
  );
}
