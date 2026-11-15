"use client";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import { logout } from "@/app/(auth)/actions";

export function SignOutButton({ variant = "ghost", className }: { variant?: "ghost" | "secondary"; className?: string }) {
  const router = useRouter();
  const { run, pending } = useAction(logout);
  return (
    <Button
      variant={variant}
      size="sm"
      pending={pending}
      className={className}
      onClick={async () => {
        const r = await run({});
        if (r.ok) {
          router.replace(r.data.href);
          router.refresh();
        }
      }}
    >
      {!pending ? <LogOut className="size-4" aria-hidden /> : null}
      Sign out
    </Button>
  );
}
