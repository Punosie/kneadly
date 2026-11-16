"use server";
import { z } from "zod";
import { action } from "@/server/action";
import { UserError } from "@/server/errors";
import { hashPassword, passwordProblem } from "@/server/auth/crypto";
import { isYmd } from "@/server/domain/dates";
import { GST_RATES_BPS } from "@/server/domain/gst";
import * as orders from "@/server/services/orders";
import * as accounts from "@/server/services/accounts";
import * as catalogue from "@/server/services/catalogue";
import { saveImage } from "@/server/services/files";
import { audit } from "@/server/services/notify";
import { invoiceTemplateSchema, poTemplateSchema } from "@/server/services/templates";
import type { SessionUser } from "@/server/auth/session";
import { branchSchema, phone, profileSchema } from "./schemas";

const id = z.string().min(1);
const reason = (what = "a reason") => z.string().trim().min(3, `Add ${what}.`).max(500);
const ymd = z.string().refine(isYmd, "Choose a valid date.");
const actor = (u: SessionUser): orders.Actor => ({ id: u.id, name: u.name, email: u.email, role: u.role, clientId: u.clientId });

// ───────────── orders ─────────────

export const acceptPo = action("admin.po.accept", { access: "ADMIN", schema: z.object({ poId: id }) }, ({ poId }, c) =>
  orders.acceptPo(c.tx, actor(c.user), poId, c.after),
);

export const acceptAll = action("admin.order.acceptAll", { access: "ADMIN", schema: z.object({ orderId: id }) }, ({ orderId }, c) =>
  orders.acceptAllPending(c.tx, actor(c.user), orderId, c.after),
);

export const revisePo = action(
  "admin.po.revise",
  {
    access: "ADMIN",
    schema: z.object({
      poId: id,
      note: z.string().trim().max(500),
      lines: z.array(z.object({ lineId: id, approvedQty: z.number().int("Whole numbers only.").min(0) })).min(1),
    }),
  },
  (input, c) => orders.revisePo(c.tx, actor(c.user), input, c.after),
);

export const rejectPo = action("admin.po.reject", { access: "ADMIN", schema: z.object({ poId: id, reason: reason() }) }, (i, c) =>
  orders.rejectPo(c.tx, actor(c.user), i.poId, i.reason, c.after),
);

export const rejectAll = action("admin.order.rejectAll", { access: "ADMIN", schema: z.object({ orderId: id, reason: reason() }) }, (i, c) =>
  orders.rejectAllPending(c.tx, actor(c.user), i.orderId, i.reason, c.after),
);

export const preparePo = action("admin.po.prepare", { access: "ADMIN", schema: z.object({ poId: id }) }, ({ poId }, c) =>
  orders.preparePo(c.tx, actor(c.user), poId, c.after),
);

export const confirmPayment = action("admin.invoice.paid", { access: "ADMIN", schema: z.object({ invoiceId: id }) }, ({ invoiceId }, c) =>
  orders.confirmPayment(c.tx, actor(c.user), invoiceId, c.after),
);

export const dispatchPo = action(
  "admin.po.dispatch",
  {
    access: "ADMIN",
    schema: z.object({
      poId: id,
      transporterId: z.string().min(1, "Choose a transporter."),
      vehicleNo: z.string().trim().min(4, "Enter the vehicle number.").max(15),
      eWayBillNo: z.string().trim().max(20).optional(),
      lrNo: z.string().trim().max(30).optional(),
      lrDate: z.string().optional(),
    }),
  },
  (input, c) => orders.dispatchPo(c.tx, actor(c.user), { ...input, lrDate: input.lrDate || undefined }, c.after),
);

export const deliverPo = action("admin.po.deliver", { access: "ADMIN", schema: z.object({ poId: id }) }, ({ poId }, c) =>
  orders.deliverPo(c.tx, actor(c.user), poId, c.after),
);

export const cancelPo = action("admin.po.cancel", { access: "ADMIN", schema: z.object({ poId: id, reason: reason() }) }, (i, c) =>
  orders.cancelPo(c.tx, actor(c.user), i.poId, i.reason, c.after),
);

export const cancelOrder = action("admin.order.cancel", { access: "ADMIN", schema: z.object({ orderId: id, reason: reason() }) }, (i, c) =>
  orders.cancelOrder(c.tx, actor(c.user), i.orderId, i.reason, c.after),
);

export const delayPo = action(
  "admin.po.delay",
  { access: "ADMIN", schema: z.object({ poId: id, reason: reason(), until: ymd }) },
  (i, c) => orders.delayPo(c.tx, actor(c.user), i, c.after),
);

export const delayOrder = action(
  "admin.order.delay",
  { access: "ADMIN", schema: z.object({ orderId: id, reason: reason(), until: ymd }) },
  (i, c) => orders.delayOrder(c.tx, actor(c.user), i, c.after),
);

