import { expect, test } from "@playwright/test";
import { ACCOUNTS, login } from "./helpers";

test.describe("one sign-in page, routed by account", () => {
  test("bakery manager lands on the bakery console", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Pradeepa");
  });

  test("client lands on their portal and can't open the bakery console", async ({ page }) => {
    await login(page, ACCOUNTS.chai.email, ACCOUNTS.chai.password);
    await expect(page).toHaveURL(/\/portal$/);
    await expect(page.getByText("Ordering from Wise Knead Bakes")).toBeVisible();
    await page.goto("/admin/orders");
    await expect(page).toHaveURL(/\/portal$/);
  });

  test("bakery staff are kept out of the client portal", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await page.goto("/portal/order");
    await expect(page).toHaveURL(/\/admin$/);
  });

  test("a registration awaiting approval sees its status, not the portal", async ({ page }) => {
    await login(page, ACCOUNTS.pending.email, ACCOUNTS.pending.password);
    await expect(page).toHaveURL(/\/account-status$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("reviewing your details");
    await page.goto("/portal");
    await expect(page).toHaveURL(/\/account-status$/);
  });

  test("wrong password is refused with a clear message", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.chai.email);
    await page.getByLabel("Password").fill("not-the-password1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("That email and password don't match an account.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("signed-out visitors are sent to sign in", async ({ page }) => {
    await page.goto("/portal/orders");
    await expect(page).toHaveURL(/\/login\?next=%2Fportal%2Forders/);
  });
});
