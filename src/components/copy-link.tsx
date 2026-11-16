"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export function CopyLink({ link, expiresAt, note }: { link: string; expiresAt?: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy automatically. Select the link and copy it.");
    }
  }
  return (
    <div className="rounded-lg border border-cobalt-200 bg-cobalt-50/60 p-4">
      <p className="text-[13px] font-medium text-ink-2">{note ?? "Secure link"}</p>
      <div className="mt-2 flex items-stretch gap-2">
        <input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="h-10 min-w-0 flex-1 rounded-md border border-line-strong bg-paper px-3 font-mono text-[12.5px] text-ink-2"
          aria-label="Link"
        />
        <button onClick={copy} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-cobalt-600 px-3.5 text-[13.5px] font-medium text-white hover:bg-cobalt-700">
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {expiresAt ? (
        <p className="mt-2 text-[12.5px] text-ink-3">
          Works once, until {new Date(expiresAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}. It is shown
          only now; generate a new one if you lose it.
        </p>
      ) : null}
    </div>
  );
}
