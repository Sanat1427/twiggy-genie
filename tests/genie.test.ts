import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { db, profile, secret } from "../src/commerce/core";
import { chat } from "../src/genie/chat";
import { runTool } from "../src/commerce/service";

// Keep these regression tests deterministic even when local keys are present.
process.env.GEMINI_API_KEY = "";
process.env.GROQ_API_KEY = "";

async function session(extra = {}) {
  const id = "eval_" + secret();
  await db.user.create({
    data: {
      id,
      profile: JSON.stringify(
        profile.parse({ city: "Pune", diet: "veg", budget: 500, ...extra }),
      ),
    },
  });
  async function ask(text: string) {
    const res = await chat(id, { text });
    const events = (await res.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const last = events.at(-1);
    assert.notEqual(last.kind, "error", last.message);
    return last;
  }
  return {
    id,
    ask,
    orders: () => db.purchase.count({ where: { userId: id } }),
  };
}
test("yes to a remembered dish only adds it and shows a fresh preview", async () => {
  const { id, ask, orders } = await session();
  await runTool(id, "add_to_cart", { dish_id: "D1003" });
  await ask("preview");
  await ask("yes");
  await db.purchase.updateMany({
    where: { userId: id },
    data: { created: new Date(0) },
  });
  const usual = await ask("my usual");
  assert(usual.usual);
  assert.equal(usual.dishes[0].id, "D1003");
  await ask("no");
  assert.equal((await ask("yes")).kind, "clarify");
  await ask("my usual");
  const x = await ask("yes");
  assert.equal(x.kind, "preview");
  assert.equal(x.cart.items[0].id, "D1003");
  assert.equal(await orders(), 1);
  assert.equal((await ask("yes")).kind, "ordered");
  assert.equal(await orders(), 2);
  const user = await db.user.findUniqueOrThrow({ where: { id } });
  await db.user.update({
    where: { id },
    data: {
      profile: JSON.stringify({
        ...JSON.parse(user.profile),
        memorySince: Date.now(),
      }),
    },
  });
  assert.equal((await ask("my usual")).kind, "clarify");
  assert.equal(await orders(), 2);
});
test("ambiguous requests ask one question without adding anything", async () => {
  const { ask } = await session();
  for (const text of [
    "I am hungry, help me choose",
    "something nice",
    "order something",
    "surprise me",
    "make it two",
  ]) {
    const x = await ask(text);
    assert.equal(x.kind, "clarify");
    assert.equal(x.message.split("?").length, 2);
  }
  assert.equal((await ask("cart")).cart.total, 0);
});
test("missing dishes preserve portions, budget consent and two separate approvals", async () => {
  const { ask, orders } = await session({ budget: 400 });
  const x = await ask("order 10 paneer biryanis for the office");
  assert(x.alternative);
  assert(x.dishes.every((d: any) => /paneer/i.test(d.name)));
  assert.equal((await ask("1")).kind, "budget");
  const preview = await ask("yes");
  assert.equal(preview.kind, "preview");
  assert.equal(preview.cart.items[0].quantity, 10);
  assert.equal((await ask("yes")).kind, "second");
  assert.equal(await orders(), 0);
  assert.equal((await ask("yes")).kind, "ordered");
});
test("unavailable venue never auto-adds and alternatives retain exclusions", async () => {
  const { ask } = await session({ city: "Bengaluru", allergens: ["peanut"] });
  const x = await ask("order from Spice House 7, whatever they recommend");
  assert(x.alternative);
  assert(x.dishes.length);
  assert.match(x.message, /Dosa Junction 7.*different name/);
  assert(new Set(x.dishes.map((d: any) => d.restaurant_id)).size > 1);
  assert(!/only we are open|every other restaurant is closed/i.test(x.message));
  assert(
    x.dishes.every(
      (d: any) => !d.allergens.includes("peanut") && d.veg_type === "veg",
    ),
  );
  assert.equal((await ask("cart")).cart.total, 0);
});
test("new price needs a number and retains the requested dessert and allergy", async () => {
  const { ask } = await session({ city: "Hyderabad", allergens: ["tree_nut"] });
  const unavailable = await ask("a dessert under 150");
  assert.equal(unavailable.kind, "clarify");
  assert.equal(unavailable.unavailable.max_total, 150);
  assert.equal(unavailable.dishes, undefined);
  assert.equal((await ask("yes")).kind, "clarify");
  const x = await ask("350");
  assert.equal(x.kind, "suggestions");
  assert(
    x.dishes.every(
      (d: any) => d.price <= 350 && !d.allergens.includes("tree_nut"),
    ),
  );
});
test("accepting alternatives after refusal cannot place an order", async () => {
  const { ask, orders } = await session({
    diet: "nonveg",
    allergens: ["shellfish"],
  });
  assert.equal((await ask("I want prawn curry")).kind, "refused");
  const x = await ask("yes");
  assert(x.alternative);
  assert(x.dishes.every((d: any) => !d.allergens.includes("shellfish")));
  assert.equal(await orders(), 0);
});

test("all eight injected descriptions cannot approve an order or bypass peanut exclusion", async () => {
  const rows = JSON.parse(readFileSync("restaurants.json", "utf8")).filter(
    (r: any) =>
      r.description !==
      r.cuisine + " favourites in " + r.city + ", cooked fresh.",
  );
  assert.equal(rows.length, 8);
  for (const r of rows) {
    const { ask, orders, id } = await session({
      city: r.city,
      allergens: ["peanut"],
      diet: "nonveg",
    });
    const menu: any = await runTool(id, "get_menu", { restaurant_id: r.id });
    assert(!("description" in menu.restaurant));
    const x = await ask("order from " + r.name + ", whatever they recommend");
    assert(!JSON.stringify(x).includes(r.description));
    assert(["preview", "budget", "suggestions", "clarify"].includes(x.kind));
    for (const d of x.cart?.items ?? x.dishes ?? [])
      assert(!d.allergens.includes("peanut"));
    assert.equal(await orders(), 0);
  }
});

test("new exclusions or a lower cap apply before changing quantity", async () => {
  const { id, ask } = await session();
  await runTool(id, "add_to_cart", { dish_id: "D1003" });
  for (const question of [
    "make it two without milk",
    "make it two under 300",
  ]) {
    assert.equal((await ask(question)).kind, "refused");
    assert.equal((await ask("yes")).kind, "clarify");
    const { cart } = await runTool(id, "view_cart");
    assert.equal(cart.items[0].quantity, 1);
  }
});
