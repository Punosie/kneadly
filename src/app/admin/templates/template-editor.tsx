"use client";
import { Download } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import type { InvoiceTemplate, POTemplate } from "@/server/services/templates";
import { saveTemplate } from "../actions";

type Props = { type: "PURCHASE_ORDER"; initial: POTemplate } | { type: "INVOICE"; initial: InvoiceTemplate };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-3 border-t border-line pt-5 first:border-0 first:pt-0 sm:grid-cols-2">
      <legend className="mb-1 text-[14px] font-semibold sm:col-span-2">{title}</legend>
      {children}
    </fieldset>
  );
}

function Text({ label, value, onChange, wide, hint }: { label: string; value: string; onChange: (v: string) => void; wide?: boolean; hint?: string }) {
  return (
    <Field label={label} hint={hint} className={wide ? "sm:col-span-2" : undefined}>
      {(id) => <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

export function TemplateEditor(props: Props) {
  // Both template shapes share the vendor block; the rest is per type.
  const [data, setData] = useState<POTemplate | InvoiceTemplate>(props.initial);
  const [html, setHtml] = useState<string>("");
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [termsText, setTermsText] = useState(props.type === "PURCHASE_ORDER" ? props.initial.terms.join("\n") : "");
  const { run, pending } = useAction(saveTemplate);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/docs/preview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: props.type, data }),
        });
        const text = await res.text();
        if (res.ok) {
          setHtml(text);
          setPreviewError(null);
        } else setPreviewError(text);
      } catch {
        setPreviewError("Preview unavailable. Check your connection.");
      }
    }, 450);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [data, props.type]);

  const set = (patch: Partial<POTemplate & InvoiceTemplate>) => {
    setData((d) => ({ ...d, ...patch }) as typeof d);
    setDirty(true);
  };
  const setVendor = (patch: Partial<POTemplate["vendor"]>) => set({ vendor: { ...data.vendor, ...patch } });
  const v = data.vendor;

  async function save() {
    const r =
      props.type === "PURCHASE_ORDER"
        ? await run({ type: "PURCHASE_ORDER", data: data as POTemplate }, { success: "Purchase order template saved" })
        : await run({ type: "INVOICE", data: data as InvoiceTemplate }, { success: "Invoice template saved" });
    if (r.ok) setDirty(false);
  }

  const po = props.type === "PURCHASE_ORDER" ? (data as POTemplate) : null;
  const inv = props.type === "INVOICE" ? (data as InvoiceTemplate) : null;

  return (
    <div className="grid gap-6 2xl:grid-cols-[minmax(440px,560px)_1fr] xl:grid-cols-[480px_1fr]">
      <div className="h-fit rounded-lg border border-line bg-paper p-6 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-120px)] xl:overflow-y-auto">
        <div className="grid gap-6">
          <Section title="Bakery details">
            <Text label="Company name" value={v.name} onChange={(x) => setVendor({ name: x })} wide />
            <Field label="Address (one line each)" className="sm:col-span-2">
              {(id) => (
                <Textarea id={id} rows={3} value={v.addressLines.join("\n")} onChange={(e) => setVendor({ addressLines: e.target.value.split("\n").slice(0, 5) })} />
              )}
            </Field>
            <Text label="GSTIN" value={v.gstin} onChange={(x) => setVendor({ gstin: x.toUpperCase() })} />
            <Text label="PAN" value={v.pan} onChange={(x) => setVendor({ pan: x.toUpperCase() })} />
            <Text label="FSSAI licence" value={v.fssai} onChange={(x) => setVendor({ fssai: x })} />
            <Text label="State" value={v.stateName} onChange={(x) => setVendor({ stateName: x })} />
            <Text label="Contact person" value={v.contactPerson} onChange={(x) => setVendor({ contactPerson: x })} />
            <Text label="Contact phone" value={v.contactPhone} onChange={(x) => setVendor({ contactPhone: x })} />
            <Text label="Contact email" value={v.contactEmail} onChange={(x) => setVendor({ contactEmail: x })} wide />
          </Section>

          {po ? (
            <>
              <Section title="Purchase order">
                <Text label="Payment terms" value={po.paymentTerms} onChange={(x) => set({ paymentTerms: x })} wide />
                <Text
                  label="PO expiry (days after delivery)"
                  value={String(po.expiryDaysAfterDelivery)}
                  onChange={(x) => set({ expiryDaysAfterDelivery: Math.max(0, Math.min(90, Number(x.replace(/\D/g, "")) || 0)) })}
                />
                <Field label="Accent colour">
                  {(id) => <Input id={id} type="color" value={po.accent} onChange={(e) => set({ accent: e.target.value })} className="h-10 p-1" />}
                </Field>
                <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
                  <input type="checkbox" className="size-4 accent-cobalt-600" checked={po.showClientLogo} onChange={(e) => set({ showClientLogo: e.target.checked })} />
                  Print the client&apos;s logo in the header
                </label>
              </Section>
              <Section title="Terms and conditions">
                <Field label="One term per line" hint={`${po.terms.length} terms`} className="sm:col-span-2">
                  {(id) => (
                    <Textarea
                      id={id}
                      rows={10}
                      value={termsText}
                      onChange={(e) => {
                        setTermsText(e.target.value);
                        set({ terms: e.target.value.split("\n").map((t) => t.trim()).filter(Boolean).slice(0, 15) });
                      }}
                    />
                  )}
                </Field>
                <Text label="Footer note" value={po.footerNote} onChange={(x) => set({ footerNote: x })} wide />
              </Section>
            </>
          ) : null}

          {inv ? (
            <>
              <Section title="Invoice">
                <Text label="Number prefix" value={inv.numberPrefix} onChange={(x) => set({ numberPrefix: x.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) })} hint={`Next invoices look like ${inv.numberPrefix || "S"}/26-27/0001`} />
                <Text label="Copy label" value={inv.copyLabel} onChange={(x) => set({ copyLabel: x })} />
                <Text label="Signatory label" value={inv.signatoryLabel} onChange={(x) => set({ signatoryLabel: x })} />
                <Field label="Accent colour">
                  {(id) => <Input id={id} type="color" value={inv.accent} onChange={(e) => set({ accent: e.target.value })} className="h-10 p-1" />}
                </Field>
              </Section>
              <Section title="Bank details">
                <Text label="Account number" value={inv.bank.accountNo} onChange={(x) => set({ bank: { ...inv.bank, accountNo: x } })} />
                <Text label="Account name" value={inv.bank.accountName} onChange={(x) => set({ bank: { ...inv.bank, accountName: x } })} />
                <Text label="Bank" value={inv.bank.bankName} onChange={(x) => set({ bank: { ...inv.bank, bankName: x } })} />
                <Text label="Branch" value={inv.bank.branchName} onChange={(x) => set({ bank: { ...inv.bank, branchName: x } })} />
                <Text label="IFSC" value={inv.bank.ifsc} onChange={(x) => set({ bank: { ...inv.bank, ifsc: x.toUpperCase() } })} />
              </Section>
              <Section title="Declarations">
                <Field label="Certification" className="sm:col-span-2">
                  {(id) => <Textarea id={id} rows={2} value={inv.certification} onChange={(e) => set({ certification: e.target.value })} />}
                </Field>
                <Field label="Declaration" className="sm:col-span-2">
                  {(id) => <Textarea id={id} rows={2} value={inv.declaration} onChange={(e) => set({ declaration: e.target.value })} />}
                </Field>
              </Section>
            </>
          ) : null}
        </div>
        <div className="sticky bottom-0 -mx-6 -mb-6 mt-6 flex items-center justify-between gap-3 border-t border-line bg-paper px-6 py-4">
          <span className="text-[13px] text-ink-3">{dirty ? "Unsaved changes" : "All changes saved"}</span>
          <div className="flex gap-2">
            <a
              href={`/api/docs/sample/${props.type === "INVOICE" ? "invoice" : "po"}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-line-strong px-3.5 text-sm font-medium hover:border-cobalt-500 hover:text-cobalt-700"
              title="Downloads the saved template with sample data"
            >
              <Download className="size-4" /> Sample PDF
            </a>
            <Button pending={pending} disabled={!dirty} onClick={save}>
              Save template
            </Button>
          </div>
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-2 flex items-center justify-between text-[13px] text-ink-3">
          <span>Live preview with sample data</span>
          {previewError ? <span className="text-brick">{previewError}</span> : null}
        </div>
        <ScaledPreview html={html} />
      </div>
    </div>
  );
}

const PAGE_W = 840; // A4 at 96 dpi plus the preview gutter
const PAGE_H = 1200;

/** Shows the A4 document at a scale that fits the column, so the whole page is visible. */
function ScaledPreview({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.8);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / PAGE_W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="overflow-hidden rounded-lg border border-line bg-[#e9ecf2]" style={{ height: PAGE_H * scale }}>
      {html ? (
        <iframe
          title="Template preview"
          srcDoc={html}
          sandbox=""
          style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${scale})`, transformOrigin: "top left", border: 0 }}
        />
      ) : (
        <div className="skeleton m-6 h-[600px]" />
      )}
    </div>
  );
}
