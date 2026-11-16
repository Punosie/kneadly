import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { mimeFor, readStoredFile } from "@/server/services/files";

/** Serves uploaded images (logos, product photos) to signed-in users, from local disk or Supabase Storage. */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const user = await getSessionUser();
  if (!user) return new NextResponse("Not found", { status: 404 });
  const parts = (await params).path;
  if (parts.some((p) => p === ".." || p.includes("/") || p.includes("\\"))) return new NextResponse("Not found", { status: 404 });
  const key = parts.join("/");
  const mime = mimeFor(key);
  if (!mime) return new NextResponse("Not found", { status: 404 });
  const buf = await readStoredFile(key);
  if (!buf) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(buf), {
    headers: { "content-type": mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
  });
}
