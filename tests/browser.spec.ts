import { test, expect } from "@playwright/test";
for (const width of [1400, 390])
  test("guest checkout " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
    const prompt = page.getByText("Something spicy under ₹300");
    await expect(prompt).toBeEnabled({ timeout: 15000 });
    await page.screenshot({ path: "test-results/screen" + width + ".png" });
    await prompt.click();
    await page.getByRole("button", { name: "Bengaluru", exact: true }).click();
    await expect(page.locator("article").first()).toBeVisible();
    await expect(page.locator("article img").first()).toHaveJSProperty(
      "naturalWidth",
      300,
    );
    await page.screenshot({ path: "test-results/menu" + width + ".png" });
    await page.locator("article").first().getByText("Add").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByText("Yes, place order")).toHaveCount(0);
    await page.screenshot({ path: "test-results/login" + width + ".png" });
    await dialog.getByRole("button", { name: "Sign up", exact: true }).click();
    await page.screenshot({ path: "test-results/signup" + width + ".png" });
    await dialog
      .getByPlaceholder("you@example.com")
      .fill(crypto.randomUUID() + "@example.com");
    await dialog
      .getByPlaceholder("At least 8 characters")
      .fill(crypto.randomUUID());
    await dialog
      .getByRole("button", { name: "Create account & review cart" })
      .click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByText(/Order placed!/)).toHaveCount(0);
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
test("before city selection the microphone routes to Groq and never auto-sends", async ({
  page,
}) => {
  test.skip(
    !existsSync(recording),
    "Supply a WAV file saying pizza to run this integration test.",
  );
  let uploads = 0;
  await page.route("**/api/voice/transcribe**", (route) => {
    uploads++;
    expect(route.request().headers()["x-voice-pass"]).toBeTruthy();
    expect(route.request().url()).toContain("language=en");
    return route.fulfill({ json: { text: "Order a pizza" } });
  });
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
  expect(uploads).toBe(1);
});
test("returning user signs in from the cart and must review it", async ({
  page,
  request,
}) => {
  const base = process.env.BASE_URL || "http://127.0.0.1:3000";
  const email = crypto.randomUUID() + "@example.com",
    password = crypto.randomUUID();
  const account = await request.post(base + "/api/auth/signup", {
    data: { email, password, city: "Bengaluru", diet: "veg" },
  });
  expect(account.ok()).toBeTruthy();
  await page.goto(base);
  await page.getByText("Browse menus").click();
  await page.getByRole("button", { name: "Bengaluru", exact: true }).click();
  const menu = page.getByRole("dialog");
  await menu.locator("article").first().getByText("Add").click();
  await page.getByText("Log in to check out", { exact: true }).click();
  const login = page.getByRole("dialog");
  await login.getByPlaceholder("you@example.com").fill(email);
  await login.getByPlaceholder("Enter your password").fill(password);
  await login.getByRole("button", { name: "Log in & review cart" }).click();
  await expect(login).not.toBeVisible();
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await expect(page.locator(".delivery")).toHaveCount(0);
});

