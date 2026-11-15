// Records an end-to-end demo video of Kneadly by driving the real app.
//   node scripts/record-demo.mjs <outDir> [baseUrl]
// Run it against a server using the TEST database (it places and completes a real order).
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? "demo";
const base = process.argv[3] ?? "http://localhost:3100";
await fs.mkdir(out, { recursive: true });

const W = 1440;
const H = 900;
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: W, height: H },
  recordVideo: { dir: out, size: { width: W, height: H } },
});

// Visible cursor with a click ripple (headless video has no pointer of its own).
await context.addInitScript(() => {
  const install = () => {
    if (document.getElementById("__cursor")) return;
    const c = document.createElement("div");
    c.id = "__cursor";
    Object.assign(c.style, {
      position: "fixed", left: "0px", top: "0px", width: "22px", height: "22px", zIndex: "2147483647",
      pointerEvents: "none", transform: "translate(-3px,-2px)", transition: "left .02s linear, top .02s linear",
    });
    c.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.8L4 20z" fill="#121a2e" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    window.addEventListener("mousemove", (e) => {
      c.style.left = `${e.clientX}px`;
      c.style.top = `${e.clientY}px`;
    }, true);
    window.addEventListener("mousedown", (e) => {
      const r = document.createElement("div");
      Object.assign(r.style, {
        position: "fixed", left: `${e.clientX - 18}px`, top: `${e.clientY - 18}px`, width: "36px", height: "36px",
        borderRadius: "50%", border: "3px solid #FFCE4A", zIndex: "2147483646", pointerEvents: "none",
        transition: "transform .45s ease-out, opacity .45s ease-out",
      });
      document.body.appendChild(r);
      requestAnimationFrame(() => {
        r.style.transform = "scale(1.8)";
        r.style.opacity = "0";
      });
      setTimeout(() => r.remove(), 500);
    }, true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
});

const page = await context.newPage();
let caption = { title: "", tag: "" };
let mouse = { x: W / 2, y: H / 2 };

async function drawCaption() {
  await page
    .evaluate(({ title, tag }) => {
      let el = document.getElementById("__cap");
      if (!title) {
        el?.remove();
        return;
      }
      if (!el) {
        el = document.createElement("div");
        el.id = "__cap";
        Object.assign(el.style, {
          position: "fixed", left: "20px", bottom: "20px", zIndex: "2147483645",
          background: "rgba(14,34,73,.94)", color: "#fff", padding: "14px 24px 15px", borderRadius: "14px",
          font: "500 19px/1.4 'IBM Plex Sans', system-ui, sans-serif", maxWidth: "560px", width: "max-content",
          textAlign: "left", boxShadow: "0 14px 40px rgba(14,34,73,.35)", pointerEvents: "none",
        });
        document.body.appendChild(el);
      }
      el.innerHTML =
        (tag ? `<div style="font-size:13px;font-weight:600;color:#FFCE4A;margin-bottom:3px">${tag}</div>` : "") + title;
    }, caption)
    .catch(() => undefined);
}
page.on("load", () => void drawCaption());

const wait = (ms) => page.waitForTimeout(ms);
const rail = (name) => page.getByRole("navigation", { name: "Bakery console" }).getByRole("link", { name });
const topnav = (name) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true });
async function say(title, tag = caption.tag, hold = 2600) {
  caption = { title, tag };
  await drawCaption();
  await wait(hold);
}

async function moveTo(locator) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  if (!b) return;
  const x = b.x + b.width / 2;
  const y = b.y + Math.min(b.height / 2, 20);
  await page.mouse.move(x, y, { steps: 22 });
  mouse = { x, y };
  await wait(220);
}
async function click(locator, after = 700) {
  await locator.waitFor({ state: "visible" });
  await moveTo(locator);
  await locator.click();
  await wait(after);
}
async function type(locator, text, delay = 55) {
  await click(locator, 150);
  await locator.fill("");
  await locator.pressSequentially(text, { delay });
  await wait(250);
}
async function scrollBy(dy, steps = 6) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await wait(70);
  }
  await wait(500);
}

