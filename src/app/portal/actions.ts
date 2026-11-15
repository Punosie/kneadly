"use server";
import { z } from "zod";
import { action } from "@/server/action";
import { UserError } from "@/server/errors";
import { isYmd } from "@/server/domain/dates";
import * as orders from "@/server/services/orders";
import * as catalogue from "@/server/services/catalogue";
import { requestPasswordReset } from "@/server/services/accounts";
import { saveImage } from "@/server/services/files";
import type { SessionUser } from "@/server/auth/session";
import { branchSchema, profileSchema } from "../admin/schemas";

const id = z.string().min(1);
const actor = (u: SessionUser): orders.Actor => ({ id: u.id, name: u.name, email: u.email, role: u.role, clientId: u.clientId });

export const placeOrder = action(
  "client.order.place",
  {
    access: "CLIENT",
    schema: z.object({
      deliveryDate: z.string().refine(isYmd, "Choose a delivery date."),
      notes: z.string().trim().max(500).optional(),
      lines: z
        .array(z.object({ branchId: id, productId: id, qty: z.number().int("Whole numbers only.").min(1).max(100_000) }))
        .min(1, "Add a quantity for at least one product.")
        .max(2000),
    }),
  },
  (input, c) => orders.placeOrder(c.tx, actor(c.user), input, c.after),
);

export const cancelOrder = action(
  "client.order.cancel",
  { access: "CLIENT", schema: z.object({ orderId: id, reason: z.string().trim().min(3, "Add a reason.").max(500) }) },
  (i, c) => orders.cancelOrder(c.tx, actor(c.user), i.orderId, i.reason, c.after),
);

export const cancelPo = action(
  "client.po.cancel",
  { access: "CLIENT", schema: z.object({ poId: id, reason: z.string().trim().min(3, "Add a reason.").max(500) }) },
  (i, c) => orders.cancelPo(c.tx, actor(c.user), i.poId, i.reason, c.after),
);

export const reportPayment = action(
  "client.invoice.reportPayment",
  {
    access: "CLIENT",
    schema: z.object({
      invoiceId: id,
      reference: z.string().trim().min(4, "Enter the UTR or payment reference.").max(60),
      note: z.string().trim().max(300).optional(),
    }),
  },
  (i, c) => orders.reportPayment(c.tx, actor(c.user), i, c.after),
);

export const confirmReceipt = action(
  "client.po.complete",
  { access: "CLIENT", schema: z.object({ poId: id, remark: z.string().trim().max(500).optional() }) },
  (i, c) => orders.completePo(c.tx, actor(c.user), i, c.after),
);

export const requestSuggested = action("client.product.request", { access: "CLIENT", schema: z.object({ productId: id }) }, (i, c) =>
  catalogue.requestSuggestedProduct(c.tx, actor(c.user), i.productId, c.after),
);

export const saveProfile = action("client.profile", { access: "CLIENT", schema: profileSchema }, (input, c) => {
  if (input.clientId !== c.user.clientId) throw new UserError("You can only edit your own company.");
  return catalogue.saveClientProfile(c.tx, actor(c.user), input, c.after);
});

export const saveBranch = action("client.branch.save", { access: "CLIENT", schema: branchSchema }, (input, c) => {
  if (input.clientId !== c.user.clientId) throw new UserError("You can only edit your own branches.");
  return catalogue.saveBranch(c.tx, actor(c.user), input, c.after);
});

export const setBranchActive = action(
  "client.branch.active",
  { access: "CLIENT", schema: z.object({ branchId: id, active: z.boolean() }) },
  (i, c) => catalogue.setBranchActive(c.tx, actor(c.user), c.user.clientId, i.branchId, i.active),
);

export const deleteBranch = action("client.branch.delete", { access: "CLIENT", schema: z.object({ branchId: id }) }, (i, c) =>
  catalogue.deleteBranch(c.tx, actor(c.user), c.user.clientId, i.branchId),
);

export const uploadLogo = action("client.logo", { access: "CLIENT", schema: z.instanceof(FormData) }, async (fd, c) => {
  const file = fd.get("file");
  if (!(file instanceof File)) throw new UserError("Choose an image file.");
  const logoPath = await saveImage(file, "logos");
  await catalogue.setClientLogo(c.tx, actor(c.user), c.user.clientId, logoPath);
  return { logoPath };
});

export const requestMyPasswordReset = action(
  "client.password.reset",
  { access: "CLIENT", schema: z.object({ note: z.string().trim().max(300).optional() }) },
  async (i, c) => {
    const open = await c.tx.passwordResetRequest.findFirst({ where: { userId: c.user.id, status: { in: ["REQUESTED", "APPROVED"] } } });
    if (open) throw new UserError("You already have a reset request in progress. The bakery will email you a link once it's approved.");
    await requestPasswordReset(c.tx, c.user.email, i.note, c.after);
  },
);
