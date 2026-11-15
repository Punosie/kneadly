/* eslint-disable @next/next/no-img-element */
import {
  BarChart3,
  Building2,
  ChefHat,
  ClipboardList,
  Croissant,
  FileText,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Mail,
  ReceiptText,
  Truck,
  Users,
} from "lucide-react";
import { requireAdminPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { NotificationBell } from "@/components/shell/notification-bell";
import { RailLink } from "@/components/shell/nav-link";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { Avatar } from "@/components/ui/misc";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage();
  const [pendingPos, approvals, resets, productReqs] = await Promise.all([
    db.purchaseOrder.count({ where: { status: "PENDING" } }),
    db.client.count({ where: { status: "PENDING_APPROVAL" } }),
    db.passwordResetRequest.count({ where: { status: "REQUESTED" } }),
    db.clientProduct.count({ where: { kind: "SUGGESTED", requestedAt: { not: null } } }),
  ]);
  const icon = "size-[18px] shrink-0 opacity-90";
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-cobalt-800 lg:flex">
        <div className="px-5 pt-6 pb-5">
          <img src="/brand/craev-foods.png" alt="Craev Foods" className="h-9 w-auto brightness-0 invert" />
          <p className="mt-2 text-[12.5px] text-white/60">Wise Knead Bakes, bakery console</p>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4" aria-label="Bakery console">
          <RailLink href="/admin" exact>
            <LayoutDashboard className={icon} /> Today
          </RailLink>
          <RailLink href="/admin/orders" badge={pendingPos}>
            <ClipboardList className={icon} /> Orders
          </RailLink>
          <RailLink href="/admin/kitchen">
            <ChefHat className={icon} /> Kitchen
          </RailLink>
          <RailLink href="/admin/invoices">
            <ReceiptText className={icon} /> Invoices
          </RailLink>
          <p className="mt-5 mb-1 px-3 text-[12px] text-white/45">Master data</p>
          <RailLink href="/admin/clients" badge={approvals}>
            <Building2 className={icon} /> Clients
          </RailLink>
          <RailLink href="/admin/products">
            <Croissant className={icon} /> Products
          </RailLink>
          <RailLink href="/admin/transporters">
            <Truck className={icon} /> Transporters
          </RailLink>
          <RailLink href="/admin/templates">
            <FileText className={icon} /> Templates
          </RailLink>
          <p className="mt-5 mb-1 px-3 text-[12px] text-white/45">Insight and admin</p>
          <RailLink href="/admin/analytics">
            <BarChart3 className={icon} /> Analytics
          </RailLink>
          <RailLink href="/admin/requests" badge={resets + productReqs}>
            <KeyRound className={icon} /> Requests
          </RailLink>
          <RailLink href="/admin/outbox">
            <Mail className={icon} /> Email outbox
          </RailLink>
          <RailLink href="/admin/staff">
            <Users className={icon} /> Staff
          </RailLink>
        </nav>
        <div className="flex items-center gap-3 border-t border-white/10 px-4 py-4">
          <Avatar name={user.name} size={34} className="!bg-white/15 !text-white" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium text-white">{user.name}</p>
            <p className="truncate text-[12px] text-white/55">{user.email}</p>
          </div>
        </div>
        <p className="px-5 pb-4 text-[11px] text-white/35">Powered by Kneadly</p>
      </aside>

      <div className="min-w-0">
        <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-flour/90 px-6 backdrop-blur lg:px-10">
          <div className="flex items-center gap-2 text-[13px] text-ink-3 lg:hidden">
            <Inbox className="size-4" /> Wise Knead Bakes
          </div>
          <div className="hidden text-[13px] text-ink-3 lg:block">
            {new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }).format(new Date())}
          </div>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <SignOutButton />
          </div>
        </div>
        <main className="mx-auto max-w-[1360px] px-6 py-8 lg:px-10">{children}</main>
      </div>
    </div>
  );
}