async function signIn(email, password, tag) {
  await page.goto(`${base}/login`);
  await page.waitForLoadState("networkidle");
  caption = { title: `Signing in as ${tag.replace(/ \(.*\)$/, "")}.`, tag };
  await drawCaption();
  await type(page.getByLabel("Email"), email, 35);
  await type(page.getByLabel("Password"), password, 35);
  await click(page.getByRole("button", { name: "Sign in" }), 200);
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.waitForLoadState("networkidle");
  await drawCaption();
}
async function signOut() {
  await click(page.getByRole("button", { name: "Sign out" }), 300);
  await page.waitForURL(/\/login/);
}
async function openBranch(name) {
  await click(page.getByRole("tab", { name: new RegExp(name) }), 600);
}
async function toast(text) {
  await page.locator("[data-sonner-toast]").filter({ hasText: text }).first().waitFor({ state: "visible", timeout: 20000 });
  await wait(900);
}

const PNT = "Panathur Central Kitchen";
const KRM = "Koramangala 5th Block";
const HYD = "Hyderabad Gachibowli";
const CLIENT = "Chai Point (client)";
const BAKERY = "Wise Knead Bakes (bakery manager)";

// ── 1. Intro
await page.goto(`${base}/login`);
await page.waitForLoadState("networkidle");
await say("Kneadly: B2B ordering for Wise Knead Bakes. One sign-in page for the bakery and all its clients.", "End-to-end demo", 4200);
await say("The account decides where you land: clients go to their portal, the bakery to its console.", "One sign-in", 3200);

// ── 2. Client places an order for several branches
await signIn("purchase@chaipoint.demo", "Kneadly@Chai1", CLIENT);
await say("Chai Point's home: orders in progress, invoices to pay and anything that needs their attention.", CLIENT, 3600);
await click(page.getByRole("main").getByRole("link", { name: "New order", exact: true }), 400);
await page.waitForURL(/\/portal\/order/);
await page.waitForLoadState("networkidle");
await say("The order sheet: products down the side, one column per branch. Prices are Chai Point's own.", CLIENT, 3400);
await type(page.getByLabel(`CP Samosa 100G for ${PNT}`), "120");
await say("Typed quantities turn yellow, and each branch's total with GST updates live at the bottom.", CLIENT, 1200);
await type(page.getByLabel(`CP Soft Pav 80G for ${PNT}`), "240");
await type(page.getByLabel(`CP Premium Egg Puff 125G for ${KRM}`), "60");
await type(page.getByLabel(`CP Premium Veg Puff 120G for ${KRM}`), "45");
await say("Hyderabad is in Telangana, so its branch is billed with IGST instead of CGST + SGST.", CLIENT, 1000);
await type(page.getByLabel(`CP Walnut Brownie 100G for ${HYD}`), "24");
await type(page.getByLabel(`CP Blueberry Muffin 100G for ${HYD}`), "30");
await wait(1200);
await say("Click any product to see its ingredients, allergens and shelf life.", CLIENT, 600);
await click(page.getByRole("button", { name: "About Walnut Brownie 100 g" }), 2600);
await page.keyboard.press("Escape");
await wait(700);
await click(page.getByRole("button", { name: "Review order" }), 900);
await say("Review: each branch becomes its own purchase order, with its own tax shown.", CLIENT, 3600);
await click(page.getByRole("dialog").getByRole("button", { name: /Place order for/ }), 300);
await page.waitForURL(/\/portal\/orders\/[a-z0-9]+$/);
const orderUrlPath = new URL(page.url()).pathname;
const orderId = orderUrlPath.split("/").pop();
await page.waitForLoadState("networkidle");
await say("Order placed. Three purchase orders went to the bakery, each waiting for confirmation.", CLIENT, 3600);
await scrollBy(420);
await wait(1500);
await scrollBy(-420);

