import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { log } = await import("./server/log");
    log.info({ env: process.env.NODE_ENV, logLevel: process.env.LOG_LEVEL ?? "default" }, "Kneadly server started");
    process.on("unhandledRejection", (reason) => log.error({ err: reason }, "unhandled promise rejection"));
  }
}

/** Every server-side render/route/action error ends up in the terminal and logs/app.log. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { log } = await import("./server/log");
  log.error(
    {
      err,
      method: request.method,
      path: request.path,
      routerKind: context.routerKind,
      routePath: context.routePath,
      routeType: context.routeType,
    },
    `request error on ${request.method} ${request.path}`,
  );
};
