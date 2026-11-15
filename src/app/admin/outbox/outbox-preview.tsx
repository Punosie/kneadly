"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export function OutboxPreview({ subject, html, to }: { subject: string; html: string; to: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        View
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={subject} description={`To ${to}`} size="lg">
        <iframe title="Email" srcDoc={html} sandbox="allow-popups" className="h-[560px] w-full rounded-md border border-line" />
      </Dialog>
    </>
  );
}
