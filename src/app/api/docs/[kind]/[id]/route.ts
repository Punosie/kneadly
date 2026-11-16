import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";
import { log } from "@/server/log";
import { isYmd } from "@/server/domain/dates";
import {
  buildGrossPoHtml,
  buildInvoiceHtml,
  buildPoHtml,
  buildSampleInvoiceHtml,
  buildSamplePoHtml,
} from "@/server/documents/build";
import type { BuiltDoc } from "@/server/documents/build";
import { renderKitchenSheet } from "@/server/documents/kitchen";
import { renderPdf } from "@/server/documents/pdf";
import { kitchenBoard } from "@/server/queries/insights";
import { getInvoiceTemplate, getPoTemplate } from "@/server/services/templates";

export const dynamic = "force-dynamic";

/**
 * Documents as PDF (default) or HTML (?format=html, used for in-app previews).
 *   /api/docs/po/:poId[?version=original]   /api/docs/gross/:orderId   /api/docs/invoice/:invoiceId
 *   /api/docs/kitchen/:yyyy-mm-dd (bakery)  /api/docs/sample/po|invoice (bakery)
 * Clients can only open documents for their own company.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return new NextResponse("Sign in to view documents.", { status: 401 });
  const { kind, id } = await params;
  const format = req.nextUrl.searchParams.get("format");
  const download = req.nextUrl.searchParams.get("download") === "1";
  try {
    let doc: BuiltDoc;
    switch (kind) {
      case "po":
        doc = await buildPoHtml(
          user,
          id,
          req.nextUrl.searchParams.get("version") === "original" ? "original" : "current",
        );
        break;
      case "gross":
        doc = await buildGrossPoHtml(user, id);
        break;
      case "invoice":
        doc = await buildInvoiceHtml(user, id);
        break;
      case "kitchen": {
        if (user.role !== "ADMIN" || !isYmd(id)) throw new NotFoundError("That kitchen sheet");
        const board = await kitchenBoard(id);
        doc = {
          html: renderKitchenSheet(board),
          filename: `kitchen-sheet-${id}.pdf`,
          pdf: { kind: "kitchen", data: board },
        };
        break;
      }
      case "sample":
        if (user.role !== "ADMIN") throw new NotFoundError("That document");
        doc =
          id === "invoice"
            ? await buildSampleInvoiceHtml(await getInvoiceTemplate())
            : await buildSamplePoHtml(await getPoTemplate());
        break;
      default:
        throw new NotFoundError("That document");
    }
    if (format === "html") {
      return new NextResponse(doc.html, {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }
    const pdf = await renderPdf(doc.pdf);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `${download ? "attachment" : "inline"}; filename="${doc.filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof NotFoundError) return new NextResponse(err.message, { status: 404 });
    log.error({ err, kind, id, user: user.email }, "document generation failed");
    return new NextResponse("We couldn't generate this document. The error has been logged.", {
      status: 500,
    });
  }
}
