import { expect, type Browser, type Page } from "@playwright/test";

export const ACCOUNTS = {
  admin: { email: "manager@wiseknead.demo", password: "Kneadly@Admin1" },
  chai: { email: "purchase@chaipoint.demo", password: "Kneadly@Chai1" },
  firstclub: { email: "procurement@firstclub.demo", password: "Kneadly@First1" },
  pending: { email: "arjun@monsoonkitchens.demo", password: "Kneadly@Monsoon1" },
} as const;

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** A separate browser context per person, like two people on two laptops. */
export async function as(browser: Browser, who: keyof typeof ACCOUNTS) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, ACCOUNTS[who].email, ACCOUNTS[who].password);
  return { ctx, page };
}

export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}
