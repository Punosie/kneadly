import { expect, test, type Page } from "@playwright/test";
import { as, expectToast } from "./helpers";

/**
 * The full business flow, driven through the real UI by two people:
 * Chai Point orders for two branches (one in Telangana, so IGST), the bakery confirms one branch
 * with changed quantities, invoices both, payments are reported and confirmed, the dispatch gate
 * holds until every invoice is paid, both branches are delivered and the client confirms receipt.
 *
 * Expected money (bakery rounding, half to even):
 *   Panathur:  samosa 100 x 17.50 + pav 200 x 8.00 -> 1,750 + 87.50 GST + 1,600 = 3,437.50
 *              revised to 80 samosas -> 1,400 + 70.00 GST + 1,600 = 3,070.00
 *   Hyderabad: brownie 10 x 48.05 = 480.50 + IGST 24.02 (24.025 rounds to even) = 504.52
 *   Order total as placed: 3,942.02
 */
test.describe.configure({ mode: "serial" });

let orderId = "";

const PNT = "Panathur Central Kitchen";
const HYD = "Hyderabad Gachibowli";

async function openBranch(page: Page, branch: string) {
  await page.getByRole("tab", { name: new RegExp(branch) }).click();
  await expect(page.getByRole("heading", { level: 2, name: branch })).toBeVisible();
}

test("client places an order for two branches from the order sheet", async ({ browser }) => {
  const { ctx, page } = await as(browser, "chai");
  await page.goto("/portal/order");
  await page.getByLabel(`CP Samosa 100G for ${PNT}`).fill("100");
  await page.getByLabel(`CP Soft Pav 80G for ${PNT}`).fill("200");
  await page.getByLabel(`CP Walnut Brownie 100G for ${HYD}`).fill("10");
  await expect(page.getByText("₹3,942.02").first()).toBeVisible();
  await page.getByRole("button", { name: "Review order" }).click();
  const review = page.getByRole("dialog");
  await expect(review.getByText("IGST ₹24.02")).toBeVisible();
  await review.getByRole("button", { name: "Place order for ₹3,942.02" }).click();
  await page.waitForURL(/\/portal\/orders\/[a-z0-9]+$/);
  orderId = page.url().split("/").pop()!;
  await expectToast(page, /placed\. 2 purchase orders sent/);
  await expect(page.getByText("Waiting for the bakery to confirm.").first()).toBeVisible();
  await ctx.close();
});

test("bakery confirms one branch with changes and the other in full, then invoices both", async ({ browser }) => {
  const { ctx, page } = await as(browser, "admin");
  await page.goto(`/admin/orders/${orderId}`);
  await openBranch(page, PNT);
  await page.getByRole("button", { name: "Change quantities" }).click();
  await page.getByLabel("Confirmed quantity for Samosa 100 g").fill("80");
  await page.getByLabel(/Reason for the change/).fill("Only 80 samosas possible tomorrow; agreed on call.");
  await expect(page.getByText("₹3,070.00").first()).toBeVisible(); // live total while revising
  await page.getByRole("button", { name: "Confirm with these quantities" }).click();
  await expectToast(page, "Confirmed with changes");
  await expect(page.getByText(/-R1/).first()).toBeVisible();

  await openBranch(page, HYD);
  await expect(page.getByText("IGST, inter-state")).toBeVisible();
  await page.getByRole("button", { name: "Accept in full" }).click();
  await expectToast(page, "Accepted in full");
  await page.getByRole("button", { name: "Mark prepared and issue invoice" }).click();
  await expectToast(page, /Invoice S\/\d{2}-\d{2}\/\d+ issued/);

  await openBranch(page, PNT);
  await page.getByRole("button", { name: "Mark prepared and issue invoice" }).click();
  await expectToast(page, /Invoice S\/\d{2}-\d{2}\/\d+ issued/);
  await ctx.close();
});