export const clearDelay = action("admin.po.clearDelay", { access: "ADMIN", schema: z.object({ poId: id }) }, ({ poId }, c) =>
  orders.clearDelay(c.tx, actor(c.user), poId, c.after),
);

// ───────────── clients & onboarding ─────────────

export const inviteClient = action(
  "admin.client.invite",
  {
    access: "ADMIN",
    schema: z.object({
      legalName: z.string().trim().min(2, "Enter the company's legal name.").max(160),
      displayName: z.string().trim().max(60).optional(),
      primaryBranchName: z.string().trim().min(2, "Name the primary branch.").max(80),
      primaryBranchCity: z.string().trim().max(60).optional(),
      contactName: z.string().trim().min(2, "Enter the contact's name.").max(80),
      contactPhone: phone,
      email: z.string().trim().toLowerCase().email("Enter a valid email address."),
      sendEmail: z.boolean(),
    }),
  },
  (input, c) => accounts.createClientInvite(c.tx, actor(c.user), input, c.after),
);

export const regenerateInvite = action(
  "admin.client.invite.regenerate",
  { access: "ADMIN", schema: z.object({ clientId: id, send: z.boolean() }) },
  (i, c) => accounts.regenerateInvite(c.tx, actor(c.user), i.clientId, i.send, c.after),
);

export const approveClient = action("admin.client.approve", { access: "ADMIN", schema: z.object({ clientId: id }) }, ({ clientId }, c) =>
  accounts.approveClient(c.tx, actor(c.user), clientId, c.after),
);

export const declineClient = action("admin.client.decline", { access: "ADMIN", schema: z.object({ clientId: id, reason: reason() }) }, (i, c) =>
  accounts.declineClient(c.tx, actor(c.user), i.clientId, i.reason, c.after),
);

export const setClientSuspended = action(
  "admin.client.suspend",
  { access: "ADMIN", schema: z.object({ clientId: id, suspended: z.boolean() }) },
  (i, c) => accounts.setClientSuspended(c.tx, actor(c.user), i.clientId, i.suspended),
);

export const saveClientProfile = action("admin.client.profile", { access: "ADMIN", schema: profileSchema }, (input, c) =>
  catalogue.saveClientProfile(c.tx, actor(c.user), input, c.after),
);

export const saveBranch = action("admin.branch.save", { access: "ADMIN", schema: branchSchema }, (input, c) =>
  catalogue.saveBranch(c.tx, actor(c.user), input, c.after),
);

export const setBranchActive = action(
  "admin.branch.active",
  { access: "ADMIN", schema: z.object({ clientId: id, branchId: id, active: z.boolean() }) },
  (i, c) => catalogue.setBranchActive(c.tx, actor(c.user), i.clientId, i.branchId, i.active),
);

export const makePrimaryBranch = action(
  "admin.branch.primary",
  { access: "ADMIN", schema: z.object({ clientId: id, branchId: id }) },
  (i, c) => catalogue.makePrimaryBranch(c.tx, actor(c.user), i.clientId, i.branchId),
);

export const setClientProduct = action(
  "admin.client.product",
  {
    access: "ADMIN",
    schema: z.object({
      clientId: id,
      productId: id,
      kind: z.enum(["OFFERED", "SUGGESTED"]),
      pricePaise: z.number().int().min(1, "Price must be more than zero.").max(10_000_000).nullable().optional(),
      clientItemName: z.string().trim().max(120).nullable().optional(),
      clientSku: z.string().trim().max(40).nullable().optional(),
    }),
  },
  (input, c) => catalogue.setClientProduct(c.tx, actor(c.user), input),
);

export const removeClientProduct = action(
  "admin.client.product.remove",
  { access: "ADMIN", schema: z.object({ clientId: id, productId: id }) },
  (i, c) => catalogue.removeClientProduct(c.tx, actor(c.user), i.clientId, i.productId),
);

// ───────────── products ─────────────

const productSchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,30}$/, "Letters, digits and dashes, 3–30 characters."),
  name: z.string().trim().min(2, "Name the product.").max(120),
  category: z.string().trim().min(2, "Choose a category.").max(60),
  description: z.string().trim().min(5, "Add a short description.").max(600),
  ingredients: z.string().trim().min(3, "List the ingredients.").max(1000),
  allergens: z.string().trim().max(300).optional(),
  uom: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/, "Like EA, KG or PKT."),
  netWeightG: z.number().int().min(1).max(100_000).nullable().optional(),
  hsn: z.string().trim().regex(/^\d{4,8}$/, "HSN is 4 to 8 digits."),
  gstRateBps: z.number().refine((n) => (GST_RATES_BPS as readonly number[]).includes(n), "Choose a GST rate."),
  basePricePaise: z.number().int().min(1, "Price must be more than zero.").max(10_000_000),
  mrpPaise: z.number().int().min(1).max(10_000_000).nullable().optional(),
  shelfLifeHours: z.number().int().min(1, "Shelf life must be at least 1 hour.").max(24 * 365),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const saveProduct = action("admin.product.save", { access: "ADMIN", schema: productSchema }, (input, c) =>
  catalogue.saveProduct(c.tx, actor(c.user), input),
);

