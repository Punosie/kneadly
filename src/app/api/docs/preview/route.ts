import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { buildSampleInvoiceHtml, buildSamplePoHtml } from "@/server/documents/build";
import { invoiceTemplateSchema, poTemplateSchema } from "@/server/services/templates";

export const dynamic = "force-dynamic";

/** Live preview of unsaved template edits (bakery only). Returns the document as HTML. */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") return new NextResponse("Not allowed", { status: 403 });
  const body = (await request.json().catch(() => null)) as { type?: string; data?: unknown } | null;
  if (body?.type === "INVOICE") {
    const parsed = invoiceTemplateSchema.safeParse(body.data);
    if (!parsed.success) return new NextResponse(parsed.error.issues[0]?.message ?? "Invalid template", { status: 422 });
    return new NextResponse((await buildSampleInvoiceHtml(parsed.data)).html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  const parsed = poTemplateSchema.safeParse(body?.data);
  if (!parsed.success) return new NextResponse(parsed.error.issues[0]?.message ?? "Invalid template", { status: 422 });
  return new NextResponse((await buildSamplePoHtml(parsed.data)).html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
