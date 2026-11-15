import "server-only";
import { now } from "../domain/clock";
import { randomBytes } from "node:crypto";
import type { Tx } from "../db";
import { UserError, NotFoundError } from "../errors";
import { hashPassword, hashToken, newToken, passwordProblem } from "../auth/crypto";
import { clientCode, suggestBranchCode } from "../domain/numbering";
import { appUrl, emailHtml, sendEmail } from "./email";
import { audit, notifyAdmins, notifyClient, recordEvent } from "./notify";
import type { Actor } from "./orders";

type After = (fn: () => Promise<unknown>) => void;
export const LINK_TTL_HOURS = 24;

const normEmail = (e: string) => e.trim().toLowerCase();

// ───────────────────────── invites ─────────────────────────

export interface CreateClientInput {
  legalName: string;
  displayName?: string;
  primaryBranchName: string;
  primaryBranchCity?: string;
  contactName: string;
  contactPhone: string;
  email: string;
  sendEmail: boolean;
}

async function assertEmailFree(tx: Tx, email: string, exceptClientId?: string) {
  const user = await tx.user.findUnique({ where: { email } });
  if (user) throw new UserError("Someone already has an account with this email.", { email: "Already registered." });
  const other = await tx.client.findFirst({
    where: { primaryEmail: email, status: { notIn: ["DECLINED"] }, ...(exceptClientId ? { id: { not: exceptClientId } } : {}) },
  });
  if (other) throw new UserError(`${other.displayName} already uses this email.`, { email: "Already used by another client." });
}

async function issueInvite(tx: Tx, actor: Actor, clientId: string, email: string) {
  await tx.invite.updateMany({ where: { clientId, usedAt: null, revokedAt: null }, data: { revokedAt: now() } });
  const token = newToken();
  const expiresAt = new Date(now().getTime() + LINK_TTL_HOURS * 3600e3);
  await tx.invite.create({ data: { clientId, email, tokenHash: hashToken(token), expiresAt, createdById: actor.id } });
  return { link: appUrl(`/register/${token}`), expiresAt };
}

function inviteEmail(clientName: string, contactName: string, link: string) {
  return emailHtml({
    heading: `${clientName}, you're invited to order from Wise Knead Bakes`,
    paragraphs: [
      `Hello ${contactName},`,
      "Wise Knead Bakes has set up an ordering account for your business. Use the button below to choose a password and complete your company details. Use this email address when you register.",
      `The link works once and expires in ${LINK_TTL_HOURS} hours. If it expires, ask the bakery to send a new one.`,
    ],
    cta: { label: "Complete registration", href: link },
  });
}

export async function createClientInvite(tx: Tx, actor: Actor, input: CreateClientInput, after: After) {
  const email = normEmail(input.email);
  await assertEmailFree(tx, email);
  const client = await tx.client.create({
    data: {
      legalName: input.legalName.trim(),
      displayName: (input.displayName?.trim() || input.legalName).trim(),
      primaryContactName: input.contactName.trim(),
      primaryContactPhone: input.contactPhone.trim(),
      primaryEmail: email,
      status: "INVITED",
      branches: {
        create: {
          code: suggestBranchCode(input.primaryBranchName),
          name: input.primaryBranchName.trim(),
          city: input.primaryBranchCity?.trim() || null,
          isPrimary: true,
          contactName: input.contactName.trim(),
          contactPhone: input.contactPhone.trim(),
        },
      },
    },
  });
  const { link, expiresAt } = await issueInvite(tx, actor, client.id, email);
  await recordEvent(tx, { entityType: "CLIENT", entityId: client.id, action: "invited", toStatus: "INVITED", actor: { id: actor.id, name: actor.name, role: actor.role } });
  await audit(tx, actor, "client.invite", "Client", client.id, { email });
  if (input.sendEmail) {
    after(async () => {
      await sendEmail({ to: email, subject: "Your Wise Knead Bakes ordering account", template: "client.invite", html: inviteEmail(client.displayName, client.primaryContactName, link) });
    });
    await tx.invite.updateMany({ where: { clientId: client.id, usedAt: null, revokedAt: null }, data: { emailedAt: now() } });
  }
  return { clientId: client.id, link, expiresAt: expiresAt.toISOString() };
}

