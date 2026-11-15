import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string; next?: string }> }) {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user));
  const sp = await searchParams;
  return (
    <>
      <h1 className="font-display text-[34px] leading-tight">Sign in</h1>
      <p className="mt-2 text-[14.5px] text-ink-3">For Wise Knead Bakes clients and the bakery team. Use the email your account was set up with.</p>
      {sp.reset ? (
        <p className="mt-5 rounded-md border border-leaf/25 bg-leaf-50 px-3.5 py-2.5 text-[13.5px] text-leaf">
          Password updated. Sign in with your new password.
        </p>
      ) : null}
      <LoginForm next={sp.next} />
    </>
  );
}
