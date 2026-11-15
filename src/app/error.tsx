"use client";
import { useEffect } from "react";
import { reportClientError } from "@/components/client-error-reporter";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError({ kind: "render", message: error.message, stack: error.stack, digest: error.digest });
  }, [error]);
  return (
    <main className="grid min-h-[70dvh] place-items-center px-6">
      <div className="max-w-[480px] text-center">
        <h1 className="font-display text-[28px]">Something went wrong on this page</h1>
        <p className="mt-2 text-[15px] text-ink-3">
          The error has been logged{error.digest ? ` (reference ${error.digest})` : ""}. Try again; if it keeps happening, tell the bakery team.
        </p>
        <button onClick={reset} className="mt-6 inline-flex h-10 items-center rounded-md bg-cobalt-600 px-4 text-sm font-medium text-white hover:bg-cobalt-700">
          Try again
        </button>
      </div>
    </main>
  );
}
