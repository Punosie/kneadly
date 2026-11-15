import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const where = user.role === "ADMIN" ? { audience: "ADMIN" as const } : { audience: "USER" as const, userId: user.id };
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 30 }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return NextResponse.json({
    unread,
    items: items.map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href, read: Boolean(n.readAt), at: n.createdAt.toISOString() })),
  });
}
