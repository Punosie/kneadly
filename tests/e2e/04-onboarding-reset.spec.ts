import { expect, test } from "@playwright/test";
import { as, expectToast, login } from "./helpers";

test.describe.configure({ mode: "serial" });

const NEW_EMAIL = "owner@thirdspace.demo";
let inviteLink = "";

test("bakery invites a client and copies the secure link", async ({ browser }) => {
  const { ctx, page } = await as(browser, "admin");
  await page.goto("/admin/clients");
  await page.getByRole("button", { name: "Invite a client" }).first().click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Company legal name").fill("Third Space Cafés Private Limited");
  await d.getByLabel("Short name").fill("Third Space");
  await d.getByLabel(/^Primary branch/).fill("MG Road");
  await d.getByLabel("Branch city").fill("Bengaluru");
  await d.getByLabel(/^Primary contact/).fill("Neha Iyer");
  await d.getByLabel("Contact number").fill("9811122233");
  await d.getByLabel(/^Primary email/).fill(NEW_EMAIL);
  await d.getByLabel("Email the link to the primary email").uncheck();
  await d.getByRole("button", { name: "Create invitation" }).click();
  await expectToast(page, "Invitation created");
  inviteLink = await d.getByRole("textbox", { name: "Link" }).inputValue();
  expect(inviteLink).toMatch(/\/register\/[A-Za-z0-9_-]{40,}$/);
  await ctx.close();
});

test("registration only works with the invited email, then waits for approval", async ({ page }) => {
  await page.goto(inviteLink);
  await expect(page.getByRole("heading", { name: "Set up your ordering account" })).toBeVisible();
  const fill = async (label: string, value: string) =>
    page.getByLabel(new RegExp(`^${label}`)).fill(value); // labels may end with "(required)"
  await fill("Email", "someone.else@thirdspace.demo");
  await fill("Password", "Kneadly@Third1");
  await fill("Repeat password", "Kneadly@Third1");
  await fill("Address line 1", "No. 5, MG Road");
  await fill("City", "Bengaluru");
  await fill("PIN code", "560001");
  await fill("Account number", "123456789012");
  await fill("Account name", "THIRD SPACE CAFES PVT LTD");
  await fill("Bank name", "HDFC BANK");
  await fill("Branch name", "MG ROAD");
  await fill("IFSC", "HDFC0000001");
  await page.getByRole("button", { name: "Send for approval" }).click();
  await expect(page.getByText("This isn't the invited email address.")).toBeVisible();
  await fill("Email", NEW_EMAIL);
  await page.getByRole("button", { name: "Send for approval" }).click();
  await page.waitForURL(/\/account-status$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("reviewing your details");
  // The link can't be reused.
  await page.goto(inviteLink);
  await expect(page.getByRole("heading", { name: "This link can't be used" })).toBeVisible();
});

test("bakery approves the registration; the client can then order", async ({ browser }) => {
  const admin = await as(browser, "admin");
  await admin.page.goto("/admin/clients?tab=pending");
  await admin.page.getByRole("link", { name: /Third Space/ }).click();
  await admin.page.getByRole("button", { name: "Approve account" }).click();
  await expectToast(admin.page, /Approved\. Client code WKB-[2-9A-HJKMNP-Z]{6}/);
  await admin.ctx.close();

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, NEW_EMAIL, "Kneadly@Third1");
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/portal/order");
  await expect(page.getByText("Your product list is being set up")).toBeVisible();
  await ctx.close();
});

test("password reset needs the bakery's approval", async ({ browser, page }) => {
  await page.goto("/forgot");
  await page.getByLabel("Email").fill("procurement@firstclub.demo");
  await page.getByRole("button", { name: "Request a reset" }).click();
  await expect(page.getByRole("heading", { name: "Request sent" })).toBeVisible();

  const admin = await as(browser, "admin");
  await admin.page.goto("/admin/requests");
  const row = admin.page.locator("li").filter({ hasText: "procurement@firstclub.demo" });
  await row.getByLabel("Email the link").uncheck();
  await row.getByRole("button", { name: "Approve reset" }).click();
  const link = await admin.page.getByRole("dialog").getByRole("textbox", { name: "Link" }).inputValue();
  await admin.ctx.close();

  await page.goto(link);
  await page.getByLabel("New password", { exact: true }).fill("Kneadly@First2");
  await page.getByLabel("Repeat new password", { exact: true }).fill("Kneadly@First2");
  await page.getByRole("button", { name: "Save new password" }).click();
  await page.waitForURL(/\/login\?reset=1$/);
  await login(page, "procurement@firstclub.demo", "Kneadly@First2");
  await expect(page).toHaveURL(/\/portal$/);
});