/** Image uploads come as FormData: { productId | clientId, file }. */
export const uploadProductImage = action(
  "admin.product.image",
  { access: "ADMIN", schema: z.instanceof(FormData) },
  async (fd, c) => {
    const productId = String(fd.get("productId") ?? "");
    const file = fd.get("file");
    if (!(file instanceof File)) throw new UserError("Choose an image file.");
    const product = await c.tx.product.findUnique({ where: { id: productId } });
    if (!product) throw new UserError("Save the product first, then add a photo.");
    const imagePath = await saveImage(file, "products");
    await c.tx.product.update({ where: { id: productId }, data: { imagePath } });
    await audit(c.tx, c.user, "product.image", "Product", productId);
    return { imagePath };
  },
);

export const uploadClientLogo = action("admin.client.logo", { access: "ADMIN", schema: z.instanceof(FormData) }, async (fd, c) => {
  const clientId = String(fd.get("clientId") ?? "");
  const file = fd.get("file");
  if (!(file instanceof File)) throw new UserError("Choose an image file.");
  const logoPath = await saveImage(file, "logos");
  await catalogue.setClientLogo(c.tx, actor(c.user), clientId, logoPath);
  return { logoPath };
});

// ───────────── transporters, templates, requests, staff ─────────────

export const saveTransporter = action(
  "admin.transporter.save",
  {
    access: "ADMIN",
    schema: z.object({
      id: z.string().optional(),
      name: z.string().trim().min(2, "Name the transporter.").max(120),
      contactName: z.string().trim().max(80).optional(),
      phone: z.string().trim().max(15).optional(),
      gstin: z.string().trim().max(15).optional(),
      defaultVehicleNo: z.string().trim().max(15).optional(),
      isActive: z.boolean(),
    }),
  },
  (input, c) => catalogue.saveTransporter(c.tx, actor(c.user), input),
);

export const saveTemplate = action(
  "admin.template.save",
  {
    access: "ADMIN",
    schema: z.discriminatedUnion("type", [
      z.object({ type: z.literal("PURCHASE_ORDER"), data: poTemplateSchema }),
      z.object({ type: z.literal("INVOICE"), data: invoiceTemplateSchema }),
    ]),
  },
  async (input, c) => {
    await c.tx.documentTemplate.upsert({
      where: { type: input.type },
      create: { type: input.type, data: input.data, updatedById: c.user.id },
      update: { data: input.data, updatedById: c.user.id },
    });
    await audit(c.tx, c.user, "template.save", "DocumentTemplate", input.type);
  },
);

// No automatic refresh: it would drop this request's row, and with it the dialog showing the reset
// link, in the same update. ResetActions refreshes once that dialog is closed.
export const approveReset = action(
  "admin.reset.approve",
  { access: "ADMIN", schema: z.object({ requestId: id, send: z.boolean() }), refresh: false },
  (i, c) => accounts.approvePasswordReset(c.tx, actor(c.user), i.requestId, i.send, c.after),
);

export const declineReset = action("admin.reset.decline", { access: "ADMIN", schema: z.object({ requestId: id, reason: reason() }) }, (i, c) =>
  accounts.declinePasswordReset(c.tx, actor(c.user), i.requestId, i.reason),
);

export const addStaff = action(
  "admin.staff.add",
  {
    access: "ADMIN",
    schema: z.object({
      name: z.string().trim().min(2, "Enter a name.").max(80),
      email: z.string().trim().toLowerCase().email("Enter a valid email address."),
      password: z.string(),
    }),
  },
  async (input, c) => {
    const problem = passwordProblem(input.password);
    if (problem) throw new UserError(problem, { password: problem });
    const existing = await c.tx.user.findUnique({ where: { email: input.email } });
    if (existing) throw new UserError("Someone already has an account with this email.", { email: "Already registered." });
    const u = await c.tx.user.create({
      data: { name: input.name, email: input.email, role: "ADMIN", passwordHash: await hashPassword(input.password) },
    });
    await audit(c.tx, c.user, "staff.add", "User", u.id);
  },
);

export const setStaffActive = action(
  "admin.staff.active",
  { access: "ADMIN", schema: z.object({ userId: id, active: z.boolean() }) },
  async (i, c) => {
    if (i.userId === c.user.id) throw new UserError("You can't deactivate your own account.");
    const u = await c.tx.user.findFirst({ where: { id: i.userId, role: "ADMIN" } });
    if (!u) throw new UserError("That staff account doesn't exist.");
    await c.tx.user.update({ where: { id: u.id }, data: { isActive: i.active } });
    if (!i.active) await c.tx.session.deleteMany({ where: { userId: u.id } });
    await audit(c.tx, c.user, i.active ? "staff.activate" : "staff.deactivate", "User", u.id);
  },
);
