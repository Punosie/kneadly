import { z } from "zod";
import { INDIAN_STATES } from "@/server/services/address";

/** Shared input schemas for client profile and branch forms (used by bakery and client actions). */
const id = z.string().min(1);
export const phone = z.string().trim().regex(/^[0-9+\-\s]{8,15}$/, "Enter a valid phone number.");
export const stateCode = z.string().refine((s) => INDIAN_STATES.some((x) => x.code === s), "Choose a state.");
export const pincode = z.string().trim().regex(/^\d{6}$/, "PIN code is 6 digits.");

export const profileSchema = z.object({
  clientId: id,
  legalName: z.string().trim().min(2).max(160),
  displayName: z.string().trim().min(2).max(60),
  primaryContactName: z.string().trim().min(2, "Enter the contact's name.").max(80),
  primaryContactPhone: phone,
  addressLine1: z.string().trim().min(3, "Address is required.").max(160),
  addressLine2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(2, "City is required.").max(80),
  district: z.string().trim().max(80).optional(),
  stateCode,
  pincode,
  gstin: z.string().trim().max(15).optional(),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .refine((p) => !p || /^[A-Z]{5}\d{4}[A-Z]$/.test(p), "PAN looks like ABCDE1234F."),
  bankAccountNo: z.string().trim().regex(/^\d{6,18}$/, "Account number is 6 to 18 digits."),
  bankAccountName: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(2).max(80),
  bankBranchName: z.string().trim().min(2).max(80),
  bankIfsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks like SBIN0004337."),
});

export const branchSchema = z.object({
  clientId: id,
  id: z.string().optional(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, "2–6 letters or digits."),
  name: z.string().trim().min(2, "Name the branch.").max(80),
  addressLine1: z.string().trim().min(3, "Address is required.").max(160),
  addressLine2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(2, "City is required.").max(80),
  district: z.string().trim().max(80).optional(),
  stateCode,
  pincode,
  gstin: z.string().trim().max(15).optional(),
  contactName: z.string().trim().max(80).optional(),
  contactPhone: z.string().trim().max(15).optional(),
});

