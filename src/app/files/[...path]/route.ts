import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { STORAGE_DIR, mimeFor } from "@/server/services/files";

/** Serves uploaded images (logos, product photos) to signed-in users. */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const user = await getSessionUser();
  if (!user) return new NextResponse("Not found", { status: 404 });
  const parts = (await params).path;
  if (parts.some((p) => p === ".." || p.includes("/") || p.includes("\\"))) return new NextResponse("Not found", { status: 404 });
  const file = path.join(STORAGE_DIR, ...parts);
  if (!file.startsWith(STORAGE_DIR + path.sep)) return new NextResponse("Not found", { status: 404 });
  const mime = mimeFor(file);
  if (!mime) return new NextResponse("Not found", { status: 404 });
  try {
    const buf = await fs.readFile(file);
    return new NextResponse(new Uint8Array(buf), {
      headers: { "content-type": mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
