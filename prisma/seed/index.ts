/**
 * Demo seed. Builds ~6 weeks of realistic history by running the SAME business services the app
 * uses (placing orders, accepting/revising, invoicing, payments, dispatch, delivery), with the
 * clock moved back in time. Every seeded record therefore obeys the real business rules.
 *
 *   pnpm db:seed        (or `pnpm db:reset` to migrate from scratch and seed)
 */
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { db } from "@/server/db";
import { setClock } from "@/server/domain/clock";
import { addDays, istDay } from "@/server/domain/dates";
import { hashPassword } from "@/server/auth/crypto";
import { putFile } from "@/server/services/files";
import { DEFAULT_INVOICE_TEMPLATE, DEFAULT_PO_TEMPLATE } from "@/server/services/templates";
import { stateName } from "@/server/services/address";
import * as orders from "@/server/services/orders";
import type { Actor } from "@/server/services/orders";
import { ADMIN, CLIENTS, PRODUCTS, TRANSPORTERS, type SeedClient } from "./data";

const noop = () => undefined;
const REAL_NOW = new Date();

// Deterministic PRNG so every reset produces the same demo.
let seed = 20261115;
function rand(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const between = (a: number, b: number) => Math.round(a + rand() * (b - a));
const chance = (p: number) => rand() < p;

/** IST wall-clock time on a given day → Date. */
function at(ymd: string, hh: number, mm = 0): Date {
  return new Date(`${ymd}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+05:30`);
}

async function run<T>(when: Date, fn: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<T>): Promise<T> {
  if (when > REAL_NOW) when = new Date(REAL_NOW.getTime() - 60_000);
  setClock(when);
  return db.$transaction((tx) => fn(tx), { timeout: 60_000 });
}

async function wipe() {
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
  if (list) await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

/**
 * The seed wipes every table, so it only runs against a local database unless ALLOW_REMOTE_SEED=1 or
 * --allow-remote is passed (as `pnpm db:supabase:seed` does).
 */
function assertSafeTarget() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const host = new URL(url).hostname;
  const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
  if (!local && process.env.ALLOW_REMOTE_SEED !== "1" && !process.argv.includes("--allow-remote")) {
    throw new Error(`Refusing to seed ${host}: the seed deletes ALL data first. Use \`pnpm db:supabase:seed\` or set ALLOW_REMOTE_SEED=1.`);
  }
  console.log(`Target database: ${host}`);
}

/** Logos go through the app's storage layer, so they land on disk or in Supabase Storage per STORAGE_DRIVER. */
async function makeLogos() {
  // Square typographic marks (stand-ins for the clients' own logos, which they can upload).
  const tile = (bg: string, fg: string, letter: string, word: string, font: string) =>
    `<div style="width:160px;height:160px;border-radius:36px;background:${bg};color:${fg};display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:${font}"><div style="font-size:78px;font-weight:800;line-height:1">${letter}</div><div style="font-size:19px;font-weight:700;margin-top:6px;letter-spacing:.3px">${word}</div></div>`;
  const marks: Record<string, string> = {
    firstclub: tile("#0F5132", "#F4E9C8", "F", "FirstClub", "Georgia,serif"),
    chaipoint: tile("#B3261E", "#FFFFFF", "c", "chai point", "'Trebuchet MS',Arial,sans-serif"),
    monsoon: tile("#155E75", "#FFFFFF", "M", "Monsoon", "Arial,sans-serif"),
  };
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const [key, markup] of Object.entries(marks)) {
      await page.setContent(`<html><body style="margin:0;background:transparent"><div id="m" style="display:inline-block">${markup}</div></body></html>`);
      await putFile("logos", `${key}.png`, await page.locator("#m").screenshot({ omitBackground: true }));
    }
  } finally {
    await browser.close();
  }
}

