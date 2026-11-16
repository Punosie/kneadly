/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ViewTransition } from "react";
import { requireClientPage } from "@/server/auth/session";
import { NotificationBell } from "@/components/shell/notification-bell";
import { TopLink } from "@/components/shell/nav-link";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { Avatar } from "@/components/ui/misc";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireClientPage();
  const client = user.client;
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur" style={{ viewTransitionName: "portal-header" }}>
        <div className="mx-auto flex h-16 max-w-[1360px] items-center gap-6 px-6 lg:px-10">
          <Link href="/portal" className="flex min-w-0 items-center gap-3">
            <Avatar name={client.displayName} src={client.logoPath} size={38} />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[14.5px] font-semibold">{client.displayName}</span>
              <span className="block truncate text-[12px] text-ink-3">Ordering from Wise Knead Bakes</span>
            </span>
          </Link>
          <nav className="ml-4 hidden h-full items-stretch md:flex" aria-label="Main">
            <TopLink href="/portal" exact>
              Home
            </TopLink>
            <TopLink href="/portal/order">New order</TopLink>
            <TopLink href="/portal/orders">Orders</TopLink>
            <TopLink href="/portal/invoices">Invoices</TopLink>
            <TopLink href="/portal/suggested">Suggested</TopLink>
            <TopLink href="/portal/analytics">Analytics</TopLink>
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <Link
              href="/portal/profile"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13.5px] text-ink-2 hover:bg-cobalt-50 hover:text-cobalt-700"
            >
              <Avatar name={user.name} size={26} />
              <span className="hidden lg:inline">{user.name}</span>
            </Link>
            <SignOutButton />
          </div>
        </div>
        <nav className="flex h-11 items-stretch overflow-x-auto border-t border-line px-3 md:hidden" aria-label="Main">
          <TopLink href="/portal" exact>
            Home
          </TopLink>
          <TopLink href="/portal/order">New order</TopLink>
          <TopLink href="/portal/orders">Orders</TopLink>
          <TopLink href="/portal/invoices">Invoices</TopLink>
          <TopLink href="/portal/suggested">Suggested</TopLink>
          <TopLink href="/portal/analytics">Analytics</TopLink>
        </nav>
      </header>
      <main className="mx-auto max-w-[1360px] px-6 py-8 lg:px-10">
        {/* Only tab navigations (tagged "page" by TopLink) animate; saves and refreshes don't. */}
        <ViewTransition update={{ page: "page", default: "none" }} default="none">
          <div>{children}</div>
        </ViewTransition>
      </main>
      <footer className="mx-auto flex max-w-[1360px] items-center justify-between px-6 pb-8 text-[12px] text-ink-4 lg:px-10">
        <span className="flex items-center gap-2">
          <img src="/brand/craev-foods.png" alt="" className="h-4 w-auto opacity-60" /> Wise Knead Bakes Private Limited
        </span>
        <span>Powered by Kneadly</span>
      </footer>
    </div>
  );
}
