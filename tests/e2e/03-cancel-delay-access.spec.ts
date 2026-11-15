import { expect, test } from "@playwright/test";
import { as, expectToast } from "./helpers";

test.describe.configure({ mode: "serial" });

let orderId = "";

test("client can cancel while the bakery hasn't confirmed yet", async ({ browser }) => {
  const { ctx, page } = await as(browser, "firstclub");
  await page.goto("/portal/order");
  await page.getByLabel("Herbs & Co Sesame Lavash 100 g for Hoskote Warehouse").fill("50");
  await page.getByRole("button", { name: "Review order" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Place order for/ }).click();
  await page.waitForURL(/\/portal\/orders\/[a-z0-9]+$/);
  orderId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Cancel this branch order" }).click();
  await page.getByRole("dialog").getByLabel("Reason").fill("Ordered the wrong day.");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel branch order" }).click();
  await expectToast(page, "Cancelled");
  await expect(page.getByText("Cancelled by the client: Ordered the wrong day.")).toBeVisible();
  await ctx.close();
});

test("bakery can delay an open branch order; the client sees the new date", async ({ browser }) => {
  const client = await as(browser, "firstclub");
  await client.page.goto("/portal/order");
  await client.page.getByLabel("Herbs & Co Tandoori Lavash 100 g for Hoskote Warehouse").fill("40");
  await client.page.getByRole("button", { name: "Review order" }).click();
  await client.page.getByRole("dialog").getByRole("button", { name: /Place order for/ }).click();
  await client.page.waitForURL(/\/portal\/orders\/[a-z0-9]+$/);
  const id = client.page.url().split("/").pop()!;

  const admin = await as(browser, "admin");
  await admin.page.goto(`/admin/orders/${id}`);
  await admin.page.getByRole("button", { name: "Accept in full" }).click();
  await expectToast(admin.page, "Accepted in full");
  await admin.page.getByRole("button", { name: "Mark delayed" }).click();
  await admin.page.getByRole("dialog").getByLabel("Reason").fill("Oven maintenance.");
  await admin.page.getByRole("dialog").getByRole("button", { name: "Mark delayed" }).click();
  await expectToast(admin.page, "Marked delayed");

  // The client can no longer cancel a confirmed branch order, and sees the delay.
  await client.page.reload();
  await expect(client.page.getByText(/Delayed to/).first()).toBeVisible();
  await expect(client.page.getByText("Oven maintenance.").first()).toBeVisible();
  await expect(client.page.getByRole("button", { name: "Cancel this branch order" })).toHaveCount(0);
  await client.ctx.close();
  await admin.ctx.close();
});

test("one client can't see another client's orders or documents", async ({ browser }) => {
  const { ctx, page } = await as(browser, "chai");
  const res = await page.goto(`/portal/orders/${orderId}`);
  expect(res?.status()).toBe(404);
  const admin = await as(browser, "admin");
  await admin.page.goto(`/admin/orders/${orderId}`);
  const poHref = await admin.page.getByRole("link", { name: "Purchase order" }).getAttribute("href");
  const doc = await page.request.get(poHref!);
  expect(doc.status()).toBe(404);
  const gross = await page.request.get(`/api/docs/gross/${orderId}`);
  expect(gross.status()).toBe(404);
  await ctx.close();
  await admin.ctx.close();
});
