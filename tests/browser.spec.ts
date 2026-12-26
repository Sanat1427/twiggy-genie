import { test, expect } from "@playwright/test";
for (const width of [1400, 390])
  test("guest checkout " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("http://127.0.0.1:3000");
    const prompt = page.getByText("Something spicy under ₹300");
    await expect(prompt).toBeEnabled({ timeout: 15000 });
    await page.screenshot({ path: "test-results/screen" + width + ".png" });
    await prompt.click();
    await expect(page.locator("article").first()).toBeVisible();
    await page.locator("article").first().getByText("Add").click();
    await expect(page.getByText("Yes, place order")).toBeVisible();
    await page.getByText("Yes, place order").click();
    await expect(page.getByText(/Order placed!/)).toBeVisible();
    await page.screenshot({ path: "test-results/order" + width + ".png" });
    expect(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    ).toBeTruthy();
  });
