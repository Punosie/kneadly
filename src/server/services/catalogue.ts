import "server-only";
import type { Tx } from "../db";
import { now } from "../domain/clock";
import { NotFoundError, UserError } from "../errors";
import { isValidGstin, stateCodeFromGstin } from "../domain/gst";
import { stateName } from "./address";
import { audit, notifyAdmins } from "./notify";
import type { Actor } from "./orders";

type After = (fn: () => Promise<unknown>) => void;

// ───────────────────────── products ─────────────────────────

export interface ProductInput {
  id?: string;
  code: string;
  name: string;
  category: string;
  description: string;
  ingredients: string;
  allergens?: string;
  uom: string;
  netWeightG?: number | null;
  hsn: string;
  gstRateBps: number;
  basePricePaise: number;
  mrpPaise?: number | null;
  shelfLifeHours: number;
  status: "ACTIVE" | "INACTIVE";
  imagePath?: string | null;
}

export async function saveProduct(tx: Tx, actor: Actor, input: ProductInput) {
  const code = input.code.trim().toUpperCase();
  const clash = await tx.product.findFirst({ where: { code, ...(input.id ? { id: { not: input.id } } : {}) } });
  if (clash) throw new UserError(`Product code ${code} is already used by ${clash.name}.`, { code: "Already in use." });
  if (input.mrpPaise != null && input.mrpPaise < input.basePricePaise) {
    throw new UserError("MRP can't be lower than the price.", { mrpPaise: "Must be at least the price." });
  }
  const data = {
    code,
    name: input.name.trim(),
    category: input.category.trim(),
    description: input.description.trim(),
    ingredients: input.ingredients.trim(),
    allergens: input.allergens?.trim() || null,
    uom: input.uom.trim().toUpperCase(),
    netWeightG: input.netWeightG ?? null,
    hsn: input.hsn.trim(),
    gstRateBps: input.gstRateBps,
    basePricePaise: input.basePricePaise,
    mrpPaise: input.mrpPaise ?? null,
    shelfLifeHours: input.shelfLifeHours,
    status: input.status,
    ...(input.imagePath !== undefined ? { imagePath: input.imagePath } : {}),
  };
  const product = input.id
    ? await tx.product.update({ where: { id: input.id }, data })
    : await tx.product.create({ data });
  await audit(tx, actor, input.id ? "product.update" : "product.create", "Product", product.id, { code });
  return { id: product.id };
}

// ───────────────────────── per-client product lists ─────────────────────────

export interface ClientProductInput {
  clientId: string;
  productId: string;
  kind: "OFFERED" | "SUGGESTED";
  pricePaise?: number | null;
  clientItemName?: string | null;
  clientSku?: string | null;
}