async function main() {
  assertSafeTarget();
  console.log("Seeding Kneadly demo data…");
  await wipe();
  await makeLogos();
  const today = istDay(REAL_NOW);
  const historyStart = addDays(today, -42);
  setClock(at(historyStart, 8));

  // ── admin, templates, catalogue, transporters
  const admin = await db.user.create({
    data: { email: ADMIN.email, name: ADMIN.name, phone: ADMIN.phone, role: "ADMIN", passwordHash: await hashPassword(ADMIN.password), createdAt: at(historyStart, 8) },
  });
  const adminActor: Actor = { id: admin.id, name: admin.name, email: admin.email, role: "ADMIN", clientId: null };
  await db.documentTemplate.createMany({
    data: [
      { type: "PURCHASE_ORDER", data: DEFAULT_PO_TEMPLATE, updatedById: admin.id },
      { type: "INVOICE", data: DEFAULT_INVOICE_TEMPLATE, updatedById: admin.id },
    ],
  });
  for (const p of PRODUCTS) {
    const file = path.join(process.cwd(), "public", "products", `${p.code.toLowerCase()}.jpg`);
    const hasImage = await fs.access(file).then(() => true, () => false);
    await db.product.create({
      data: {
        code: p.code,
        name: p.name,
        category: p.category,
        description: p.description,
        ingredients: p.ingredients,
        allergens: p.allergens,
        netWeightG: p.netWeightG,
        hsn: p.hsn,
        gstRateBps: p.gstRateBps,
        basePricePaise: Math.round(p.priceRs * 100),
        mrpPaise: Math.round(p.mrpRs * 100),
        shelfLifeHours: p.shelfLifeHours,
        status: p.status ?? "ACTIVE",
        imagePath: hasImage ? `/products/${p.code.toLowerCase()}.jpg` : null,
        uom: "EA",
      },
    });
  }
  const productByCode = new Map((await db.product.findMany()).map((p) => [p.code, p]));
  const transporters: Awaited<ReturnType<typeof db.transporter.create>>[] = [];
  for (const t of TRANSPORTERS) transporters.push(await db.transporter.create({ data: t }));

  // Invoice numbering continues from the bakery's existing series (sample was S/26-27/7668).
  await db.counter.create({ data: { key: `INV:${financialYearOf(historyStart)}`, value: 7668 } });

  // ── active clients (FirstClub, Chai Point)
  const clientActors: Record<string, { actor: Actor; clientId: string; seed: SeedClient; branchIds: string[] }> = {};
  for (const c of CLIENTS) {
    const client = await db.client.create({
      data: {
        code: c.code,
        legalName: c.legalName,
        displayName: c.displayName,
        logoPath: `/files/logos/${c.logo}.png`,
        status: "ACTIVE",
        primaryContactName: c.contactName,
        primaryContactPhone: c.contactPhone,
        primaryEmail: c.email,
        addressLine1: c.addressLine1,
        addressLine2: c.addressLine2 ?? null,
        city: c.city,
        district: c.district ?? null,
        state: stateName(c.stateCode),
        stateCode: c.stateCode,
        pincode: c.pincode,
        gstin: c.gstin,
        pan: c.pan,
        bankAccountNo: c.bank.accountNo,
        bankAccountName: c.bank.accountName,
        bankName: c.bank.bankName,
        bankBranchName: c.bank.branchName,
        bankIfsc: c.bank.ifsc,
        submittedAt: at(historyStart, 9),
        approvedAt: at(historyStart, 10),
        approvedById: admin.id,
        createdAt: at(historyStart, 8),
      },
    });
    const branchIds: string[] = [];
    for (const b of c.branches) {
      const br = await db.branch.create({
        data: {
          clientId: client.id,
          code: b.code,
          name: b.name,
          isPrimary: Boolean(b.primary),
          addressLine1: b.addressLine1,
          addressLine2: b.addressLine2 ?? null,
          city: b.city,
          district: b.district ?? null,
          state: stateName(b.stateCode),
          stateCode: b.stateCode,
          pincode: b.pincode,
          gstin: b.gstin,
          contactName: b.contactName,
          contactPhone: b.contactPhone,
        },
      });
      branchIds.push(br.id);
    }
    let sort = 0;
    for (const cp of c.products) {
      const prod = productByCode.get(cp.code)!;
      await db.clientProduct.create({
        data: {
          clientId: client.id,
          productId: prod.id,
          kind: cp.kind,
          pricePaise: cp.priceRs !== undefined ? Math.round(cp.priceRs * 100) : null,
          clientItemName: cp.clientItemName ?? null,
          clientSku: cp.clientSku ?? null,
          sortOrder: ++sort,
        },
      });
    }
    const user = await db.user.create({
      data: { email: c.email, name: c.contactName, phone: c.contactPhone, role: "CLIENT", clientId: client.id, passwordHash: await hashPassword(c.password), createdAt: at(historyStart, 9) },
    });
    clientActors[c.key] = { actor: { id: user.id, name: user.name, email: user.email, role: "CLIENT", clientId: client.id }, clientId: client.id, seed: c, branchIds };
  }

  // ── order generator
  async function place(key: "firstclub" | "chaipoint", placedAt: Date, deliveryYmd: string, branchIdx: number[], scale = 1) {
    const { actor, seed: c, branchIds } = clientActors[key];
    const offered = c.products.filter((p) => p.kind === "OFFERED");
    const lines: orders.PlaceOrderInput["lines"] = [];
    for (const bi of branchIdx) {
      const pick = offered.filter(() => chance(key === "firstclub" ? 0.85 : 0.7));
      for (const p of pick.length ? pick : offered.slice(0, 3)) {
        const def = PRODUCTS.find((x) => x.code === p.code)!;
        const qty = Math.max(1, Math.round(between(def.typical[0], def.typical[1]) * scale));
        lines.push({ branchId: branchIds[bi], productId: productByCode.get(p.code)!.id, qty });
      }
    }
    return run(placedAt, (tx) => orders.placeOrder(tx, actor, { deliveryDate: deliveryYmd, lines }, noop));
  }

  async function posOf(orderId: string) {
    return db.purchaseOrder.findMany({ where: { orderId }, include: { lines: true, invoice: true }, orderBy: { createdAt: "asc" } });
  }

  async function reviseSomething(poId: string, when: Date, note: string) {
    const po = await db.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, include: { lines: { orderBy: { sortOrder: "asc" } } } });
    const lines = po.lines.map((l, i) => ({ lineId: l.id, approvedQty: i === 0 ? Math.max(1, Math.floor(l.orderedQty * 0.6)) : i === po.lines.length - 1 && po.lines.length > 2 ? 0 : l.orderedQty }));
    await run(when, (tx) => orders.revisePo(tx, adminActor, { poId, note, lines }, noop));
  }

  type Stage = "PENDING" | "PREPARING" | "PREPARED" | "REPORTED" | "PAID" | "DISPATCHED" | "DELIVERED" | "COMPLETED";
  const STAGE_ORDER: Stage[] = ["PENDING", "PREPARING", "PREPARED", "REPORTED", "PAID", "DISPATCHED", "DELIVERED", "COMPLETED"];

  /** Moves every active PO of an order forward to `target`, timestamped around the delivery day. */
  /**
   * Timeline: accepted ~1h after placing; baked overnight and invoiced at 03:00 on the delivery
   * day; paid 04:00–04:30; dispatched 05:30; delivered 07:40; receipt confirmed 09:15.
   */
  async function progress(orderId: string, key: "firstclub" | "chaipoint", deliveryYmd: string, target: Stage, opts: { revise?: boolean } = {}) {
    const { actor } = clientActors[key];
    const reach = (s: Stage) => STAGE_ORDER.indexOf(target) >= STAGE_ORDER.indexOf(s);
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    const acceptAt = (i: number) => new Date(order.placedAt.getTime() + (65 + i) * 60_000);
    let pos = await posOf(orderId);
    if (reach("PREPARING")) {
      for (const [i, po] of pos.entries()) {
        if (po.status !== "PENDING") continue;
        if (opts.revise && i === 0) await reviseSomething(po.id, acceptAt(i), "Short on butter sheets for this batch; agreed reduced quantities with your team by phone.");
        else await run(acceptAt(i), (tx) => orders.acceptPo(tx, adminActor, po.id, noop));
      }
    }
    pos = await posOf(orderId);
    if (reach("PREPARED")) for (const [i, po] of pos.entries()) if (po.status === "PREPARING") await run(at(deliveryYmd, 3, 10 + i), (tx) => orders.preparePo(tx, adminActor, po.id, noop));
    pos = await posOf(orderId);
    if (reach("REPORTED")) {
      for (const [i, po] of pos.entries()) {
        if (po.invoice?.status !== "UNPAID") continue;
        await run(at(deliveryYmd, 4, 5 + i), (tx) => orders.reportPayment(tx, actor, { invoiceId: po.invoice!.id, reference: `UTR${between(100000000, 999999999)}` }, noop));
      }
    }
    pos = await posOf(orderId);
    if (reach("PAID")) for (const [i, po] of pos.entries()) if (po.invoice && (po.invoice.status === "PAYMENT_REPORTED" || po.invoice.status === "UNPAID") && po.status === "PREPARED") await run(at(deliveryYmd, 4, 30 + i), (tx) => orders.confirmPayment(tx, adminActor, po.invoice!.id, noop));
    pos = await posOf(orderId);
    if (reach("DISPATCHED")) {
      for (const [i, po] of pos.entries()) {
        if (po.status !== "PAID") continue;
        const branch = await db.branch.findUniqueOrThrow({ where: { id: po.branchId } });
        const t = branch.stateCode === "36" ? transporters[2] : transporters[i % 2];
        await run(at(deliveryYmd, 5, 30 + i * 4), (tx) =>
          orders.dispatchPo(tx, adminActor, { poId: po.id, transporterId: t.id, vehicleNo: t.defaultVehicleNo!, eWayBillNo: String(between(331000000000, 331999999999)), lrNo: `LR-${between(10000, 99999)}`, lrDate: deliveryYmd }, noop),
        );
      }
    }
    pos = await posOf(orderId);
    if (reach("DELIVERED")) for (const [i, po] of pos.entries()) if (po.status === "DISPATCHED") await run(at(deliveryYmd, 7, 40 + i * 5), (tx) => orders.deliverPo(tx, adminActor, po.id, noop));
    pos = await posOf(orderId);
    if (reach("COMPLETED")) for (const [i, po] of pos.entries()) if (po.status === "DELIVERED") await run(at(deliveryYmd, 9, 15 + i), (tx) => orders.completePo(tx, actor, { poId: po.id }, noop));
  }

  // ── history: completed orders over the last six weeks (a few rejected/cancelled)
  let historyCount = 0;
  for (let d = 0; d <= 38; d++) {
    const day = addDays(historyStart, d);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    for (const key of ["chaipoint", "firstclub"] as const) {
      const c = clientActors[key].seed;
      if (key === "chaipoint" && weekday === 0) continue;
      if (key === "firstclub" && d % c.orderEveryDays !== 0) continue;
      const deliveryYmd = addDays(day, key === "firstclub" ? 3 : 1);
      if (deliveryYmd >= addDays(today, -1)) continue;
      const branches = key === "firstclub" ? (chance(0.5) ? [0, 1] : [0]) : [0, 1, 2, 3].filter((i) => i === 0 || chance(0.65));
      const placed = await place(key, at(day, key === "firstclub" ? 11 : 16, between(0, 50)), deliveryYmd, branches);
      historyCount++;
      const r = rand();
      if (r < 0.04) {
        const pos = await posOf(placed.orderId);
        await run(at(day, 18, 20), (tx) => orders.rejectPo(tx, adminActor, pos[0].id, "Oven maintenance on the delivery day; we can't bake this batch.", noop));
        if (pos.length > 1) await progress(placed.orderId, key, deliveryYmd, "COMPLETED");
      } else if (r < 0.07) {
        await run(at(day, 17, 45), (tx) => orders.cancelOrder(tx, clientActors[key].actor, placed.orderId, "Store closed for a local holiday.", noop));
      } else {
        await progress(placed.orderId, key, deliveryYmd, "COMPLETED", { revise: chance(0.15) });
      }
    }
  }
  console.log(`  history: ${historyCount} orders`);

  // ── live orders, one at every stage, so every screen has something to show
  const yesterday = addDays(today, -1);
  const twoDaysAgo = addDays(today, -2);
  const tomorrow = addDays(today, 1);
  const earlyToday = (offsetMin: number) => new Date(REAL_NOW.getTime() - offsetMin * 60_000);

  // Completed yesterday (delivered and accepted)
  const l1 = await place("chaipoint", at(addDays(today, -3), 16, 5), yesterday, [0, 1, 2]);
  await progress(l1.orderId, "chaipoint", yesterday, "COMPLETED");
  // Delivered today, awaiting the client's confirmation (FirstClub)
  const l2 = await place("firstclub", at(addDays(today, -3), 11, 30), today, [0, 1]);
  await progress(l2.orderId, "firstclub", today, "DELIVERED");
  // Dispatched, on the way (Chai Point, 2 branches)
  const l3 = await place("chaipoint", at(twoDaysAgo, 16, 30), today, [0, 2]);
  await progress(l3.orderId, "chaipoint", today, "DISPATCHED");
  // Paid in full, ready to dispatch tomorrow (FirstClub)
  const l4 = await place("firstclub", at(twoDaysAgo, 12, 0), tomorrow, [0, 1]);
  await progress(l4.orderId, "firstclub", tomorrow, "PAID");
  // Prepared: one branch's payment reported, the IGST branch still unpaid (dispatch gate closed)
  const l5 = await place("chaipoint", at(twoDaysAgo, 17, 10), tomorrow, [1, 3]);
  await progress(l5.orderId, "chaipoint", tomorrow, "PREPARED");
  {
    const pos = await posOf(l5.orderId);
    await run(earlyToday(95), (tx) => orders.reportPayment(tx, clientActors.chaipoint.actor, { invoiceId: pos[0].invoice!.id, reference: "UTR428817736521", note: "Paid via NEFT from Axis Bank" }, noop));
  }
  // Preparing, revised on one branch, delayed on another (Chai Point, 3 branches incl. IGST)
  const l6 = await place("chaipoint", at(yesterday, 16, 40), addDays(today, 2), [0, 1, 3]);
  {
    const pos = await posOf(l6.orderId);
    await reviseSomething(pos[0].id, earlyToday(240), "Supply of a key ingredient is short this week; agreed reduced quantities with your purchase team.");
    await run(earlyToday(230), (tx) => orders.acceptPo(tx, adminActor, pos[1].id, noop));
    await run(earlyToday(225), (tx) => orders.acceptPo(tx, adminActor, pos[2].id, noop));
    await run(earlyToday(200), (tx) => orders.delayPo(tx, adminActor, { poId: pos[2].id, reason: "Reefer truck to Hyderabad is under maintenance.", until: addDays(today, 3) }, noop));
  }
  // Preparing for tomorrow (FirstClub, kitchen board)
  const l7 = await place("firstclub", at(yesterday, 10, 20), tomorrow, [0]);
  await run(earlyToday(300), async (tx) => {
    const pos = await tx.purchaseOrder.findMany({ where: { orderId: l7.orderId } });
    for (const p of pos) await orders.acceptPo(tx, adminActor, p.id, noop);
  });
  // Rejected and cancelled examples
  const l8 = await place("chaipoint", at(yesterday, 18, 5), tomorrow, [2]);
  {
    const pos = await posOf(l8.orderId);
    await run(earlyToday(280), (tx) => orders.rejectPo(tx, adminActor, pos[0].id, "Ordered after the evening cut-off for a next-day delivery to HSR.", noop));
  }
  const l9 = await place("firstclub", at(yesterday, 15, 0), addDays(today, 3), [1]);
  await run(at(yesterday, 15, 40), (tx) => orders.cancelOrder(tx, clientActors.firstclub.actor, l9.orderId, "Duplicate order; placed twice by mistake.", noop));
  // New and pending: just placed (Chai Point all 4 branches incl. Hyderabad, FirstClub both)
  await place("chaipoint", earlyToday(35), tomorrow, [0, 1, 2, 3]);
  await place("firstclub", earlyToday(12), addDays(today, 2), [0, 1], 1.2);

  // ── onboarding pipeline: one invited, one awaiting approval
  setClock(earlyToday(600));
  await db.client.create({
    data: {
      legalName: "Brew & Bake Cafés Private Limited",
      displayName: "Brew & Bake",
      primaryContactName: "Kavya Menon",
      primaryContactPhone: "9900011122",
      primaryEmail: "kavya@brewbake.demo",
      status: "INVITED",
      branches: { create: { code: "IND", name: "Indiranagar", city: "Bengaluru", isPrimary: true, contactName: "Kavya Menon", contactPhone: "9900011122" } },
      invites: {
        create: {
          email: "kavya@brewbake.demo",
          tokenHash: "seeded-invite-not-usable-regenerate-from-the-app",
          expiresAt: new Date(REAL_NOW.getTime() + 20 * 3600e3),
          createdById: admin.id,
          createdAt: earlyToday(600),
        },
      },
      createdAt: earlyToday(600),
    },
  });
  const monsoon = await db.client.create({
    data: {
      legalName: "Monsoon Kitchens LLP",
      displayName: "Monsoon Kitchens",
      logoPath: "/files/logos/monsoon.png",
      primaryContactName: "Arjun Shetty",
      primaryContactPhone: "9886655443",
      primaryEmail: "arjun@monsoonkitchens.demo",
      status: "PENDING_APPROVAL",
      addressLine1: "No. 42, 12th Cross, Jayanagar 4th Block",
      city: "Bengaluru",
      district: "Bengaluru Urban",
      state: "Karnataka",
      stateCode: "29",
      pincode: "560011",
      gstin: "29AAQFM4321H1Z9",
      pan: "AAQFM4321H",
      bankAccountNo: "11223344556677",
      bankAccountName: "MONSOON KITCHENS LLP",
      bankName: "ICICI BANK",
      bankBranchName: "JAYANAGAR",
      bankIfsc: "ICIC0000456",
      submittedAt: earlyToday(180),
      createdAt: earlyToday(2000),
      branches: {
        create: {
          code: "JAY",
          name: "Jayanagar Kitchen",
          isPrimary: true,
          addressLine1: "No. 42, 12th Cross, Jayanagar 4th Block",
          city: "Bengaluru",
          district: "Bengaluru Urban",
          state: "Karnataka",
          stateCode: "29",
          pincode: "560011",
          gstin: "29AAQFM4321H1Z9",
          contactName: "Arjun Shetty",
          contactPhone: "9886655443",
        },
      },
    },
  });
  await db.user.create({
    data: { email: "arjun@monsoonkitchens.demo", name: "Arjun Shetty", phone: "9886655443", role: "CLIENT", clientId: monsoon.id, passwordHash: await hashPassword("Kneadly@Monsoon1"), createdAt: earlyToday(180) },
  });
  await db.notification.create({
    data: { audience: "ADMIN", type: "client.registered", title: "Monsoon Kitchens completed registration", body: "Review their details and approve the account so they can start ordering.", href: `/admin/clients/${monsoon.id}`, createdAt: earlyToday(180) },
  });

  // Second Chai Point user with a pending password reset request; a suggested product requested
  const ops = await db.user.create({
    data: { email: "ops@chaipoint.demo", name: "Deepak N", phone: "9030400200", role: "CLIENT", clientId: clientActors.chaipoint.clientId, passwordHash: await hashPassword("Kneadly@Chai2"), createdAt: at(historyStart, 12) },
  });
  await db.passwordResetRequest.create({ data: { userId: ops.id, note: "Forgot my password after the phone change.", createdAt: earlyToday(70) } });
  await db.notification.create({
    data: { audience: "ADMIN", type: "reset.requested", title: "Password reset requested by Deepak N", body: "ops@chaipoint.demo (Chai Point) asked to reset their password.", href: "/admin/requests", createdAt: earlyToday(70) },
  });
  const paneerPuff = productByCode.get("WKB-PUF-PAN-120")!;
  await db.clientProduct.update({
    where: { clientId_productId: { clientId: clientActors.chaipoint.clientId, productId: paneerPuff.id } },
    data: { requestedAt: earlyToday(130) },
  });
  await db.notification.create({
    data: { audience: "ADMIN", type: "product.requested", title: "Chai Point wants to order Paneer Puff 120 g", body: "They asked to add this suggested product to their list.", href: `/admin/clients/${clientActors.chaipoint.clientId}?tab=products`, createdAt: earlyToday(130) },
  });

  // Older notifications are marked read so the bell shows only today's activity.
  await db.notification.updateMany({ where: { createdAt: { lt: new Date(REAL_NOW.getTime() - 12 * 3600e3) } }, data: { readAt: REAL_NOW } });
  setClock(null);

  const counts = {
    orders: await db.order.count(),
    purchaseOrders: await db.purchaseOrder.count(),
    invoices: await db.invoice.count(),
    products: await db.product.count(),
  };
  console.log("  done:", counts);
  console.log(`\nSign in at ${process.env.APP_URL ?? "http://localhost:3000"}/login`);
  console.log(`  Bakery manager  ${ADMIN.email} / ${ADMIN.password}`);
  for (const c of CLIENTS) console.log(`  ${c.displayName.padEnd(15)} ${c.email} / ${c.password}`);
}

function financialYearOf(ymd: string): string {
  const [y, m] = ymd.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error && err.message.startsWith("Refusing") ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    setClock(null);
    await db.$disconnect();
  });

