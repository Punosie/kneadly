import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, type Tx } from "../db";
import { hashToken, newToken } from "./crypto";

export const SESSION_COOKIE = "wkb_session";
const SESSION_DAYS = 7;

export async function createSession(userId: string, client: Tx | typeof db = db): Promise<void> {
  const token = newToken();
  const h = await headers();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await client.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt,
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
      ip: clientIp(h),
    },
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && (process.env.APP_URL ?? "").startsWith("https"),
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

export function clientIp(h: Headers): string | null {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

/** The signed-in user for this request (memoised per request). */
export const getSessionUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { client: true } } },
  });
  if (!session || session.expiresAt < new Date() || !session.user.isActive) return null;
  return session.user;
});

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;

/** Where a signed-in user belongs. */
export function homeFor(user: SessionUser): string {
  if (user.role === "ADMIN") return "/admin";
  if (user.client?.status === "ACTIVE") return "/portal";
  return "/account-status";
}

/** For admin pages: redirects anyone else away. */
export async function requireAdminPage(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(homeFor(user));
  return user;
}

/** For client pages: requires an approved, active client account. */
export async function requireClientPage(): Promise<SessionUser & { client: NonNullable<SessionUser["client"]> }> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "CLIENT" || !user.client) redirect(homeFor(user));
  if (user.client.status !== "ACTIVE") redirect("/account-status");
  return user as SessionUser & { client: NonNullable<SessionUser["client"]> };
}