export async function setClientProduct(tx: Tx, actor: Actor, input: ClientProductInput) {
  const [client, product] = await Promise.all([
    tx.client.findUnique({ where: { id: input.clientId } }),
    tx.product.findUnique({ where: { id: input.productId } }),
  ]);
  if (!client) throw new NotFoundError("That client");
  if (!product) throw new NotFoundError("That product");
  const existing = await tx.clientProduct.findUnique({ where: { clientId_productId: { clientId: client.id, productId: product.id } } });
  if (product.status !== "ACTIVE" && (!existing || existing.kind !== input.kind)) {
    throw new UserError(`${product.name} is inactive. Only active products can be added to a client's list.`);
  }
  const data = {
    kind: input.kind,
    pricePaise: input.pricePaise ?? null,
    clientItemName: input.clientItemName?.trim() || null,
    clientSku: input.clientSku?.trim() || null,
    ...(input.kind === "OFFERED" ? { requestedAt: null } : {}),
  };
  if (existing) {
    await tx.clientProduct.update({ where: { id: existing.id }, data });
  } else {
    const max = await tx.clientProduct.aggregate({ where: { clientId: client.id }, _max: { sortOrder: true } });
    await tx.clientProduct.create({ data: { ...data, clientId: client.id, productId: product.id, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
  }
  await audit(tx, actor, `client.product.${input.kind.toLowerCase()}`, "Client", client.id, { productId: product.id });
}

export async function removeClientProduct(tx: Tx, actor: Actor, clientId: string, productId: string) {
  const r = await tx.clientProduct.deleteMany({ where: { clientId, productId } });
  if (r.count === 0) throw new NotFoundError("That product isn't on this client's list");
  await audit(tx, actor, "client.product.remove", "Client", clientId, { productId });
}

/** Client asks to start ordering a product the bakery suggested. */
export async function requestSuggestedProduct(tx: Tx, actor: Actor, productId: string, after: After) {
  if (!actor.clientId) throw new UserError("Only client accounts can request products.");
  const cp = await tx.clientProduct.findUnique({
    where: { clientId_productId: { clientId: actor.clientId, productId } },
    include: { product: true, client: true },
  });
  if (!cp || cp.kind !== "SUGGESTED") throw new NotFoundError("That suggestion");
  if (cp.requestedAt) throw new UserError("You've already asked for this product. The bakery will add it to your list.");
  await tx.clientProduct.update({ where: { id: cp.id }, data: { requestedAt: now() } });
  await notifyAdmins(
    tx,
    {
      type: "product.requested",
      title: `${cp.client.displayName} wants to order ${cp.product.name}`,
      body: "They asked to add this suggested product to their list. Set a price and add it from the client's product list.",
      href: `/admin/clients/${cp.clientId}?tab=products`,
    },
    after,
  );
}

// ───────────────────────── branches ─────────────────────────

export interface BranchInput {
  clientId: string;
  id?: string;
  code: string;
  name: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district?: string;
  stateCode: string;
  pincode: string;
  gstin?: string;
  contactName?: string;
  contactPhone?: string;
}

export async function saveBranch(tx: Tx, actor: Actor, input: BranchInput, after: After) {
  if (actor.role === "CLIENT" && actor.clientId !== input.clientId) throw new NotFoundError("That client");
  const code = input.code.trim().toUpperCase();
  const clash = await tx.branch.findFirst({ where: { clientId: input.clientId, code, ...(input.id ? { id: { not: input.id } } : {}) } });
  if (clash) throw new UserError(`Code ${code} is already used by ${clash.name}.`, { code: "Already used by another branch." });
  const gstin = input.gstin?.trim().toUpperCase() || null;
  if (gstin) {
    if (!isValidGstin(gstin)) throw new UserError("That GSTIN doesn't look right.", { gstin: "15 characters, e.g. 29AADCW8308B1ZC." });
    if (stateCodeFromGstin(gstin) !== input.stateCode) {
      throw new UserError("The GSTIN belongs to a different state than the address.", { gstin: "GSTIN state doesn't match the address state." });
    }
  }
  const state = stateName(input.stateCode);
  if (!state) throw new UserError("Choose a state.", { stateCode: "Choose a state." });
  const data = {
    code,
    name: input.name.trim(),
    addressLine1: input.addressLine1.trim(),
    addressLine2: input.addressLine2?.trim() || null,
    city: input.city.trim(),
    district: input.district?.trim() || null,
    state,
    stateCode: input.stateCode,
    pincode: input.pincode.trim(),
    gstin,
    contactName: input.contactName?.trim() || null,
    contactPhone: input.contactPhone?.trim() || null,
  };
  let branchId: string;
  if (input.id) {
    const existing = await tx.branch.findFirst({ where: { id: input.id, clientId: input.clientId } });
    if (!existing) throw new NotFoundError("That branch");
    await tx.branch.update({ where: { id: existing.id }, data });
    branchId = existing.id;
  } else {
    const b = await tx.branch.create({ data: { ...data, clientId: input.clientId } });
    branchId = b.id;
  }
  await audit(tx, actor, input.id ? "branch.update" : "branch.create", "Branch", branchId, { clientId: input.clientId, code });
  if (actor.role === "CLIENT") {
    const client = await tx.client.findUniqueOrThrow({ where: { id: input.clientId } });
    await notifyAdmins(
      tx,
      {
        type: "client.branch_changed",
        title: `${client.displayName} ${input.id ? "updated" : "added"} branch ${data.name}`,
        body: `${data.name} (${code}), ${data.city}${gstin ? `, GSTIN ${gstin}` : ""}.`,
        href: `/admin/clients/${input.clientId}?tab=branches`,
      },
      after,
    );
  }
  return { branchId };
}

export async function setBranchActive(tx: Tx, actor: Actor, clientId: string, branchId: string, active: boolean) {
  if (actor.role === "CLIENT" && actor.clientId !== clientId) throw new NotFoundError("That branch");
  const branch = await tx.branch.findFirst({ where: { id: branchId, clientId } });
  if (!branch) throw new NotFoundError("That branch");
  if (!active) {
    const activeCount = await tx.branch.count({ where: { clientId, isActive: true } });
    if (activeCount <= 1 && branch.isActive) throw new UserError("Keep at least one active branch.");
    if (branch.isPrimary) throw new UserError("The primary branch can't be deactivated. Make another branch primary first.");
  }
  await tx.branch.update({ where: { id: branch.id }, data: { isActive: active } });
  await audit(tx, actor, active ? "branch.activate" : "branch.deactivate", "Branch", branch.id);
}

export async function makePrimaryBranch(tx: Tx, actor: Actor, clientId: string, branchId: string) {
  if (actor.role === "CLIENT" && actor.clientId !== clientId) throw new NotFoundError("That branch");
  const branch = await tx.branch.findFirst({ where: { id: branchId, clientId, isActive: true } });
  if (!branch) throw new NotFoundError("That branch");
  await tx.branch.updateMany({ where: { clientId }, data: { isPrimary: false } });
  await tx.branch.update({ where: { id: branch.id }, data: { isPrimary: true } });
  await audit(tx, actor, "branch.primary", "Branch", branch.id);
}

/** Branches with purchase orders can't be deleted (records must stay intact); deactivate instead. */
export async function deleteBranch(tx: Tx, actor: Actor, clientId: string, branchId: string) {
  if (actor.role === "CLIENT" && actor.clientId !== clientId) throw new NotFoundError("That branch");
  const branch = await tx.branch.findFirst({ where: { id: branchId, clientId }, include: { _count: { select: { purchaseOrders: true } } } });
  if (!branch) throw new NotFoundError("That branch");
  if (branch.isPrimary) throw new UserError("The primary branch can't be deleted.");
  if (branch._count.purchaseOrders > 0) throw new UserError("This branch has orders on record, so it can only be deactivated.");
  await tx.branch.delete({ where: { id: branch.id } });
  await audit(tx, actor, "branch.delete", "Branch", branch.id);
}

// ───────────────────────── client profile ─────────────────────────

export interface ClientProfileInput {
  clientId: string;
  legalName: string;
  displayName: string;
  primaryContactName: string;
  primaryContactPhone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district?: string;
  stateCode: string;
  pincode: string;
  gstin?: string;
  pan?: string;
  bankAccountNo: string;
  bankAccountName: string;
  bankName: string;
  bankBranchName: string;
  bankIfsc: string;
}

export async function saveClientProfile(tx: Tx, actor: Actor, input: ClientProfileInput, after: After) {
  if (actor.role === "CLIENT" && actor.clientId !== input.clientId) throw new NotFoundError("That client");
  const gstin = input.gstin?.trim().toUpperCase() || null;
  if (gstin && !isValidGstin(gstin)) throw new UserError("That GSTIN doesn't look right.", { gstin: "15 characters, e.g. 29AADCW8308B1ZC." });
  if (gstin && stateCodeFromGstin(gstin) !== input.stateCode) {
    throw new UserError("The GSTIN belongs to a different state than the address.", { gstin: "GSTIN state doesn't match the address state." });
  }
  const state = stateName(input.stateCode);
  if (!state) throw new UserError("Choose a state.", { stateCode: "Choose a state." });
  const before = await tx.client.findUnique({ where: { id: input.clientId } });
  if (!before) throw new NotFoundError("That client");
  const data = {
    legalName: input.legalName.trim(),
    displayName: input.displayName.trim(),
    primaryContactName: input.primaryContactName.trim(),
    primaryContactPhone: input.primaryContactPhone.trim(),
    addressLine1: input.addressLine1.trim(),
    addressLine2: input.addressLine2?.trim() || null,
    city: input.city.trim(),
    district: input.district?.trim() || null,
    state,
    stateCode: input.stateCode,
    pincode: input.pincode.trim(),
    gstin,
    pan: input.pan?.trim().toUpperCase() || null,
    bankAccountNo: input.bankAccountNo.trim(),
    bankAccountName: input.bankAccountName.trim(),
    bankName: input.bankName.trim(),
    bankBranchName: input.bankBranchName.trim(),
    bankIfsc: input.bankIfsc.trim().toUpperCase(),
  };
  await tx.client.update({ where: { id: input.clientId }, data });
  const changed = (Object.keys(data) as Array<keyof typeof data>).filter((k) => (before[k] ?? null) !== (data[k] ?? null));
  await audit(tx, actor, "client.profile.update", "Client", input.clientId, { changed });
  if (actor.role === "CLIENT" && changed.length > 0) {
    await notifyAdmins(
      tx,
      {
        type: "client.profile_changed",
        title: `${data.displayName} updated their profile`,
        body: `Changed: ${changed.map(humanField).join(", ")}.`,
        href: `/admin/clients/${input.clientId}`,
      },
      after,
    );
  }
}

function humanField(k: string): string {
  return (
    {
      legalName: "legal name",
      displayName: "display name",
      primaryContactName: "contact name",
      primaryContactPhone: "contact phone",
      addressLine1: "address",
      addressLine2: "address",
      city: "city",
      district: "district",
      state: "state",
      stateCode: "state",
      pincode: "PIN code",
      gstin: "GSTIN",
      pan: "PAN",
      bankAccountNo: "bank account number",
      bankAccountName: "bank account name",
      bankName: "bank name",
      bankBranchName: "bank branch",
      bankIfsc: "IFSC",
    } as Record<string, string>
  )[k] ?? k;
}

export async function setClientLogo(tx: Tx, actor: Actor, clientId: string, logoPath: string | null) {
  if (actor.role === "CLIENT" && actor.clientId !== clientId) throw new NotFoundError("That client");
  await tx.client.update({ where: { id: clientId }, data: { logoPath } });
  await audit(tx, actor, "client.logo", "Client", clientId);
}

// ───────────────────────── transporters ─────────────────────────

export interface TransporterInput {
  id?: string;
  name: string;
  contactName?: string;
  phone?: string;
  gstin?: string;
  defaultVehicleNo?: string;
  isActive: boolean;
}

export async function saveTransporter(tx: Tx, actor: Actor, input: TransporterInput) {
  const gstin = input.gstin?.trim().toUpperCase() || null;
  if (gstin && !isValidGstin(gstin)) throw new UserError("That GSTIN doesn't look right.", { gstin: "15 characters, e.g. 29AADCW8308B1ZC." });
  const data = {
    name: input.name.trim(),
    contactName: input.contactName?.trim() || null,
    phone: input.phone?.trim() || null,
    gstin,
    defaultVehicleNo: input.defaultVehicleNo?.trim().toUpperCase() || null,
    isActive: input.isActive,
  };
  const t = input.id ? await tx.transporter.update({ where: { id: input.id }, data }) : await tx.transporter.create({ data });
  await audit(tx, actor, input.id ? "transporter.update" : "transporter.create", "Transporter", t.id);
  return { id: t.id };
}
