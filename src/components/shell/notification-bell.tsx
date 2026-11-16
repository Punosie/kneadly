"use client";
import * as Popover from "@radix-ui/react-popover";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { markNotificationsRead } from "@/app/actions/notifications";

interface Item {
  id: string;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  at: string;
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** Polls every 30 seconds; refreshes the page data when something new arrives. */
export function NotificationBell({ tone = "light" }: { tone?: "light" | "dark" }) {
  const router = useRouter();
  const [data, setData] = useState<{ unread: number; items: Item[] }>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const lastUnread = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { unread: number; items: Item[] };
      setData(json);
      if (lastUnread.current !== null && json.unread > lastUnread.current) router.refresh();
      lastUnread.current = json.unread;
    } catch {
      // offline: try again on the next tick
    }
  }, [router]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 30_000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  async function markAll() {
    await markNotificationsRead({});
    void load();
  }

  async function openItem(item: Item) {
    setOpen(false);
    if (!item.read) await markNotificationsRead({ ids: [item.id] });
    void load();
    if (item.href) router.push(item.href);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className={cn(
          "relative grid size-9 place-items-center rounded-md transition-colors",
          tone === "dark" ? "text-white/85 hover:bg-white/10 hover:text-white" : "text-ink-2 hover:bg-cobalt-50 hover:text-cobalt-700",
        )}
        aria-label={data.unread ? `Notifications, ${data.unread} unread` : "Notifications"}
      >
        <Bell className="size-[19px]" />
        {data.unread ? (
          <span key={data.unread} className="absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] animate-[badge-pop_420ms_cubic-bezier(0.2,0.8,0.2,1.2)] place-items-center rounded-full bg-butter px-1 text-[11px] font-bold text-ink tnum">
            {data.unread > 9 ? "9+" : data.unread}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-[380px] max-w-[calc(100vw-24px)] animate-rise rounded-lg border border-line bg-paper shadow-pop focus:outline-none"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[14px] font-semibold">Notifications</p>
            {data.unread ? (
              <button onClick={markAll} className="text-[13px] text-cobalt-700 hover:underline">
                Mark all read
              </button>
            ) : null}
          </div>
          <ul className="max-h-[420px] overflow-y-auto">
            {data.items.length === 0 ? (
              <li className="px-4 py-10 text-center text-[13.5px] text-ink-3">Nothing yet. Order updates will appear here.</li>
            ) : (
              data.items.map((n) => (
                <li key={n.id} className="border-b border-line last:border-0">
                  <button onClick={() => openItem(n)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-flour">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-cobalt-600")} aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block text-[13.5px]", n.read ? "text-ink-2" : "font-semibold text-ink")}>{n.title}</span>
                      <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-ink-3">{n.body}</span>
                      <span className="mt-1 block text-[11.5px] text-ink-4">{ago(n.at)}</span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
