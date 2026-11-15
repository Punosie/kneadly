// Deterministic capture for the Kneadly product film.
//   node scripts/film/capture.mjs <workdir> [baseUrl]
// Drives the real app (point it at a server using the TEST database), one screenshot per film
// frame at 2x pixel density, and writes meta.json: per-frame image, cursor, camera target, plus
// events (clicks, keys, success moments, cuts, narration marks) for the compositor and sound mix.
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const work = path.resolve(process.argv[2] ?? "demo/film");
const base = process.argv[3] ?? "http://localhost:3100";
const FPS = 60;
const VW = 1440;
const VH = 810;
const DSF = 2;
const vo = JSON.parse(await fs.readFile(path.join(work, "vo", "durations.json"), "utf8")).durations;
const framesDir = path.join(work, "frames");
await fs.rm(framesDir, { recursive: true, force: true });
await fs.mkdir(framesDir, { recursive: true });

const browser = await chromium.launch({ channel: "chromium" });
const meta = { fps: FPS, viewport: [VW, VH], dsf: DSF, frames: [], events: [], images: [] };
let imgCount = 0;
let mouse = { x: VW / 2, y: VH / 2 };
let camT = { z: 1, x: VW / 2, y: VH / 2 };
let role = "";
let cur; // current page

// ───────────── capture primitives ─────────────
async function shot(page = cur, full = false) {
  const file = `i${String(++imgCount).padStart(5, "0")}.jpg`;
  await page.screenshot({ path: path.join(framesDir, file), type: "jpeg", quality: 88, animations: "allow", caret: "initial" });
  meta.images.push({ file, full });
  return meta.images.length - 1;
}
let lastImg = -1;
function push(img, n = 1, extra = {}) {
  for (let i = 0; i < n; i++) meta.frames.push({ img, mx: mouse.x, my: mouse.y, cam: [camT.z, camT.x, camT.y], role, ...extra });
}
async function cap(n = 1) {
  lastImg = await shot();
  push(lastImg, n);
}
function still(n) {
  push(lastImg, n);
}
async function hold(n, every = 2) {
  for (let i = 0; i < n; i += every) await cap(Math.min(every, n - i));
}
const secs = (s) => Math.round(s * FPS);
function event(type, data = {}) {
  meta.events.push({ type, frame: meta.frames.length, ...data });
}
function cam(z, x, y) {
  camT = { z, x, y };
}
const MAX_ZOOM = 1.4;
function fit(box, { hi = 1.4, lo = 1, margin = 60 } = {}) {
  const z = Math.max(lo, Math.min(hi, MAX_ZOOM, VW / (box.width + 2 * margin), VH / (box.height + 2 * margin)));
  cam(z, box.x + box.width / 2, box.y + box.height / 2);
}
function union(...boxes) {
  const x1 = Math.min(...boxes.map((b) => b.x));
  const y1 = Math.min(...boxes.map((b) => b.y));
  const x2 = Math.max(...boxes.map((b) => b.x + b.width));
  const y2 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
async function moveTo(x, y, n = 44) {
  const from = { ...mouse };
  for (let i = 1; i <= n; i++) {
    const t = ease(i / n);
    mouse = { x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t };
    push(lastImg, 1); // page is static while the pointer travels; cursor drawn in post
  }
  await cur.mouse.move(x, y);
  await cap(1); // hover state
}
async function box(locator) {
  await locator.waitFor({ state: "visible" });
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  if (!b) throw new Error("no box");
  return b;
}
async function clickOn(locator, { n = 42, after = 24, live = true, rest = 0.45 } = {}) {
  const b = await box(locator);
  const x = b.x + b.width / 2;
  const y = b.y + Math.min(b.height / 2, 18);
  await moveTo(x, y, n);
  event("click", { x, y });
  await cur.mouse.click(x, y);
  if (live) await hold(after, 2);
  still(secs(rest)); // a beat after every click, so one thing happens at a time
}
async function typeText(text, perChar = 6) {
  for (const ch of text) {
    await cur.keyboard.type(ch);
    event("key");
    await cap(1);
    still(perChar - 1);
  }
}
async function waitToast(text) {
  await cur.locator("[data-sonner-toast]").filter({ hasText: text }).first().waitFor({ state: "visible", timeout: 20000 });
  await cur.waitForTimeout(250);
  event("success");
  await hold(16, 2);
  still(secs(0.9)); // time to read the confirmation
}
// Narration: mark where a line starts; `fill` pads with still frames so the scene lasts at least the line.
const marks = {};
function say(id) {
  marks[id] = meta.frames.length;
  event("vo", { id });
}
function fill(id, pad = 1.1) {
  const need = marks[id] + secs(vo[id] + pad) - meta.frames.length;
  if (need > 0) still(need);
}
async function cutTo(page, newRole, prepare) {
  still(secs(0.5)); // rest on the last shot before cutting away
  // off-camera work, then a cut (the compositor cross-dissolves; the mix adds a whoosh)
  if (prepare) await prepare(page);
  cur = page;
  role = newRole;
  await cur.waitForLoadState("networkidle");
  event("cut");
  await cap(1);
}

// ───────────── title scenes (deterministic, frame-by-frame via the Web Animations API) ─────────────
async function titleScene(html, seconds) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.setContent(html, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
  const total = secs(seconds);
  for (let f = 0; f < total; f += 2) {
    await p.evaluate((t) => document.getAnimations().forEach((a) => (a.currentTime = t)), (f / FPS) * 1000);
    const file = `i${String(++imgCount).padStart(5, "0")}.jpg`;
    await p.screenshot({ path: path.join(framesDir, file), type: "jpeg", quality: 92 });
    meta.images.push({ file, full: true });
    lastImg = meta.images.length - 1;
    for (let k = 0; k < 2 && f + k < total; k++) meta.frames.push({ img: lastImg, full: true });
  }
  await ctx.close();
}
const logo = (await fs.readFile(path.resolve("public/brand/craev-foods-white.png"))).toString("base64");
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,500..800,100&family=IBM+Plex+Sans:wght@400;500;600&display=block" rel="stylesheet">`;
const titleCss = `
*{box-sizing:border-box;margin:0}
body{width:1920px;height:1080px;overflow:hidden;background:radial-gradient(120% 90% at 20% 10%,#2f5bb5 0%,#1f4799 38%,#0e2249 100%);font-family:'IBM Plex Sans',sans-serif;color:#fff}
.grain{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.035) 1px,transparent 1px);background-size:4px 4px}
.disp{font-family:'Fraunces',serif;font-variation-settings:'SOFT' 100}
@keyframes up{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes slam{0%{opacity:0;transform:scale(1.35)}55%{opacity:1;transform:scale(.97)}100%{opacity:1;transform:scale(1)}}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes drift{from{transform:translateY(0)}to{transform:translateY(-18px)}}
`;
const INTRO = `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${titleCss}
.wrap{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 200px;animation:drift 8s linear both}
.logo{height:110px;width:auto;align-self:flex-start;object-fit:contain;animation:slam .9s cubic-bezier(.2,.8,.2,1) .4s both;transform-origin:left center}
.co{margin-top:26px;font-size:30px;color:rgba(255,255,255,.75);animation:fade .8s ease 1.1s both}
.h{margin-top:70px;font-size:96px;line-height:1.02;letter-spacing:-.02em}
.h span{display:inline-block;animation:up .8s cubic-bezier(.2,.8,.2,1) both}
.bar{margin-top:44px;height:8px;width:420px;background:#FFCE4A;border-radius:4px;transform-origin:left;animation:grow 1.1s cubic-bezier(.2,.8,.2,1) 4.2s both}
</style></head><body><div class="grain"></div><div class="wrap">
<img class="logo" src="data:image/png;base64,${logo}">
<div class="co">Wise Knead Bakes Private Limited</div>
<div class="h disp"><span style="animation-delay:2.0s">Fresh&nbsp;bakes.</span> <span style="animation-delay:2.5s">Every&nbsp;branch.</span><br><span style="animation-delay:3.1s">Every&nbsp;morning.</span></div>
<div class="bar"></div></div></body></html>`;
const OUTRO = `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${titleCss}
.wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.mark{font-size:150px;letter-spacing:-.03em;animation:slam .9s cubic-bezier(.2,.8,.2,1) .3s both}
.tag{margin-top:24px;font-size:44px;color:#FFCE4A}
.tag span{display:inline-block;animation:up .7s cubic-bezier(.2,.8,.2,1) both;margin:0 10px}
.for{margin-top:90px;display:flex;align-items:center;gap:22px;font-size:26px;color:rgba(255,255,255,.75);animation:fade .9s ease 2.6s both}
.for img{height:58px}
</style></head><body><div class="grain"></div><div class="wrap">
<div class="mark disp">Kneadly</div>
<div class="tag disp"><span style="animation-delay:1.0s">Order.</span><span style="animation-delay:1.3s">Bake.</span><span style="animation-delay:1.6s">Invoice.</span><span style="animation-delay:1.9s">Deliver.</span></div>
<div class="for"><img src="data:image/png;base64,${logo}"><span>Built for Wise Knead Bakes</span></div>
</div></body></html>`;

// ───────────── sessions ─────────────
async function session(email, password) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF });
  const page = await ctx.newPage();
  await page.goto(`${base}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.addStyleTag({ content: "::-webkit-scrollbar{display:none}" }).catch(() => undefined);
  return page;
}
const client = await session("purchase@chaipoint.demo", "Kneadly@Chai1");
const bakery = await session("manager@wiseknead.demo", "Kneadly@Admin1");
const hideScrollbars = async (p) => p.addStyleTag({ content: "html{scrollbar-width:none}" }).catch(() => undefined);
const PNT = "Panathur Central Kitchen";
const KRM = "Koramangala 5th Block";
const HYD = "Hyderabad Gachibowli";
const tab = (p, name) => p.getByRole("tab", { name: new RegExp(name) });

// ───────────── the film ─────────────
console.log("intro…");
event("intro");
say("v01");
event("logoHit", { frame: secs(0.9) });
await titleScene(INTRO, Math.max(7.2, vo.v01 + 2.4));

// Client home → order sheet
cur = client;
role = "Chai Point, client";
await client.goto(`${base}/portal`);
await client.waitForLoadState("networkidle");
await hideScrollbars(client);
event("cut");
cam(1, VW / 2, VH / 2);
await cap(1);
say("v02");
still(secs(2.0));
await clickOn(client.getByRole("main").getByRole("link", { name: "New order", exact: true }), { after: 4 });
await client.waitForURL(/\/portal\/order/);
await client.waitForLoadState("networkidle");
await hideScrollbars(client);
await cap(1);
fill("v02");

// Typing across branches
say("v03");
const cell = (prod, br) => client.getByLabel(`${prod} for ${br}`);
const grid = await box(client.locator("table").first());
fit({ x: grid.x, y: grid.y, width: grid.width, height: Math.min(grid.height, 420) }, { hi: 1.3 });
still(secs(1.3));
const entries = [
  ["CP Samosa 100G", PNT, "120"],
  ["CP Soft Pav 80G", PNT, "240"],
  ["CP Premium Egg Puff 125G", KRM, "60"],
  ["CP Walnut Brownie 100G", HYD, "24"],
];
for (const [prod, br, q] of entries) {
  await clickOn(cell(prod, br), { n: 22, after: 2 });
  await typeText(q, 7);
  still(8);
}
const foot = await box(client.locator("tfoot"));
cam(1.3, foot.x + foot.width * 0.62, foot.y - 40);
still(secs(2.2));
fill("v03");

// Review and place
say("v04");
cam(1, VW / 2, VH / 2);
await clickOn(client.getByRole("button", { name: "Review order" }), { after: 12 });
const dlg = client.getByRole("dialog");
fit(await box(dlg), { hi: 1.35, margin: 30 });
await hold(20, 2);
still(secs(1.6));
await clickOn(dlg.getByRole("button", { name: /Place order for/ }), { after: 2 });
await client.waitForURL(/\/portal\/orders\/[a-z0-9]+$/);
const orderPath = new URL(client.url()).pathname;
const orderId = orderPath.split("/").pop();
await client.waitForLoadState("networkidle");
cam(1, VW / 2, VH / 2);
await waitToast("placed");
fill("v04");

// Bakery: Today → order
await cutTo(bakery, "Wise Knead Bakes, bakery", async (p) => {
  await p.goto(`${base}/admin`);
  await hideScrollbars(p);
});
say("v05");
cam(1, VW / 2, VH / 2);
still(secs(0.6));
const queue = await box(bakery.locator("section[aria-label='Waiting on you']"));
fit(queue, { hi: 1.4 });
still(secs(2.2));
cam(1, VW / 2, VH / 2);
await clickOn(bakery.locator("tbody tr").filter({ hasText: "Chai Point" }).first(), { after: 2 });
await bakery.waitForURL(/\/admin\/orders\/.+/);
await bakery.waitForLoadState("networkidle");
await hideScrollbars(bakery);
await cap(1);
fill("v05");

// Revise Panathur, accept the rest
say("v06");
const panel = bakery.locator("div.rounded-lg.border.bg-paper").filter({ has: bakery.getByRole("heading", { level: 2, name: PNT }) }).first();
await clickOn(bakery.getByRole("button", { name: "Change quantities" }), { after: 6 });
const qtyInput = bakery.getByLabel("Confirmed quantity for Samosa 100 g");
fit(await box(qtyInput), { hi: 1.6, margin: 260 });
still(secs(0.4));
await clickOn(qtyInput, { n: 20, after: 2 });
await bakery.keyboard.press("Control+A");
await typeText("90", 7);
const reason = bakery.getByLabel(/Reason for the change/);
fit(union(await box(reason), await box(bakery.getByRole("button", { name: "Confirm with these quantities" }))), { hi: 1.45, margin: 80 });
await clickOn(reason, { n: 22, after: 2 });
await typeText("Only 90 samosas possible tomorrow; agreed on call.", 3);
await clickOn(bakery.getByRole("button", { name: "Confirm with these quantities" }), { after: 2 });
await waitToast("Confirmed with changes");
cam(1.25, VW / 2, 260);
still(secs(0.8));
await clickOn(bakery.getByRole("button", { name: /Accept all \d+ pending/ }), { after: 2 });
await waitToast("Accepted");
fill("v06");
void panel;

// Kitchen board
say("v07");
cam(1, VW / 2, VH / 2);
await clickOn(bakery.getByRole("navigation", { name: "Bakery console" }).getByRole("link", { name: /^Kitchen/ }), { after: 2 });
await bakery.waitForURL(/\/admin\/kitchen/);
await bakery.waitForLoadState("networkidle");
await hideScrollbars(bakery);
await cap(1);
still(secs(0.8));
cam(1.3, VW * 0.6, VH * 0.62);
still(secs(2.6));
fill("v07");

// Prepare + invoice
await cutTo(bakery, "Wise Knead Bakes, bakery", async (p) => {
  await p.goto(`${base}/admin/orders/${orderId}`);
  await p.waitForLoadState("networkidle");
  await hideScrollbars(p);
  for (const b of [KRM, HYD]) {
    await tab(p, b).click();
    await p.getByRole("button", { name: "Mark prepared and issue invoice" }).click();
    await p.locator("[data-sonner-toast]").filter({ hasText: "issued" }).first().waitFor();
  }
  await tab(p, PNT).click();
  await p.waitForTimeout(400);
});
say("v08");
cam(1, VW / 2, VH / 2);
const prep = bakery.getByRole("button", { name: "Mark prepared and issue invoice" });
fit(await box(prep), { hi: 1.5, margin: 300 });
still(secs(0.3));
await clickOn(prep, { after: 2 });
await waitToast("issued");
const invHref = await bakery.getByRole("link", { name: "Invoice", exact: true }).getAttribute("href");
await cutTo(bakery, "Wise Knead Bakes, bakery", async (p) => {
  await p.goto(`${base}${invHref}?format=html`);
});
cam(1.0, VW / 2, VH / 2);
still(secs(1.0));
cam(1.4, VW * 0.42, VH * 0.36);
still(secs(2.6));
await bakery.mouse.wheel(0, 600);
await bakery.waitForTimeout(500);
await cap(1);
cam(1.35, VW / 2, VH * 0.55);
still(secs(1.6));
fill("v08");

// Client reports payment; bakery confirms; dispatch gate
await cutTo(client, "Chai Point, client", async (p) => {
  await p.goto(`${base}${orderPath}`);
  await p.waitForLoadState("networkidle");
  await hideScrollbars(p);
  await tab(p, PNT).click();
  await p.waitForTimeout(300);
});
say("v09");
cam(1, VW / 2, VH / 2);
const paidBtn = client.getByRole("button", { name: "I've paid this invoice" });
fit(await box(paidBtn), { hi: 1.4, margin: 320 });
still(secs(0.3));
await clickOn(paidBtn, { after: 12 });
const pd = client.getByRole("dialog");
fit(await box(pd), { hi: 1.5, margin: 30 });
const ref = pd.getByLabel("UTR or payment reference");
await clickOn(ref, { n: 18, after: 2 });
await typeText("UTR428817736521", 3);
await clickOn(pd.getByRole("button", { name: "Report payment" }), { after: 2 });
cam(1, VW / 2, VH / 2);
await waitToast("Payment reported");
await cutTo(bakery, "Wise Knead Bakes, bakery", async (p) => {
  await p.goto(`${base}/admin/orders/${orderId}`);
  await p.waitForLoadState("networkidle");
  await hideScrollbars(p);
  await tab(p, PNT).click();
  await p.waitForTimeout(300);
});
const confirmBtn = bakery.getByRole("button", { name: "Confirm payment received" });
fit(await box(confirmBtn), { hi: 1.4, margin: 340 });
still(secs(0.3));
await clickOn(confirmBtn, { after: 2 });
await waitToast("Payment confirmed");
const gate = bakery.getByText(/still unpaid/);
fit(union(await box(gate), await box(bakery.getByRole("button", { name: "Dispatch", exact: true }))), { hi: 1.7, margin: 60 });
still(secs(2.4));
fill("v09");

// Dispatch, deliver, client confirms
await cutTo(bakery, "Wise Knead Bakes, bakery", async (p) => {
  for (const b of [KRM, HYD]) {
    await tab(p, b).click();
    await p.getByRole("button", { name: "Mark paid" }).click();
    await p.locator("[data-sonner-toast]").filter({ hasText: "Payment confirmed" }).first().waitFor();
    await p.waitForTimeout(300);
  }
  for (const b of [KRM, HYD]) {
    await tab(p, b).click();
    await p.getByRole("button", { name: "Dispatch", exact: true }).click();
    await p.getByRole("dialog").getByRole("button", { name: "Dispatch", exact: true }).click();
    await p.locator("[data-sonner-toast]").filter({ hasText: "Dispatched" }).first().waitFor();
    await p.getByRole("button", { name: "Mark delivered" }).click();
    await p.locator("[data-sonner-toast]").filter({ hasText: "Marked delivered" }).first().waitFor();
    await p.waitForTimeout(300);
  }
  await tab(p, PNT).click();
  await p.waitForTimeout(1500);
});
say("v10");
cam(1, VW / 2, VH / 2);
await clickOn(bakery.getByRole("button", { name: "Dispatch", exact: true }), { after: 12 });
const dd = bakery.getByRole("dialog");
fit(await box(dd), { hi: 1.45, margin: 30 });
await clickOn(dd.getByLabel("E-way bill number"), { n: 18, after: 2 });
await typeText("331012345678", 3);
await clickOn(dd.getByRole("button", { name: "Dispatch", exact: true }), { after: 2 });
cam(1, VW / 2, VH / 2);
await waitToast("Dispatched");
await clickOn(bakery.getByRole("button", { name: "Mark delivered" }), { after: 2 });
await waitToast("Marked delivered");
await cutTo(client, "Chai Point, client", async (p) => {
  await p.goto(`${base}${orderPath}`);
  await p.waitForLoadState("networkidle");
  await hideScrollbars(p);
  for (const b of [KRM, HYD]) {
    await tab(p, b).click();
    await p.getByRole("button", { name: "Confirm we received it" }).click();
    await p.locator("[data-sonner-toast]").filter({ hasText: "complete" }).first().waitFor();
    await p.waitForTimeout(300);
  }
  await tab(p, PNT).click();
  await p.waitForTimeout(400);
});
const recv = client.getByRole("button", { name: "Confirm we received it" });
fit(await box(recv), { hi: 1.4, margin: 320 });
await clickOn(recv, { after: 2 });
await waitToast("complete");
await client.reload();
await client.waitForLoadState("networkidle");
await hideScrollbars(client);
cam(1.3, VW * 0.42, VH * 0.36);
await cap(1);
event("success");
still(secs(1.4));
fill("v10");

// Analytics
await cutTo(bakery, "Wise Knead Bakes, bakery", async (p) => {
  await p.goto(`${base}/admin/analytics`);
  await hideScrollbars(p);
});
say("v11");
cam(1, VW / 2, VH / 2);
still(secs(0.6));
cam(1.25, VW * 0.58, VH * 0.55);
still(secs(3.0));
cam(1, VW / 2, VH / 2);
still(secs(1.0));
fill("v11");

// Outro
event("cut");
event("outro");
say("v12");
event("logoHit", { frame: meta.frames.length + secs(0.8) });
await titleScene(OUTRO, Math.max(6.0, vo.v12 + 2.6));

await fs.writeFile(path.join(work, "meta.json"), JSON.stringify(meta));
console.log(`frames: ${meta.frames.length} (${(meta.frames.length / FPS).toFixed(1)} s), images: ${meta.images.length}, events: ${meta.events.length}`);
await browser.close();
