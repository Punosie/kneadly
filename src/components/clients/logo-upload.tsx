"use client";
import { ImageUp } from "lucide-react";
import { useRef } from "react";
import { Avatar } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import type { ActionResult } from "@/server/action";

export function LogoUpload({
  name,
  src,
  extra,
  fn,
  label = "Upload logo",
}: {
  name: string;
  src: string | null;
  extra?: Record<string, string>;
  fn: (fd: FormData) => Promise<ActionResult<unknown>>;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { run, pending } = useAction(fn);
  return (
    <div className="flex items-center gap-4">
      <Avatar name={name} src={src} size={64} className="border border-line" />
      <div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const fd = new FormData();
            fd.set("file", file);
            for (const [k, v] of Object.entries(extra ?? {})) fd.set(k, v);
            await run(fd, { success: "Image updated" });
            e.target.value = "";
          }}
        />
        <Button variant="secondary" size="sm" pending={pending} onClick={() => input.current?.click()}>
          <ImageUp className="size-4" /> {label}
        </Button>
        <p className="mt-1.5 text-[12px] text-ink-3">PNG, JPG or WebP, up to 2 MB. Printed on your purchase orders.</p>
      </div>
    </div>
  );
}