test("documents are generated with the right figures", async ({ browser }) => {
  const { ctx, page } = await as(browser, "admin");
  await page.goto(`/admin/orders/${orderId}`);
  await openBranch(page, PNT);
  const poHref = await page.getByRole("link", { name: /PO R1/ }).getAttribute("href");
  const invHref = await page.getByRole("link", { name: "Invoice", exact: true }).getAttribute("href");
  const pdf = await page.request.get(poHref!);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).length).toBeGreaterThan(10_000);
  const poHtml = await (await page.request.get(`${poHref}?format=html`)).text();
  expect(poHtml).toContain("APPROVED (REVISION R1)");
  expect(poHtml).toContain("3,070.00");
  const original = await (await page.request.get(`${poHref}?version=original&format=html`)).text();
  expect(original).toContain("3,437.50");
  const invHtml = await (await page.request.get(`${invHref}?format=html`)).text();
  expect(invHtml).toContain("TAX INVOICE");
  expect(invHtml).toContain("3,070.00");
  expect(invHtml).toContain("Rs. Three Thousand Seventy Only.");

  await openBranch(page, HYD);
  const hydInv = await page.getByRole("link", { name: "Invoice", exact: true }).getAttribute("href");
  const hydHtml = await (await page.request.get(`${hydInv}?format=html`)).text();
  expect(hydHtml).toContain("504.52");
  expect(hydHtml).toContain("24.02");
  const gross = await page.request.get(`/api/docs/gross/${orderId}`);
  expect(gross.headers()["content-type"]).toContain("application/pdf");
  await ctx.close();
});

test("payment, the dispatch gate, delivery and receipt", async ({ browser }) => {
  // Client reports paying the Panathur invoice.
  const client = await as(browser, "chai");
  await client.page.goto(`/portal/orders/${orderId}`);
  await openBranch(client.page, PNT);
  await client.page.getByRole("button", { name: "I've paid this invoice" }).click();
  await client.page.getByLabel("UTR or payment reference").fill("UTR998877665544");
  await client.page.getByRole("button", { name: "Report payment" }).click();
  await expectToast(client.page, "Payment reported");

  // Bakery confirms it: Panathur is paid but can't leave until Hyderabad is paid too.
  const admin = await as(browser, "admin");
  await admin.page.goto(`/admin/orders/${orderId}`);
  await openBranch(admin.page, PNT);
  await expect(admin.page.getByText("UTR998877665544").first()).toBeVisible();
  await admin.page.getByRole("button", { name: "Confirm payment received" }).click();
  await expectToast(admin.page, "Payment confirmed");
  await expect(admin.page.getByText(/1 still unpaid/)).toBeVisible();
  await expect(admin.page.getByRole("button", { name: "Dispatch", exact: true })).toBeDisabled();

  // Hyderabad paid directly by the bakery: the gate opens.
  await openBranch(admin.page, HYD);
  await admin.page.getByRole("button", { name: "Mark paid" }).click();
  await expectToast(admin.page, "Payment confirmed");
  for (const branch of [HYD, PNT]) {
    await openBranch(admin.page, branch);
    await admin.page.getByRole("button", { name: "Dispatch", exact: true }).click();
    const dialog = admin.page.getByRole("dialog");
    await expect(dialog.getByLabel("Vehicle number")).not.toHaveValue("");
    await dialog.getByLabel("E-way bill number").fill("331012345678");
    await dialog.getByRole("button", { name: "Dispatch", exact: true }).click();
    await expectToast(admin.page, "Dispatched");
    await admin.page.getByRole("button", { name: "Mark delivered" }).click();
    await expectToast(admin.page, "Marked delivered");
    // The previous branch's toast can still be on screen, so also wait for this branch to change.
    await expect(admin.page.getByRole("button", { name: "Mark delivered" })).toHaveCount(0);
  }

  // Client confirms both deliveries; the order completes.
  await client.page.reload();
  for (const branch of [PNT, HYD]) {
    await openBranch(client.page, branch);
    await client.page.getByRole("button", { name: "Confirm we received it" }).click();
    await expectToast(client.page, "complete");
  }
  await client.page.reload();
  await expect(client.page.getByText("Completed").first()).toBeVisible();

  // Dispatch details now print on the invoice.
  await openBranch(admin.page, HYD);
  await admin.page.reload();
  await openBranch(admin.page, HYD);
  const inv = await admin.page.getByRole("link", { name: "Invoice", exact: true }).getAttribute("href");
  const html = await (await admin.page.request.get(`${inv}?format=html`)).text();
  expect(html).toContain("331012345678");
  await client.ctx.close();
  await admin.ctx.close();
});