// ── 3. Bakery reviews, revises and accepts
await signOut();
await signIn("manager@wiseknead.demo", "Kneadly@Admin1", BAKERY);
await say("The bakery's Today screen shows everything waiting on them, starting with the new order.", BAKERY, 3800);
await click(rail(/^Orders/), 300);
await page.waitForLoadState("networkidle");
await click(page.locator("tbody tr").filter({ hasText: "Chai Point" }).first(), 300);
await page.waitForURL(/\/admin\/orders\/.+/);
await page.waitForLoadState("networkidle");
await say("One tab per branch purchase order, plus a gross view of the whole order.", BAKERY, 3000);
await say("Panathur can only get 90 samosas tomorrow. The bakery confirms it with changed quantities and a reason.", BAKERY, 1200);
await click(page.getByRole("button", { name: "Change quantities" }), 500);
await type(page.getByLabel("Confirmed quantity for Samosa 100 g"), "90");
await type(page.getByLabel(/Reason for the change/), "Only 90 samosas possible tomorrow; agreed with Umapathy on call.", 22);
await wait(800);
await click(page.getByRole("button", { name: "Confirm with these quantities" }), 300);
await toast("Confirmed with changes");
await say("The purchase order is now revision R1. The client sees the original and the revised version.", BAKERY, 3200);
await click(page.getByRole("button", { name: /Accept all \d+ pending/ }), 300);
await toast("Accepted");
await say("The other branches are accepted in full. Everything is now in the kitchen.", BAKERY, 2600);

// Kitchen board
await click(rail(/^Kitchen/), 300);
await page.waitForLoadState("networkidle");
await say("The kitchen board totals what to bake per product for each delivery day, across all clients.", BAKERY, 4000);
await scrollBy(380);
await wait(1200);
await page.goto(`${base}/admin/orders/${orderId}`);
await page.waitForLoadState("networkidle");

// Prepare and invoice each branch
await say("Once baked and packed, each branch is marked prepared, which issues its GST tax invoice.", BAKERY, 1500);
for (const b of [PNT, KRM, HYD]) {
  await openBranch(b);
  await click(page.getByRole("button", { name: "Mark prepared and issue invoice" }), 300);
  await toast("issued");
}
// Show the invoice document for Hyderabad (IGST)
const invHref = await page.getByRole("link", { name: "Invoice", exact: true }).getAttribute("href");
await say("Invoices follow the bakery's existing format. Here is Hyderabad's, with IGST.", BAKERY, 1200);
await page.goto(`${base}${invHref}?format=html`);
await page.waitForLoadState("networkidle");
await drawCaption();
await wait(2600);
await scrollBy(520, 8);
await wait(1800);
await page.goto(`${base}/admin/orders/${orderId}`);
await page.waitForLoadState("networkidle");

// ── 4. Client reports payment
await signOut();
await signIn("purchase@chaipoint.demo", "Kneadly@Chai1", CLIENT);
await page.goto(`${base}${orderUrlPath}`);
await page.waitForLoadState("networkidle");
await say("Chai Point sees the confirmed quantities, the revision note and three invoices to pay.", CLIENT, 3000);
await openBranch(PNT);
await scrollBy(300);
await wait(1200);
await scrollBy(-300);
await say("Payment happens by bank transfer outside the app. The client just reports the reference.", CLIENT, 1000);
await click(page.getByRole("button", { name: "I've paid this invoice" }), 500);
await type(page.getByLabel("UTR or payment reference"), "UTR428817736521", 45);
await click(page.getByRole("button", { name: "Report payment" }), 300);
await toast("Payment reported");

