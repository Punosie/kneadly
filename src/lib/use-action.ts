"use client";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/server/action";

/**
 * Runs a server action with pending state, field errors and toasts.
 *   const { run, pending, errors } = useAction(saveThing);
 *   await run(input, { success: "Saved" })
 */
export function useAction<I, O>(fn: (input: I) => Promise<ActionResult<O>>) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const run = useCallback(
    (input: I, opts: { success?: string | ((data: O) => string); onSuccess?: (data: O) => void; silent?: boolean } = {}) =>
      new Promise<ActionResult<O>>((resolve) => {
        startTransition(async () => {
          let result: ActionResult<O>;
          try {
            result = await fn(input);
          } catch (err) {
            console.error(err);
            result = { ok: false, error: "We couldn't reach the server. Check your connection and try again." };
          }
          if (result.ok) {
            setErrors({});
            const msg = typeof opts.success === "function" ? opts.success(result.data) : opts.success;
            if (msg) toast.success(msg);
            opts.onSuccess?.(result.data);
          } else {
            setErrors(result.fieldErrors ?? {});
            if (!opts.silent) toast.error(result.error);
          }
          resolve(result);
        });
      }),
    [fn],
  );

  return { run, pending, errors, setErrors };
}