export async function regenerateInvite(tx: Tx, actor: Actor, clientId: string, send: boolean, after: After) {
  const client = await tx.client.findUnique({ where: { id: clientId } });
  if (!client) throw new NotFoundError("That client");
  if (client.status !== "INVITED") throw new UserError("This client has already registered, so there is no invite to resend.");
  const { link, expiresAt } = await issueInvite(tx, actor, client.id, client.primaryEmail);
  await audit(tx, actor, "client.invite.regenerate", "Client", client.id);
  if (send) {
    after(() => sendEmail({ to: client.primaryEmail, subject: "Your new Wise Knead Bakes registration link", template: "client.invite", html: inviteEmail(client.displayName, client.primaryContactName, link) }));
    await tx.invite.updateMany({ where: { clientId: client.id, usedAt: null, revokedAt: null }, data: { emailedAt: now() } });
  }
  return { link, expiresAt: expiresAt.toISOString() };
}

/** Validates an invite token for the registration page. Returns null with a reason if unusable. */
export async function inspectInvite(tx: Tx, token: string) {
  const invite = await tx.invite.findUnique({ where: { tokenHash: hashToken(token) }, include: { client: { include: { branches: { where: { isPrimary: true } } } } } });
  if (!invite) return { ok: false as const, reason: "This registration link isn't valid. Ask Wise Knead Bakes for a new one." };
  if (invite.revokedAt) return { ok: false as const, reason: "A newer registration link was sent for this account. Use the latest link, or ask for a new one." };
  if (invite.usedAt) return { ok: false as const, reason: "This link has already been used. Sign in instead." };
  if (invite.expiresAt < now()) return { ok: false as const, reason: "This registration link has expired. Ask Wise Knead Bakes to send a new one." };
  if (invite.client.status !== "INVITED") return { ok: false as const, reason: "This account has already been registered. Sign in instead." };
  return { ok: true as const, invite };
}

// ───────────────────────── registration ─────────────────────────

export interface RegistrationInput {
  token: string;
  email: string;
  password: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district?: string;
  stateCode: string;
  state: string;
  pincode: string;
  gstin?: string;
  pan?: string;
  bankAccountNo: string;
  bankAccountName: string;
  bankName: string;
  bankBranchName: string;
  bankIfsc: string;
  branchSameAsAddress: boolean;
  branchGstin?: string;
}

export async function register(tx: Tx, input: RegistrationInput, after: After) {
  const check = await inspectInvite(tx, input.token);
  if (!check.ok) throw new UserError(check.reason);
  const { invite } = check;
  if (normEmail(input.email) !== invite.email) {
    throw new UserError("Use the email address this invitation was sent to.", { email: "This isn't the invited email address." });
  }
  const problem = passwordProblem(input.password);
  if (problem) throw new UserError(problem, { password: problem });
  await assertEmailFree(tx, invite.email, invite.clientId);

  const address = {
    addressLine1: input.addressLine1.trim(),
    addressLine2: input.addressLine2?.trim() || null,
    city: input.city.trim(),
    district: input.district?.trim() || null,
    state: input.state,
    stateCode: input.stateCode,
    pincode: input.pincode.trim(),
  };
  const client = await tx.client.update({
    where: { id: invite.clientId },
    data: {
      ...address,
      gstin: input.gstin?.trim().toUpperCase() || null,
      pan: input.pan?.trim().toUpperCase() || null,
      bankAccountNo: input.bankAccountNo.trim(),
      bankAccountName: input.bankAccountName.trim(),
      bankName: input.bankName.trim(),
      bankBranchName: input.bankBranchName.trim(),
      bankIfsc: input.bankIfsc.trim().toUpperCase(),
      status: "PENDING_APPROVAL",
      submittedAt: now(),
    },
  });
  const primary = invite.client.branches[0];
  if (primary && input.branchSameAsAddress) {
    await tx.branch.update({ where: { id: primary.id }, data: { ...address, gstin: input.branchGstin?.trim().toUpperCase() || client.gstin } });
  }
  const used = await tx.invite.updateMany({ where: { id: invite.id, usedAt: null }, data: { usedAt: now() } });
  if (used.count !== 1) throw new UserError("This link has already been used. Sign in instead.");
  const user = await tx.user.create({
    data: {
      email: invite.email,
      name: client.primaryContactName,
      phone: client.primaryContactPhone,
      role: "CLIENT",
      clientId: client.id,
      passwordHash: await hashPassword(input.password),
    },
  });
  await recordEvent(tx, { entityType: "CLIENT", entityId: client.id, action: "registration submitted", fromStatus: "INVITED", toStatus: "PENDING_APPROVAL", actor: { id: user.id, name: user.name, role: "CLIENT" } });
  await notifyAdmins(
    tx,
    {
      type: "client.registered",
      title: `${client.displayName} completed registration`,
      body: "Review their details and approve the account so they can start ordering.",
      href: `/admin/clients/${client.id}`,
    },
    after,
  );
  return { userId: user.id };
}

