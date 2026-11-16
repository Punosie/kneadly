"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/field";
import { CopyLink } from "@/components/copy-link";
import { ReasonDialog } from "@/components/orders/dialogs";
import { useAction } from "@/lib/use-action";
import { approveReset, declineReset } from "../actions";

export function ResetActions({ requestId, name }: { requestId: string; name: string }) {
  const router = useRouter();
  const { run, pending } = useAction(approveReset);
  const [send, setSend] = useState(true);
  const [declining, setDeclining] = useState(false);
  const [result, setResult] = useState<{ link: string; expiresAt: string } | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Checkbox checked={send} onChange={(e) => setSend(e.target.checked)} label="Email the link" />
      <Button variant="ghost" onClick={() => setDeclining(true)}>
        Decline
      </Button>
      <Button
        pending={pending}
        onClick={async () => {
          const r = await run({ requestId, send }, { success: send ? "Approved; reset link emailed" : "Approved" });
          if (r.ok) setResult(r.data);
        }}
      >
        Approve reset
      </Button>
      <ReasonDialog
        open={declining}
        onOpenChange={setDeclining}
        title={`Decline ${name}'s reset?`}
        label="Reason"
        confirmLabel="Decline"
        danger
        build={(reason) => ({ requestId, reason })}
        fn={declineReset}
        success="Reset declined"
      />
      <Dialog
        open={result !== null}
        onOpenChange={(o) => {
          if (o) return;
          setResult(null);
          router.refresh(); // now move the request into "Recent reset decisions"
        }} title="Reset link ready" description={`Share it with ${name} if the email doesn't arrive.`}>
        {result ? <CopyLink link={result.link} expiresAt={result.expiresAt} note="Password reset link" /> : null}
      </Dialog>
    </div>
  );
}