test("restaurant directory requires a location and searches only the selected menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (_: unknown, fail: () => void) => fail() },
    }),
  );
  const base = process.env.BASE_URL || "http://127.0.0.1:3000";
  await page.goto(base);
  await page.getByRole("button", { name: "Restaurants", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Where should we deliver?")).toBeVisible();
  expect(
    (await page.request.get(base + "/api/restaurants/directory")).status(),
  ).toBe(401);
  await dialog.getByText("Use my location").click();
  await expect(dialog.getByText(/Location unavailable/)).toBeVisible();
  await dialog.getByText("Mumbai", { exact: true }).click();
  const query = dialog.getByPlaceholder("Search restaurants or cuisines");
  await expect(dialog.locator(".venue-grid .venue-open")).toHaveCount(20);
  await expect(dialog.getByText(/from city centre/)).toBeVisible();
  await expect(dialog.locator(".venue-grid img")).toHaveCount(20);
  await expect(dialog.locator(".venue-grid img").first()).toHaveJSProperty(
    "complete",
    true,
  );
  expect(
    await dialog
      .locator(".venue-grid img")
      .first()
      .evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  await query.fill("dosa express 2");
  await expect(dialog.locator(".venue-stats").first()).toContainText(/km.*min/);
  await dialog.getByText("Dosa Express 2", { exact: true }).click();
  await expect(dialog.locator("article").first()).toBeVisible();
  await expect(dialog.locator("article .link").first()).toContainText(
    "Dosa Express 2",
  );
  await dialog.getByPlaceholder("Search this menu").fill("zzzzzzz");
  await dialog.getByLabel("Search menu").click();
  await expect(dialog.getByText(/No dishes match/)).toBeVisible();
  await dialog.getByText("Mumbai", { exact: true }).click();
  await dialog.getByText("Bengaluru", { exact: true }).click();
  await expect(dialog.locator(".venue-grid .venue-open")).toHaveCount(20);
  await expect(dialog.getByText("Dosa Express 2", { exact: true })).toHaveCount(
    0,
  );
  await expect(dialog.getByText("Chaat Hub 1", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator(".location")).toHaveText("Bengaluru");
});

test("device location requires confirmation before opening nearby menus", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (ok: Function) =>
          ok({ coords: { latitude: 18.52, longitude: 73.85 } }),
      },
    }),
  );
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
  await page.getByRole("button", { name: "Restaurants", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Use my location").click();
  await expect(dialog.locator(".venue-grid")).toHaveCount(0);
  await dialog.getByText("Confirm Pune").click();
  await expect(dialog.getByText(/from your location/)).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "Restaurants in Pune" }),
  ).toBeVisible();
  await expect(dialog.locator(".venue-grid .venue-open")).toHaveCount(20);
  expect(
    (
      await (
        await page.request.get(
          (process.env.BASE_URL || "http://127.0.0.1:3000") + "/api/profile",
        )
      ).json()
    ).lat,
  ).toBe(18.52);
});

test("minimize Genie, filter the directory, open a menu and restore the draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
  const input = page.getByPlaceholder(/Ask Genie/);
  await input.fill("Dinner for two");
  await page.getByLabel("Minimize Genie").click();
  const panel = page.locator(".explore-page");
  await panel.getByRole("button", { name: "Mumbai", exact: true }).click();
  const cards = panel.locator(".venue-grid .venue-open");
  await expect(cards).toHaveCount(20);
  const distances = await cards
    .locator(".venue-stats span:first-child")
    .allTextContents();
  const values = distances.map(
    (t) => parseFloat(t) * (t.includes("km") ? 1000 : 1),
  );
  expect(values).toEqual([...values].sort((a, b) => a - b));
  await panel.getByLabel("Sort restaurants").selectOption("cuisine");
  const cuisines = await cards
    .locator("small")
    .evaluateAll((nodes) => nodes.map((n) => n.lastChild?.textContent));
  expect(cuisines).toEqual([...cuisines].sort());
  await panel.getByLabel("Sort restaurants").selectOption("rating");
  const ratings = await cards.locator(".venue-rating").allTextContents();
  expect(ratings).toEqual([...ratings].sort().reverse());
  await panel.getByLabel("Sort restaurants").selectOption("fastest");
  const times = (
    await cards.locator(".venue-stats span:last-child").allTextContents()
  ).map((t) => parseInt(t) || Infinity);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  await panel
    .getByLabel("Cuisine", { exact: true })
    .selectOption("South Indian");
  await panel.getByText("Filters", { exact: true }).click();
  await panel.getByLabel("Maximum distance").selectOption("15");
  await panel.getByLabel("Earliest delivery").selectOption("60");
  await panel.getByLabel("Minimum rating").selectOption("3.5");
  await panel.getByLabel("Open now").check();
  await expect(cards.first()).toContainText("South Indian");
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await cards.first().click();
  await page
    .getByRole("dialog")
    .locator("article")
    .first()
    .getByText("Add")
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(panel.getByLabel("Cuisine", { exact: true })).toHaveValue(
    "South Indian",
  );
  await panel.getByText("Reset all").click();
  await expect(cards).toHaveCount(20);
  await panel.getByLabel("Restore Genie").click();
  await expect(input).toHaveValue("Dinner for two");
  await expect(page.locator(".cartbar")).toContainText("(1)");
});

