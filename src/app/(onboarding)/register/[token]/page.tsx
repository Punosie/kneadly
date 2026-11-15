import Link from "next/link";
import { db } from "@/server/db";
import { inspectInvite } from "@/server/services/accounts";
import { INDIAN_STATES } from "@/server/services/address";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Complete your registration" };

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 1)}${"•".repeat(Math.max(2, user.length - 1))}@${domain}`;
}

export default async function RegisterPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const check = await db.$transaction((tx) => inspectInvite(tx, token));
  if (!check.ok) {
    return (
      <div className="max-w-[520px]">
        <h1 className="font-display text-[34px] leading-tight">This link can&apos;t be used</h1>
        <p className="mt-3 text-[15px] text-ink-2">{check.reason}</p>
        <Link href="/login" className="mt-8 inline-block text-[14px] font-medium text-cobalt-700 hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }
  const { invite } = check;
  const primary = invite.client.branches[0];
  return (
    <>
      <p className="text-[14px] text-ink-3">Invitation for {invite.client.legalName}</p>
      <h1 className="font-display mt-1 text-[36px] leading-tight">Set up your ordering account</h1>
      <p className="mt-3 max-w-[62ch] text-[15px] text-ink-2">
        Hello {invite.client.primaryContactName}. Fill in your company, tax and bank details. The bakery reviews them and activates your account;
        you&apos;ll get your client code by email once approved.
      </p>
      <RegisterForm
        token={token}
        maskedEmail={maskEmail(invite.email)}
        primaryBranchName={primary?.name ?? "Your primary branch"}
        states={INDIAN_STATES}
        expiresAt={invite.expiresAt.toISOString()}
      />
    </>
  );
}
