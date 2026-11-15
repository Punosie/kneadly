import Link from "next/link";
import { cn } from "@/lib/cn";

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  className?: string;
}) {
  return (
    <header className={cn("mb-7 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {back ? (
          <Link href={back.href} className="mb-2 inline-block text-[13px] text-ink-3 hover:text-cobalt-700">
            ← {back.label}
          </Link>
        ) : null}
        <h1 className="font-display text-[32px] leading-[1.1] text-ink">{title}</h1>
        {subtitle ? <div className="mt-1.5 text-[14.5px] text-ink-3">{subtitle}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
  id,
}: {
  title?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("rounded-lg border border-line bg-paper", className)}>
      {title || actions ? (
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          {typeof title === "string" ? <h2 className="text-[15px] font-semibold text-ink">{title}</h2> : title}
          {actions}
        </div>
      ) : null}
      <div className={cn(bodyClassName ?? "p-5")}>{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      <svg viewBox="0 0 64 40" className="mb-4 h-10 w-16 text-line-strong" aria-hidden>
        <path d="M6 30c4-14 18-22 26-22s22 8 26 22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d="M18 24c2-3 4-4 6-4M30 18c2-2 4-3 6-3M42 24c2-3 4-4 6-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M4 33h56" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {body ? <p className="mt-1 max-w-[46ch] text-[13.5px] text-ink-3">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  note,
  tone = "default",
  href,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: "default" | "attention" | "good";
  href?: string;
}) {
  const body = (
    <>
      <span className="text-[13px] text-ink-3">{label}</span>
      <span className="font-display mt-1 text-[30px] leading-none tnum text-ink">{value}</span>
      {note ? <span className="mt-2 text-[12.5px] text-ink-3">{note}</span> : null}
    </>
  );
  const cls = cn(
    "flex flex-col rounded-lg border bg-paper px-5 py-4",
    tone === "attention" ? "border-butter bg-butter-100/50" : tone === "good" ? "border-leaf/25" : "border-line",
    href && "transition-colors hover:border-cobalt-500",
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function KeyValue({ items, className }: { items: Array<[string, React.ReactNode]>; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(120px,max-content)_1fr] gap-x-6 gap-y-2.5 text-[14px]", className)}>
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-3">{k}</dt>
          <dd className="min-w-0 break-words text-ink">{v ?? <span className="text-ink-4">Not set</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TabLinks({ tabs, current }: { tabs: Array<{ key: string; label: string; href: string; count?: number }>; current: string }) {
  return (
    <nav className="mb-5 flex gap-1 border-b border-line" aria-label="Sections">
      {tabs.map((t) => {
        const active = t.key === current;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[14px] transition-colors",
              active ? "border-cobalt-600 font-semibold text-cobalt-700" : "border-transparent text-ink-3 hover:text-ink",
            )}
          >
            {t.label}
            {t.count ? (
              <span className={cn("rounded-full px-1.5 text-[11.5px] tnum", active ? "bg-cobalt-50" : "bg-flour")}>{t.count}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function Avatar({ name, src, size = 36, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className={cn("shrink-0 rounded-md bg-paper object-contain", className)} style={{ width: size, height: size }} />;
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-md bg-cobalt-100 font-semibold text-cobalt-700", className)}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials}
    </span>
  );
}
