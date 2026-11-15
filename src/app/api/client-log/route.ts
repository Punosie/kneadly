import { NextResponse } from "next/server";
import { log } from "@/server/log";
import { getSessionUser } from "@/server/auth/session";

/** Browser errors land here and are printed in the server terminal tagged [client]. */
export async function POST(request: Request) {
  try {
    const text = (await request.text()).slice(0, 8000);
    const body = JSON.parse(text) as Record<string, unknown>;
    const user = await getSessionUser().catch(() => null);
    log.error({ ...body, user: user?.email }, `[client] ${String(body.message ?? "browser error")}`);
  } catch {
    log.warn("[client] unreadable error report");
  }
  return new NextResponse(null, { status: 204 });
}