// ───────────────────────── approval ─────────────────────────

async function uniqueClientCode(tx: Tx): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = clientCode(randomBytes(6));
    const clash = await tx.client.findUnique({ where: { code } });
    if (!clash) return code;
  }
  throw new Error("Could not generate a unique client code");
}

export async function approveClient(tx: Tx, actor: Actor, clientId: string, after: After) {
  const client = await tx.client.findUnique({ where: { id: clientId } });
  if (!client) throw new NotFoundError("That client");
  if (client.status !== "PENDING_APPROVAL") throw new UserError("Only registrations waiting for approval can be approved.");
  if (!client.addressLine1 || !client.bankAccountNo) throw new UserError("Address and bank details are required before approval.");
  const code = await uniqueClientCode(tx);
  const r = await tx.client.updateMany({
    where: { id: client.id, status: "PENDING_APPROVAL" },
    data: { status: "ACTIVE", code, approvedAt: now(), approvedById: actor.id, declineReason: null },
  });
  if (r.count !== 1) throw new UserError("This registration was just updated. Refresh and try again.");
  await recordEvent(tx, { entityType: "CLIENT", entityId: client.id, action: `approved as ${code}`, fromStatus: "PENDING_APPROVAL", toStatus: "ACTIVE", actor: { id: actor.id, name: actor.name, role: actor.role } });
  await audit(tx, actor, "client.approve", "Client", client.id, { code });
  await notifyClient(
    tx,
    client.id,
    {
      type: "client.approved",
      title: "Your account is approved",
      body: `Welcome to Wise Knead Bakes. Your client code is ${code}. You can now place orders for your branches.`,
      href: "/portal",
    },
    after,
  );
  return { code };
}

export async function declineClient(tx: Tx, actor: Actor, clientId: string, reason: string, after: After) {
  const client = await tx.client.findUnique({ where: { id: clientId } });
  if (!client) throw new NotFoundError("That client");
  if (client.status !== "PENDING_APPROVAL") throw new UserError("Only registrations waiting for approval can be declined.");
  await tx.client.update({ where: { id: client.id }, data: { status: "DECLINED", declineReason: reason } });
  await recordEvent(tx, { entityType: "CLIENT", entityId: client.id, action: "declined", fromStatus: "PENDING_APPROVAL", toStatus: "DECLINED", note: reason, actor: { id: actor.id, name: actor.name, role: actor.role } });
  await audit(tx, actor, "client.decline", "Client", client.id, { reason });
  await notifyClient(tx, client.id, { type: "client.declined", title: "Your registration wasn't approved", body: reason, href: "/account-status" }, after);
}

export async function setClientSuspended(tx: Tx, actor: Actor, clientId: string, suspended: boolean) {
  const client = await tx.client.findUnique({ where: { id: clientId } });
  if (!client) throw new NotFoundError("That client");
  const from = suspended ? "ACTIVE" : "SUSPENDED";
  if (client.status !== from) throw new UserError(suspended ? "Only active clients can be suspended." : "Only suspended clients can be reactivated.");
  await tx.client.update({ where: { id: clientId }, data: { status: suspended ? "SUSPENDED" : "ACTIVE" } });
  await audit(tx, actor, suspended ? "client.suspend" : "client.reactivate", "Client", clientId);
}

