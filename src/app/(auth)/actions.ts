"use server";
import { headers } from "next/headers";
import { z } from "zod";
import { action } from "@/server/action";
import { db } from "@/server/db";
import { UserError } from "@/server/errors";
import { log } from "@/server/log";
import { verifyPassword } from "@/server/auth/crypto";
import { clientIp, createSession, destroySession, homeFor } from "@/server/auth/session";
import { completePasswordReset, register, requestPasswordReset } from "@/server/services/accounts";
import { INDIAN_STATES, stateName } from "@/server/services/address";
import { isValidGstin, stateCodeFromGstin } from "@/server/domain/gst";

const email = z.string().trim().toLowerCase().email("Enter a valid email address.");

const WINDOW_MS = 15 * 60_000;
const MAX_PER_EMAIL = 8;
const MAX_PER_IP = 30;

/** Generic sign-in: the account decides where you land (bakery console or client portal). */
export const login = action(
  "auth.login",
  { access: "PUBLIC", schema: z.object({ email, password: z.string().min(1, "Enter your password.") }), refresh: false },
  async ({ email, password }) => {
    const ip = clientIp(await headers()) ?? "unknown";
    const since = new Date(Date.now() - WINDOW_MS);
    const [byEmail, byIp] = await Promise.all([
      db.loginAttempt.count({ where: { key: `email:${email}`, success: false, createdAt: { gte: since } } }),
      db.loginAttempt.count({ where: { key: `ip:${ip}`, success: false, createdAt: { gte: since } } }),
    ]);
    if (byEmail >= MAX_PER_EMAIL || byIp >= MAX_PER_IP) {
      log.warn({ email, ip }, "login rate-limited");
      throw new UserError("Too many unsuccessful attempts. Wait 15 minutes, or ask the bakery to reset your password.");
    }
    const user = await db.user.findUnique({ where: { email }, include: { client: true } });
    const ok = user?.passwordHash && user.isActive ? await verifyPassword(user.passwordHash, password) : false;
    // Recorded outside the action's transaction so failures persist even though we throw.
    await db.loginAttempt.createMany({
      data: [
        { key: `email:${email}`, success: Boolean(ok) },
        { key: `ip:${ip}`, success: Boolean(ok) },
      ],
    });
    if (!user || !ok) throw new UserError("That email and password don't match an account.");
    await createSession(user.id);
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    log.info({ email, role: user.role }, "signed in");
    return { href: homeFor(user) };
  },
);

export const logout = action("auth.logout", { access: "PUBLIC", schema: z.object({}), refresh: false }, async () => {
  await destroySession();
  return { href: "/login" };
});

export const forgotPassword = action(
  "auth.forgot",
  { access: "PUBLIC", schema: z.object({ email, note: z.string().trim().max(300).optional() }), refresh: false },
  async ({ email, note }, { tx, after }) => {
    await requestPasswordReset(tx, email, note, after);
    return { ok: true };
  },
);

const required = (label: string, max = 160) => z.string().trim().min(1, `${label} is required.`).max(max);

const registrationSchema = z
  .object({
    token: z.string().min(10),
    email,
    password: z.string().min(1, "Choose a password."),
    confirm: z.string(),
    addressLine1: required("Address"),
    addressLine2: z.string().trim().max(160).optional(),
    city: required("City", 80),
    district: z.string().trim().max(80).optional(),
    stateCode: z.string().refine((c) => INDIAN_STATES.some((s) => s.code === c), "Choose a state."),
    pincode: z.string().trim().regex(/^\d{6}$/, "PIN code is 6 digits."),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .refine((g) => !g || isValidGstin(g), "That GSTIN doesn't look right."),
    pan: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .refine((p) => !p || /^[A-Z]{5}\d{4}[A-Z]$/.test(p), "PAN looks like ABCDE1234F."),
    bankAccountNo: z.string().trim().regex(/^\d{6,18}$/, "Account number is 6 to 18 digits."),
    bankAccountName: required("Account name", 120),
    bankName: required("Bank name", 80),
    bankBranchName: required("Branch name", 80),
    bankIfsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks like SBIN0004337."),
    branchSameAsAddress: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.password !== v.confirm) ctx.addIssue({ code: "custom", path: ["confirm"], message: "Passwords don't match." });
    if (v.gstin && stateCodeFromGstin(v.gstin) !== v.stateCode) {
      ctx.addIssue({ code: "custom", path: ["gstin"], message: "This GSTIN is registered in a different state." });
    }
  });

export const registerClient = action(
  "auth.register",
  { access: "PUBLIC", schema: registrationSchema, refresh: false },
  async (input, { tx, after }) => {
    const { userId } = await register(tx, { ...input, state: stateName(input.stateCode)! }, after);
    // Same transaction: the account and its first session commit together.
    await createSession(userId, tx);
    await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
    return { href: "/account-status" };
  },
);

export const resetPassword = action(
  "auth.reset",
  {
    access: "PUBLIC",
    schema: z
      .object({ token: z.string().min(10), password: z.string().min(1, "Choose a password."), confirm: z.string() })
      .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match." }),
    refresh: false,
  },
  async ({ token, password }, { tx }) => {
    await completePasswordReset(tx, token, password);
    return { href: "/login?reset=1" };
  },
);
