import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/server/auth/session";
import { SignOutButton } from "@/components/shell/sign-out-button";

export const metadata = { title: "Account status" };

export default async function AccountStatusPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const home = homeFor(user);
  if (home !== "/account-status") redirect(home);
  const client = user.client;
  const status = client?.status;
  const content =
    status === "PENDING_APPROVAL"
      ? {
          title: "Thanks, we're reviewing your details",
          body: `The Wise Knead Bakes team will check ${client?.legalName}'s registration and activate your account. You'll get an email with your client code when it's approved, usually within one working day.`,
        }
      : status === "DECLINED"
        ? {
            title: "Your registration wasn't approved",
            body: client?.declineReason ? `Reason from the bakery: ${client.declineReason}` : "Contact the bakery team for details.",
          }
        : status === "SUSPENDED"
          ? { title: "Your account is paused", body: "Ordering is temporarily paused for your company. Contact the bakery team to reactivate it." }
          : { title: "Your account isn't active", body: "Contact the bakery team for help." };
  return (
    <>
      <h1 className="font-display text-[32px] leading-tight">{content.title}</h1>
      <p className="mt-3 text-[15px] text-ink-2">{content.body}</p>
      <p className="mt-6 text-[13.5px] text-ink-3">Signed in as {user.email}</p>
      <div className="mt-6">
        <SignOutButton variant="secondary" />
      </div>
    </>
  );
}