// ───────────────────────── password resets ─────────────────────────

/** Always behaves the same whether or not the email exists (no account enumeration). */
export async function requestPasswordReset(tx: Tx, email: string, note: string | undefined, after: After) {
  const user = await tx.user.findUnique({ where: { email: normEmail(email) }, include: { client: true } });
  if (!user || !user.isActive) return;
  const open = await tx.passwordResetRequest.findFirst({ where: { userId: user.id, status: "REQUESTED" } });
  if (open) return;
  await tx.passwordResetRequest.create({ data: { userId: user.id, note: note?.trim() || null } });
  await notifyAdmins(
    tx,
    {
      type: "reset.requested",
      title: `Password reset requested by ${user.name}`,
      body: `${user.email}${user.client ? ` (${user.client.displayName})` : ""} asked to reset their password.`,
      href: "/admin/requests",
    },
    after,
  );
}

export async function approvePasswordReset(tx: Tx, actor: Actor, requestId: string, send: boolean, after: After) {
  const req = await tx.passwordResetRequest.findUnique({ where: { id: requestId }, include: { user: true } });
  if (!req) throw new NotFoundError("That request");
  if (req.status !== "REQUESTED") throw new UserError("This request has already been handled.");
  const token = newToken();
  const expiresAt = new Date(now().getTime() + LINK_TTL_HOURS * 3600e3);
  await tx.passwordResetRequest.update({
    where: { id: req.id },
    data: { status: "APPROVED", decidedById: actor.id, decidedAt: now(), tokenHash: hashToken(token), expiresAt },
  });
  const link = appUrl(`/reset/${token}`);
  await audit(tx, actor, "reset.approve", "User", req.userId);
  if (send) {
    after(() =>
      sendEmail({
        to: req.user.email,
        subject: "Reset your Wise Knead Bakes password",
        template: "reset.approved",
        html: emailHtml({
          heading: "Your password reset was approved",
          paragraphs: [`Hello ${req.user.name},`, `Use the button below to choose a new password. The link works once and expires in ${LINK_TTL_HOURS} hours.`],
          cta: { label: "Choose a new password", href: link },
        }),
      }),
    );
  }
  return { link, expiresAt: expiresAt.toISOString() };
}

export async function declinePasswordReset(tx: Tx, actor: Actor, requestId: string, reason: string) {
  const req = await tx.passwordResetRequest.findUnique({ where: { id: requestId } });
  if (!req) throw new NotFoundError("That request");
  if (req.status !== "REQUESTED") throw new UserError("This request has already been handled.");
  await tx.passwordResetRequest.update({ where: { id: req.id }, data: { status: "DECLINED", note: reason, decidedById: actor.id, decidedAt: now() } });
  await tx.notification.create({
    data: { audience: "USER", userId: req.userId, type: "reset.declined", title: "Password reset declined", body: reason },
  });
  await audit(tx, actor, "reset.decline", "User", req.userId, { reason });
}

export async function inspectResetToken(tx: Tx, token: string) {
  const req = await tx.passwordResetRequest.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!req || req.status !== "APPROVED") return { ok: false as const, reason: "This reset link isn't valid or has already been used." };
  if (!req.expiresAt || req.expiresAt < now()) return { ok: false as const, reason: "This reset link has expired. Request a new reset from the sign-in page." };
  return { ok: true as const, req };
}

export async function completePasswordReset(tx: Tx, token: string, password: string) {
  const check = await inspectResetToken(tx, token);
  if (!check.ok) throw new UserError(check.reason);
  const problem = passwordProblem(password);
  if (problem) throw new UserError(problem, { password: problem });
  const r = await tx.passwordResetRequest.updateMany({ where: { id: check.req.id, status: "APPROVED" }, data: { status: "COMPLETED", usedAt: now() } });
  if (r.count !== 1) throw new UserError("This reset link has already been used.");
  await tx.user.update({ where: { id: check.req.userId }, data: { passwordHash: await hashPassword(password) } });
  await tx.session.deleteMany({ where: { userId: check.req.userId } });
  await audit(tx, { id: check.req.userId, email: check.req.user.email }, "reset.complete", "User", check.req.userId);
}
