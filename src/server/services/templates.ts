import "server-only";
import { z } from "zod";
import { db, type Tx } from "../db";

const vendorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  addressLines: z.array(z.string().trim().max(160)).min(1).max(5),
  gstin: z.string().trim().max(20),
  pan: z.string().trim().max(12),
  fssai: z.string().trim().max(20),
  stateName: z.string().trim().max(40),
  contactPerson: z.string().trim().max(80),
  contactEmail: z.string().trim().max(120),
  contactPhone: z.string().trim().max(60),
});

export const poTemplateSchema = z.object({
  vendor: vendorSchema,
  paymentTerms: z.string().trim().min(1).max(120),
  expiryDaysAfterDelivery: z.coerce.number().int().min(0).max(90),
  terms: z.array(z.string().trim().min(1).max(600)).max(15),
  footerNote: z.string().trim().max(240),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  showClientLogo: z.boolean(),
});
export type POTemplate = z.infer<typeof poTemplateSchema>;

export const invoiceTemplateSchema = z.object({
  vendor: vendorSchema,
  logoPath: z.string().max(200).nullable(),
  numberPrefix: z.string().trim().regex(/^[A-Z0-9]{1,6}$/, "1–6 capital letters or digits"),
  copyLabel: z.string().trim().max(30),
  bank: z.object({
    accountNo: z.string().trim().max(30),
    accountName: z.string().trim().max(80),
    bankName: z.string().trim().max(80),
    branchName: z.string().trim().max(80),
    ifsc: z.string().trim().max(15),
  }),
  certification: z.string().trim().max(400),
  declaration: z.string().trim().max(400),
  signatoryLabel: z.string().trim().max(80),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export type InvoiceTemplate = z.infer<typeof invoiceTemplateSchema>;

const VENDOR_DEFAULT: POTemplate["vendor"] = {
  name: "Wise Knead Bakes Private Limited",
  addressLines: [
    "719/639/130/1, 130/2, Hanumanthe Gowda Compound,",
    "Immadihalli Village, Bengaluru 560066, Karnataka",
  ],
  gstin: "29AADCW8308B1ZC",
  pan: "AADCW8308B",
  fssai: "11225333001370",
  stateName: "Karnataka",
  contactPerson: "Pradeepa R",
  contactEmail: "orders@wiseknead.demo",
  contactPhone: "9030438489",
};

export const DEFAULT_PO_TEMPLATE: POTemplate = {
  vendor: VENDOR_DEFAULT,
  paymentTerms: "As per agreed terms",
  expiryDaysAfterDelivery: 11,
  terms: [
    "Vendor shall comply with all applicable central, state, and local laws, Government orders, and regulations in fulfilling this Purchase Order (PO).",
    "Kindly note that the products are subject to verification at our end. We shall get back to you in case of any issues regarding quality, defects, or deficiencies.",
    "Vendor shall supply the products in compliance with any specifications and schedule as set forth in the PO. Time is of the essence.",
    "Vendor shall bear the risk of loss of products (including damage, shortages, etc.) until their receipt and acceptance by us.",
    "This PO shall be valid until the expiry date mentioned in the PO. Post expiry of the PO, the terms of the same shall not be binding on us.",
    "Payments will be made by us only if the Vendor issues a valid tax invoice in accordance with applicable laws.",
    "The invoice issued by the Vendor shall mandatorily incorporate the PO No., wherever applicable.",
    "The Invoiced Unit Cost must not exceed the PO Unit Cost. Any price adjustments must be finalized via a Revised PO before the invoice is generated.",
    "Vendor is responsible for ensuring HSN/SAC codes and GST rates match the PO exactly.",
    "Price escalations, freight surcharges, or additional fees not itemized within the Unit Cost of the PO will not be honored or paid.",
  ],
  footerNote: "This is an electronically generated document hence does not require any physical signature.",
  accent: "#1F4799",
  showClientLogo: true,
};

export const DEFAULT_INVOICE_TEMPLATE: InvoiceTemplate = {
  vendor: VENDOR_DEFAULT,
  logoPath: "/brand/craev-foods.png",
  numberPrefix: "S",
  copyLabel: "Original",
  bank: {
    accountNo: "44691641440",
    accountName: "WISE KNEADS BAKES",
    bankName: "STATE BANK OF INDIA",
    branchName: "PBB MALLESHWARAM",
    ifsc: "SBIN0004337",
  },
  certification: "We hereby certify that foods mentioned in this invoice is warranted to be of the nature and quality which it purports to be.",
  declaration: "I/We hereby certify that foods/foods mentioned in this invoice is/are warranted to be of the nature and quality which it/these purports/purported to be.",
  signatoryLabel: "Authorised Signatory",
  accent: "#1F4799",
};

type Client = Tx | typeof db;

export async function getPoTemplate(c: Client = db): Promise<POTemplate> {
  const row = await c.documentTemplate.findUnique({ where: { type: "PURCHASE_ORDER" } });
  const parsed = poTemplateSchema.safeParse(row?.data);
  return parsed.success ? parsed.data : DEFAULT_PO_TEMPLATE;
}

export async function getInvoiceTemplate(c: Client = db): Promise<InvoiceTemplate> {
  const row = await c.documentTemplate.findUnique({ where: { type: "INVOICE" } });
  const parsed = invoiceTemplateSchema.safeParse(row?.data);
  return parsed.success ? parsed.data : DEFAULT_INVOICE_TEMPLATE;
}

/** The vendor block snapshotted onto each PO when it is raised. */
export type VendorSnapshot = POTemplate["vendor"];