test("local picks wait for a city, scroll on mobile and add to the live cart", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const base = process.env.BASE_URL || "http://127.0.0.1:3000";
  await page.goto(base);
  const picks = page.getByRole("region", { name: "Local dish picks" });
  await expect(picks).toHaveCount(0);
  await page.locator(".location").click();
  await page.getByRole("button", { name: "Pune", exact: true }).click();
  await expect(picks.getByRole("heading", { name: /in Pune/ })).toBeVisible({
    timeout: 15000,
  });
  const tile = picks.locator(".local-dish").first();
  await expect(tile).toContainText(/Veg.*km.*min/);
  await page.screenshot({ path: "test-results/local-picks.png" });
  await picks.getByLabel("Next dishes").click();
  await expect
    .poll(() => picks.locator(".local-rail").evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await picks.getByLabel("Previous dishes").click();
  await tile.locator(".add").click();
  await expect(page.locator(".cartbar")).toContainText("(1)");
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await page.getByLabel("Minimize Genie").click();
  await expect(page.locator(".explore-content .local-picks")).toBeVisible();
});

test("save dishes and restaurants, reload, open favourites and remove", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const base = process.env.BASE_URL || "http://127.0.0.1:3000";
  await page.goto(base);
  await page.locator(".location").click();
  await page.getByRole("button", { name: "Pune", exact: true }).click();
  const pick = page.locator(".local-dish").first();
  const name = await pick.locator("h3").innerText();
  await pick.locator(".heart-toggle").click();
  await expect(
    page.locator(".local-dish .heart-toggle[aria-pressed=true]"),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Restaurants", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const first = dialog.locator(".venue-card").first();
  const restaurant = await first.locator("strong").innerText();
  await first.locator(".heart-toggle").click();
  await expect(first.locator(".heart-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();
  await page.getByLabel("Favourites", { exact: true }).click();
  await expect(dialog.locator("article h3")).toHaveText(name);
  await page.screenshot({ path: "test-results/favourites.png" });
  await dialog.locator("article .heart-toggle").click();
  await expect(dialog.getByText("No saved dishes here yet")).toBeVisible();
  await dialog.getByRole("button", { name: /Restaurants · 1/ }).click();
  await expect(dialog.locator(".venue-card strong")).toHaveText(restaurant);
  await dialog.locator(".venue-card .heart-toggle").click();
  await expect(dialog.getByText("No saved restaurants here yet")).toBeVisible();
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBeTruthy();
});
test("a delivered order stays in history and leaves subsequent chats", async ({
  page,
}) => {
  test.setTimeout(45000);
  test.skip(
    process.env.ORDER_STEP_SECONDS !== "4",
    "Requires local accelerated delivery simulator",
  );
  const base = process.env.BASE_URL || "http://127.0.0.1:3000";
  const res = await page.request.post(base + "/api/auth/signup", {
    data: {
      email: crypto.randomUUID() + "@example.com",
      password: crypto.randomUUID(),
      city: "Pune",
      diet: "veg",
      budget: 2000,
    },
  });
  expect(res.ok()).toBeTruthy();
  await page.goto(base);
  const ask = async (text: string) => {
    await page.getByPlaceholder("Ask Genie", { exact: false }).fill(text);
    await page.getByLabel("Send", { exact: true }).click();
  };
  await ask("order paneer");
  await page.getByText("Yes, place order").click();
  await expect(page.locator(".delivery h2")).toHaveText("Delivered!", {
    timeout: 30000,
  });
  await ask("show cart");
  await expect(page.locator(".delivery")).toHaveCount(0);
  await page.getByText("New chat", { exact: true }).click();
  await expect(page.locator(".delivery")).toHaveCount(0);
  await page.reload();
  await page.getByLabel("Orders", { exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("delivered");
  await expect(page.locator(".delivery")).toHaveCount(0);
});

test("Groq is the only voice path and keeps the draft on quota errors", async ({
  page,
}) => {
  test.skip(!existsSync(recording), "Requires the pizza test recording");
  test.setTimeout(95000);
  const base = process.env.BASE_URL || "http://127.0.0.1:3000";
  const guest = await page.request.post(base + "/api/auth/guest", {
    data: { city: "Delhi", diet: "veg" },
  });
  expect(guest.ok()).toBeTruthy();
  let uploads = 0;
  await page.route("**/api/voice/transcribe**", async (route) => {
    uploads++;
    expect(route.request().headers()["x-voice-pass"]).toBeTruthy();
    expect(route.request().headers()["content-type"]).toBe(
      "application/x-ima-adpcm",
    );
    expect(route.request().postDataBuffer()!.length).toBeGreaterThan(3200);
    if (uploads === 1) {
      expect(route.request().url()).toContain("language=hi");
      return route.fulfill({ json: { text: "दो डोसा" } });
    }
    return route.fulfill({ status: 429 });
  });
  await page.goto(base);
  await expect(page.getByLabel(/Fast voice/)).toHaveCount(0);
  await expect(
    page.getByText("Audio goes to Groq for transcription"),
  ).toBeVisible();
  const language = page.getByLabel("Voice language");
  await language.selectOption("hindi");
  const input = page.getByPlaceholder("Ask Genie", { exact: false });
  await input.fill("Dinner");
  const record = async () => {
    const ready = page.waitForResponse((r) =>
      r.url().endsWith("/api/voice/session"),
    );
    await page.getByLabel("Voice input", { exact: true }).click();
    const stop = page.getByText("Done", { exact: true });
    await expect(stop).toBeVisible();
    await expect(language).toBeDisabled();
    expect((await ready).ok()).toBeTruthy();
    await page.waitForTimeout(3700);
    await stop.click();
  };
  await record();
  await expect(input).toHaveValue("Dinner दो डोसा");
  await language.selectOption("english");
  await record();
  await expect(page.getByText(/Groq voice is busy/)).toBeVisible();
  await expect(input).toHaveValue("Dinner दो डोसा");
  expect(uploads).toBe(2);
  await expect(page.locator(".user")).toHaveCount(0);
});

test("today's food budget filters the feed and menu and can be cleared", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
  const panel = page.locator(".intro .today-food");
  await expect(panel).toContainText("No limit set");
  await panel.getByText("₹300", { exact: true }).click();
  await page.getByRole("button", { name: "Pune", exact: true }).click();
  await expect(page.locator(".local-picks")).toContainText("Up to ₹300");
  await panel.getByLabel("Custom food budget").fill("210");
  await panel.getByLabel("Apply custom budget").click();
  await expect(page.locator(".local-picks")).toContainText("Up to ₹210");
  const check = async (sel: string) => {
    const prices = await page.locator(sel).allTextContents();
    expect(prices.length).toBeGreaterThan(0);
    expect(prices.every((p) => Number(p.replace("₹", "")) <= 210)).toBeTruthy();
  };
  await check(".local-dish b");
  await page.screenshot({ path: "test-results/today-budget.png" });
  await panel.getByText("View dishes").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("article").first()).toBeVisible();
  await check("article b");
  await dialog.locator("article .add").first().click();
  await panel.getByText("Clear").click();
  await expect(panel).toContainText("No limit set");
  await page
    .getByRole("button", { name: "Preferences", exact: true })
    .first()
    .click();
  await expect(
    dialog.getByText("Default budget", { exact: false }),
  ).toHaveCount(0);
  await dialog.getByPlaceholder("Delivery address").fill("12 Test Road");
  await dialog.getByText("Save preferences").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".cartbar")).toContainText("(1)");
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBeTruthy();
});
