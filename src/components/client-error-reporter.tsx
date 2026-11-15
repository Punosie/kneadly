"use client";
import { useEffect } from "react";

/** Forwards browser errors to the server log so they show up in the `pnpm dev` terminal. */
export function reportClientError(payload: Record<string, unknown>) {
  try {
    const body = JSON.stringify({ ...payload, url: window.location.pathname + window.location.search });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/client-log", new Blob([body], { type: "application/json" }));
    else void fetch("/api/client-log", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true });
  } catch {
    // never throw from the reporter
  }
}

export function ClientErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) =>
      reportClientError({ kind: "error", message: e.message, stack: e.error?.stack, source: `${e.filename}:${e.lineno}:${e.colno}` });
    const onRejection = (e: PromiseRejectionEvent) =>
      reportClientError({ kind: "unhandledrejection", message: String(e.reason?.message ?? e.reason), stack: e.reason?.stack });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
