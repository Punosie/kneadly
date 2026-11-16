"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export function RailLink({ href, children, exact = false, badge }: { href: string; children: React.ReactNode; exact?: boolean; badge?: number }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-md px-3 py-2 text-[14px] transition-colors",
        active ? "bg-white text-cobalt-800 font-semibold" : "text-white/80 hover:bg-white/10 hover:text-white",
      )}
    >
      {children}
      {badge ? (
        <span
          className={cn(
            "ml-auto rounded-full px-1.5 text-[11.5px] font-bold tnum",
            active ? "bg-butter text-ink" : "bg-butter text-ink",
          )}
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

/** Portal tab. Navigating between tabs runs the "page" view transition; the underline glides to the new tab. */
export function TopLink({ href, children, exact = false }: { href: string; children: React.ReactNode; exact?: boolean }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      transitionTypes={["page"]}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-full items-center px-3 text-[14px] transition-colors",
        active ? "font-semibold text-cobalt-700" : "text-ink-2 hover:text-ink",
      )}
    >
      {children}
      {active ? (
        <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-t bg-cobalt-600" style={{ viewTransitionName: "nav-indicator" }} aria-hidden />
      ) : null}
    </Link>
  );
}
