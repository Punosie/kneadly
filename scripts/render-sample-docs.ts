/** Dev helper: renders a seeded PO, gross PO and invoice to PDFs in the given folder. */
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "@/server/db";
import { buildGrossPoHtml, buildInvoiceHtml, buildPoHtml } from "@/server/documents/build";
import { renderPdf } from "@/server/documents/pdf";

async function main() {
  const out = process.argv[2] ?? "tmp-docs";
  await fs.mkdir(out, { recursive: true });
  const admin = await db.user.findFirstOrThrow({
    where: { role: "ADMIN" },
    include: { client: true },
  });
  const inv = await db.invoice.findFirstOrThrow({
    where: { po: { interState: false, revision: 0 } },
    orderBy: { issuedAt: "desc" },
    include: { po: true },
  });
  const revised = await db.purchaseOrder.findFirstOrThrow({
    where: { revision: { gt: 0 } },
    orderBy: { createdAt: "desc" },
  });
  const igst = await db.purchaseOrder.findFirstOrThrow({
    where: { interState: true, invoice: { isNot: null } },
    orderBy: { createdAt: "desc" },
    include: { invoice: true },
  });
  const docs = [
    await buildPoHtml(admin, inv.poId),
    await buildPoHtml(admin, revised.id),
    await buildGrossPoHtml(admin, revised.orderId),
    await buildInvoiceHtml(admin, inv.id),
    await buildInvoiceHtml(admin, igst.invoice!.id),
  ];
  for (const d of docs) {
    await fs.writeFile(path.join(out, d.filename.replaceAll("/", "-")), await renderPdf(d.pdf));
    console.log("wrote", d.filename);
  }
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