// ── 5. Bakery confirms payments; dispatch gate; dispatch and deliver
await signOut();
await signIn("manager@wiseknead.demo", "Kneadly@Admin1", BAKERY);
await page.goto(`${base}/admin/orders/${orderId}`);
await page.waitForLoadState("networkidle");
await openBranch(PNT);
await say("The bakery confirms the payment once it reaches the bank.", BAKERY, 1200);
await click(page.getByRole("button", { name: "Confirm payment received" }), 300);
await toast("Payment confirmed");
await moveTo(page.getByRole("button", { name: "Dispatch", exact: true }));
await say("Dispatch stays locked until every branch invoice in the order is paid.", BAKERY, 3600);
for (const b of [KRM, HYD]) {
  await openBranch(b);
  await click(page.getByRole("button", { name: "Mark paid" }), 300);
  await toast("Payment confirmed");
}
await say("All invoices paid: the order can leave the bakery. Transport details print on the invoice.", BAKERY, 1500);
let first = true;
for (const b of [PNT, KRM, HYD]) {
  await openBranch(b);
  await click(page.getByRole("button", { name: "Dispatch", exact: true }), 600);
  const d = page.getByRole("dialog");
  if (first) {
    await type(d.getByLabel("E-way bill number"), "331012345678", 40);
    await type(d.getByLabel("LR number"), "LR-55021", 40);
    await wait(500);
  }
  await click(d.getByRole("button", { name: "Dispatch", exact: true }), 300);
  await toast("Dispatched");
  if (first) await say("On the road. When the van arrives, the bakery marks it delivered.", BAKERY, 1800);
  await click(page.getByRole("button", { name: "Mark delivered" }), 300);
  await toast("Marked delivered");
  first = false;
}

// ── 6. Client confirms receipt
await signOut();
await signIn("purchase@chaipoint.demo", "Kneadly@Chai1", CLIENT);
await page.goto(`${base}${orderUrlPath}`);
await page.waitForLoadState("networkidle");
await say("Each branch confirms it received its delivery, which closes that purchase order.", CLIENT, 1500);
for (const b of [PNT, KRM, HYD]) {
  await openBranch(b);
  await click(page.getByRole("button", { name: "Confirm we received it" }), 300);
  await toast("complete");
}
await page.reload();
await page.waitForLoadState("networkidle");
await drawCaption();
await say("Completed. The history on the right records every step and who took it.", CLIENT, 3800);
await click(topnav("Analytics"), 300);
await page.waitForLoadState("networkidle");
await say("Clients get their own analytics: spend by day, by branch and by product.", CLIENT, 3600);

// ── 7. Bakery extras
await signOut();
await signIn("manager@wiseknead.demo", "Kneadly@Admin1", BAKERY);
await click(rail(/^Clients/), 300);
await page.waitForLoadState("networkidle");
await say("New clients are invited with a secure 24-hour link and approved by the bakery before they can order.", BAKERY, 3600);
await click(page.getByRole("link", { name: /Awaiting approval/ }), 300);
await page.waitForLoadState("networkidle");
await click(page.getByRole("link", { name: /Monsoon Kitchens/ }), 300);
await page.waitForLoadState("networkidle");
await say("Review the registration, correct anything, then approve. Approval creates the client code.", BAKERY, 1500);
await click(page.getByRole("button", { name: "Approve account" }), 300);
await toast("Approved");
await click(rail(/^Templates/), 300);
await page.waitForLoadState("networkidle");
await say("Purchase order and invoice templates can be edited, with a live A4 preview.", BAKERY, 3800);
await click(rail(/^Analytics/), 300);
await page.waitForLoadState("networkidle");
await say("And the bakery's analytics across all clients and products.", BAKERY, 3800);
await say("Kneadly for Wise Knead Bakes: order, confirm, bake, invoice, collect, dispatch and deliver, in one place.", "Thank you", 4200);

const video = page.video();
await context.close();
const final = path.join(out, "kneadly-end-to-end-demo.webm");
await video.saveAs(final);
await video.delete();
await browser.close();
console.log("saved", final);
