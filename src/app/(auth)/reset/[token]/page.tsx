import Link from "next/link";
import { db } from "@/server/db";
import { inspectResetToken } from "@/server/services/accounts";
import { ResetForm } from "./reset-form";

export const metadata = { title: "Choose a new password" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const check = await db.$transaction((tx) => inspectResetToken(tx, token));
  if (!check.ok) {
    return (
      <>
        <h1 className="font-display text-[34px] leading-tight">This link can&apos;t be used</h1>
        <p className="mt-3 text-[14.5px] text-ink-2">{check.reason}</p>
        <Link href="/forgot" className="mt-8 inline-block text-[14px] font-medium text-cobalt-700 hover:underline">
          Request a new reset
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="font-display text-[34px] leading-tight">Choose a new password</h1>
      <p className="mt-2 text-[14.5px] text-ink-3">For {check.req.user.email}. You&apos;ll be signed out of other devices.</p>
      <ResetForm token={token} />
    </>
  );
}
