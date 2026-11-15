import "server-only";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { db, type Tx } from "./db";
import { log } from "./log";
import { AuthError, UserError } from "./errors";
import { getSessionUser, type SessionUser } from "./auth/session";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; ref?: string };

export interface ActionCtx<U extends SessionUser | null> {
  user: U;
  tx: Tx;
  requestId: string;
  /** Runs after the transaction commits (emails, etc). Failures are logged, never surfaced. */
  after(fn: () => Promise<unknown>): void;
}

type Access = "PUBLIC" | "ANY" | "ADMIN" | "CLIENT";
type UserFor<A extends Access> = A extends "PUBLIC"
  ? SessionUser | null
  : A extends "CLIENT"
    ? SessionUser & { client: NonNullable<SessionUser["client"]>; clientId: string }
    : SessionUser;

/**
 * Wraps a server action with: input validation (zod), access control, a database transaction,
 * after-commit effects, structured logging, UI refresh, and friendly error results.
 */
export function action<S extends z.ZodType, R, A extends Access>(
  name: string,
  opts: { access: A; schema: S; refresh?: boolean },
  fn: (input: z.output<S>, ctx: ActionCtx<UserFor<A>>) => Promise<R>,
): (input: z.input<S>) => Promise<ActionResult<R>> {
  return async (rawInput) => {
    const requestId = randomUUID().slice(0, 8);
    const started = performance.now();
    const effects: Array<() => Promise<unknown>> = [];
    let userEmail: string | undefined;
    try {
      const user = await getSessionUser();
      userEmail = user?.email;
      if (opts.access !== "PUBLIC") {
        if (!user) throw new AuthError();
        if (opts.access === "ADMIN" && user.role !== "ADMIN") throw new AuthError("This action is for the bakery team only.");
        if (opts.access === "CLIENT") {
          if (user.role !== "CLIENT" || !user.client || !user.clientId) throw new AuthError("This action is for client accounts only.");
          if (user.client.status !== "ACTIVE") throw new AuthError("Your account isn't active yet.");
        }
      }

      const parsed = opts.schema.safeParse(rawInput);
      if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path.join(".") || "_";
          fieldErrors[key] ??= issue.message;
        }
        log.debug({ action: name, requestId, user: userEmail, fieldErrors }, "action input rejected");
        return { ok: false, error: "Check the highlighted fields.", fieldErrors };
      }

      const data = await db.$transaction(
        (tx) =>
          fn(parsed.data, {
            user: user as UserFor<A>,
            tx,
            requestId,
            after: (e) => effects.push(e),
          }),
        { timeout: 30_000, maxWait: 10_000 },
      );

      for (const effect of effects) {
        effect().catch((err) => log.error({ action: name, requestId, err }, "after-commit effect failed"));
      }
      log.info(
        { action: name, requestId, user: userEmail, ms: Math.round(performance.now() - started) },
        `action ${name} ok`,
      );
      if (opts.refresh !== false) refresh();
      return { ok: true, data };
    } catch (err) {
      unstable_rethrow(err); // let redirect()/notFound() through
      const ms = Math.round(performance.now() - started);
      if (err instanceof UserError) {
        log.info({ action: name, requestId, user: userEmail, ms, reason: err.message }, `action ${name} refused`);
        return { ok: false, error: err.message, fieldErrors: err.fieldErrors };
      }
      log.error({ action: name, requestId, user: userEmail, ms, err }, `action ${name} FAILED`);
      return {
        ok: false,
        error: `Something went wrong and it wasn't saved. Try again; if it keeps happening, quote reference ${requestId}.`,
        ref: requestId,
      };
    }
  };
}
