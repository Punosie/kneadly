import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FileText, LayoutGrid, Truck } from "lucide-react";
import BlurText from "@/components/reactbits/BlurText";
import { getSessionUser, homeFor } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const PORTAL = [
  { icon: LayoutGrid, text: "Order for every branch in one sheet" },
  { icon: FileText, text: "Purchase orders and invoices, ready as PDFs" },
  { icon: Truck, text: "See when your delivery leaves the bakery" },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; next?: string }>;
}) {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user));
  const sp = await searchParams;
  return (
    <>
      <BlurText
        as="h1"
        text="Sign in"
        animateBy="letters"
        direction="bottom"
        delay={45}
        distance={14}
        blur={8}
        trigger="load"
        className="font-display text-[34px] leading-tight"
      />
      <p
        className="enter text-ink-3 mt-2 text-[14.5px]"
        style={{ "--enter-delay": "120ms" } as React.CSSProperties}
      >
        For Wise Knead Bakes clients and the bakery team. Use the email your account was set up
        with.
      </p>
      {sp.reset ? (
        <p className="enter border-leaf/25 bg-leaf-50 text-leaf mt-5 rounded-md border px-3.5 py-2.5 text-[13.5px]">
          Password updated. Sign in with your new password.
        </p>
      ) : null}
      <LoginForm next={sp.next} />
      <ul className="border-line mt-10 space-y-3 border-t pt-6">
        {PORTAL.map(({ icon: Icon, text }, i) => (
          <li
            key={text}
            className="enter text-ink-2 flex items-center gap-3 text-[13.5px]"
            style={{ "--enter-delay": `${520 + i * 90}ms` } as React.CSSProperties}
          >
            <span className="bg-cobalt-50 text-cobalt-700 grid size-8 shrink-0 place-items-center rounded-full">
              <Icon className="size-4" aria-hidden />
            </span>
            {text}
          </li>
        ))}
      </ul>
    </>
  );
}
