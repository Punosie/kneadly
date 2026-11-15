import { getInvoiceTemplate, getPoTemplate } from "@/server/services/templates";
import { PageHeader, TabLinks } from "@/components/ui/misc";
import { TemplateEditor } from "./template-editor";

export const metadata = { title: "Templates" };

export default async function Templates({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const tab = sp.tab === "invoice" ? "invoice" : "po";
  const [po, invoice] = await Promise.all([getPoTemplate(), getInvoiceTemplate()]);
  return (
    <>
      <PageHeader
        title="Document templates"
        subtitle="Edit what prints on purchase orders and tax invoices. Changes apply to every document generated after you save; the layout follows your existing formats."
      />
      <TabLinks
        current={tab}
        tabs={[
          { key: "po", label: "Purchase order", href: "?tab=po" },
          { key: "invoice", label: "Tax invoice", href: "?tab=invoice" },
        ]}
      />
      {tab === "po" ? <TemplateEditor key="po" type="PURCHASE_ORDER" initial={po} /> : <TemplateEditor key="inv" type="INVOICE" initial={invoice} />}
    </>
  );
}
