import assert from "node:assert/strict";
import test from "node:test";
import { indiaDay, balance } from "../src/commerce/budget";
import { db, profile, secret } from "../src/commerce/core";
import { runTool, groupAction, updateProfile } from "../src/commerce/service";

test("daily budget expires at midnight IST, ignoring the old default", async () => {
  assert.equal(indiaDay(Date.parse("2026-09-09T18:29:59Z")), "2026-09-09");
  assert.equal(indiaDay(Date.parse("2026-09-09T18:30:00Z")), "2026-09-10");
  const expired = profile.parse({
    city: "Pune",
    diet: "veg",
    budget: 500,
    daily: { day: "2000-01-01", amount: 250 },
  });
  assert.equal((await balance(db, "web", expired)).remaining, null);
});

test("changing today's budget preserves the cart, checks consent and credits cancellations", async () => {
  const base = (process.env.BASE_URL || "http://127.0.0.1:3000") + "/api/";
  const account = await fetch(base + "auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: crypto.randomUUID() + "@example.com",
      password: crypto.randomUUID(),
      city: "Pune",
      diet: "veg",
    }),
  });
  const cookie = account.headers.get("set-cookie")!.split(";")[0];
  const call = async (path: string, data?: object, ok = true) => {
    const res = await fetch(base + path, {
      method: data ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = await res.json();
    assert.equal(res.ok, ok, path + " " + result.message);
    return result;
  };
  assert.equal((await call("cart")).cart.budget, null);
  await call("budget/today", { amount: 0 }, false);
  await call("cart/items", { dish_id: "D1003" });
  const old = await call("orders/preview", {});
  const changed = await call("budget/today", { amount: 200 });
  assert.equal(changed.cart.total, 228);
  assert.equal(changed.cart.over_budget, true);
  await call("orders", { confirmation_id: old.confirmation_id }, false);
  assert((await call("orders/preview", {})).requires_budget_approval);
  await call("budget/today", { amount: 400 });
  const prev = await call("orders/preview", {});
  const { order } = await call("orders", {
    confirmation_id: prev.confirmation_id,
  });
  assert.equal((await call("cart")).cart.budget, 172);
  await call("orders/" + order.order_id + "/cancel", {});
  assert.equal((await call("cart")).cart.budget, 400);
  assert.equal(
    (await call("budget/today", { amount: null })).cart.budget,
    null,
  );
});

test("compatible group profile edits survive with a shared cart, incompatible edits roll back", async () => {
  async function member() {
    const id = "eval_" + secret();
    await db.user.create({
      data: {
        id,
        profile: JSON.stringify(
          profile.parse({ city: "Pune", diet: "veg", budget: 500 }),
        ),
      },
    });
    return id;
  }
  const h = await member(),
    g = await member();
  const { invite } = await groupAction(h, "create");
  await groupAction(g, "join", invite);
  await runTool(h, "add_to_cart", { dish_id: "D1003", shared: true });
  const prev = await runTool(h, "preview_order");
  await updateProfile(g, { address: "New address" });
  await assert.rejects(runTool(h, "place_order", prev), /expired/);
  await assert.rejects(
    updateProfile(g, { allergens: ["dairy"] }),
    /Remove that item/,
  );
  await assert.rejects(
    updateProfile(g, { city: "Delhi" }),
    /same delivery city/,
  );
  const cart = (await runTool(g, "view_cart")).cart;
  assert.equal(cart.member_count, 2);
  assert.equal(cart.items.length, 1);
});
