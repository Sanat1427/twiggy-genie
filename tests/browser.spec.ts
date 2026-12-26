import { test, expect } from "@playwright/test";
for (const width of [1400, 390])
  test("guest checkout " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
    const prompt = page.getByText("Something spicy under ₹300");
    await expect(prompt).toBeEnabled({ timeout: 15000 });
    await page.screenshot({ path: "test-results/screen" + width + ".png" });
    await prompt.click();
    await expect(page.locator("article").first()).toBeVisible();
    await page.locator("article").first().getByText("Add").click();
    await expect(page.getByText("Yes, place order")).toBeVisible();
    await page.getByText("Yes, place order").click();
    await expect(page.getByText(/Order placed!/)).toBeVisible();
    await expect(page.locator(".eta-head time")).toBeVisible();
    await expect(page.getByText(/Order placed!/)).toContainText(
      "Estimated delivery by",
    );
    await expect(page.locator(".journey li")).toHaveCount(5);
    await page.screenshot({ path: "test-results/order" + width + ".png" });
    await page.getByText("Cancel order", { exact: true }).click();
    await expect(page.locator(".delivery h2")).toHaveText("Order cancelled");
    await expect(page.locator(".eta-head time")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    ).toBeTruthy();
  });

test("denied microphone gives recovery instructions and preserves the draft", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          throw new DOMException("Denied", "NotAllowedError");
        },
      },
    });
  });
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
  const input = page.getByPlaceholder("Ask Genie", { exact: false });
  await input.fill("Dinner");
  await page.getByLabel("Voice input", { exact: true }).click();
  await expect(page.getByText(/Microphone access is blocked/)).toBeVisible();
  await expect(page.getByText("Audio file")).toBeVisible();
  await expect(input).toHaveValue("Dinner");
});
import { resolve } from "node:path";
import { existsSync } from "node:fs";

const recording = resolve("test-results-voice.wav");

test.use({
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--use-file-for-fake-audio-capture=" + recording,
    ],
  },
});
test("transcribes a prerecorded microphone request and leaves it unsent", async ({
  page,
}) => {
  test.skip(
    !existsSync(recording),
    "Supply a WAV file saying pizza to run this integration test.",
  );
  test.setTimeout(140000);
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
  await page.getByLabel("Voice input", { exact: true }).click();
  await expect(page.getByText("Done", { exact: true })).toBeVisible();
  await page.waitForTimeout(3700);
  await page.getByText("Done", { exact: true }).click();
  await page.waitForFunction(
    () =>
      !!document.querySelector<HTMLInputElement>(
        ".compose input:not([type=file])",
      )?.value || document.querySelector(".voice-panel.error"),
    null,
    { timeout: 125000 },
  );

  await expect(
    page.getByPlaceholder("Ask Genie", { exact: false }),
  ).toHaveValue(/pizza/i);
  await expect(page.locator(".user")).toHaveCount(0);
});
