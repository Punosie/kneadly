// Dev helper: signs in as each demo account, visits key pages, saves screenshots and reports
// console errors / failed requests.   node scripts/screenshots.mjs <outDir> [baseUrl]
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? "tmp-shots";
const base = process.argv[3] ?? "http://localhost:3000";
await fs.mkdir(out, { recursive: true });

const ACCOUNTS = {
  admin: { email: "manager@wiseknead.demo", password: "Kneadly@Admin1" },
  chai: { email: "purchase@chaipoint.demo", password: "Kneadly@Chai1" },
};

const PAGES = {
  admin: [
    "/admin", "/admin/orders", "FIRST_ORDER", "/admin/kitchen", "/admin/invoices", "/admin/clients", "FIRST_CLIENT",
    "/admin/clients?tab=pending", "/admin/products", "/admin/transporters", "/admin/templates", "/admin/templates?tab=invoice",
    "/admin/analytics", "/admin/requests", "/admin/outbox", "/admin/staff",
  ],
  chai: ["/portal", "/portal/order", "/portal/orders", "FIRST_ORDER", "/portal/invoices", "/portal/suggested", "/portal/analytics", "/portal/profile", "/portal/profile?tab=branches", "/admin"],
};

const browser = await chromium.launch();
const problems = [];
for (const [who, acct] of Object.entries(ACCOUNTS)) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && problems.push(`[${who}] console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`[${who}] pageerror: ${e.message}`));
  page.on("response", (r) => r.status() >= 500 && problems.push(`[${who}] ${r.status()} ${r.url()}`));
  await page.goto(`${base}/login`);
  await page.waitForTimeout(700);
  if (who === "admin") await page.screenshot({ path: path.join(out, "00-login.png") });
  await page.fill('input[name="email"]', acct.email);
  await page.fill('input[name="password"]', acct.password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  problems.push(`[${who}] landed on ${new URL(page.url()).pathname}`);
  let i = 1;
  for (let p of PAGES[who]) {
    if (p === "FIRST_ORDER") {
      const prefix = who === "admin" ? "/admin/orders" : "/portal/orders";
      await page.goto(`${base}${prefix}?status=all`);
      await page.locator("tbody tr").first().click();
      await page.waitForURL((u) => /orders\/.+/.test(u.pathname));
      p = new URL(page.url()).pathname;
    } else if (p === "FIRST_CLIENT") {
      await page.goto(`${base}/admin/clients`);
      await page.locator("tbody a").first().click();
      await page.waitForURL((u) => /clients\/.+/.test(u.pathname));
      p = new URL(page.url()).pathname;
    } else {
      await page.goto(`${base}${p}`);
    }
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    const name = `${who}-${String(i++).padStart(2, "0")}-${p.replace(/[\/?=]/g, "_").slice(0, 40)}.png`;
    await page.screenshot({ path: path.join(out, name), fullPage: false });
    console.log("shot", name);
  }
  await ctx.close();
}
await browser.close();
console.log(problems.join("\n") || "no problems");
