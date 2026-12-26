import test from "node:test";
import assert from "node:assert/strict";
import { signals, trending } from "../src/commerce/trending";
import { db, profile, secret } from "../src/commerce/core";
import { runTool } from "../src/commerce/service";

test("trends require three distinct local buyers and favourites exclude other group members", () => {
  const sample = (userId: string, city = "Pune", mine = true) => ({
    userId,
    receipt: JSON.stringify({ city, items: [{ id: "D1003", mine }] }),
  });
  const rows = [sample("a"), sample("a"), sample("b"), sample("c", "Delhi")];
  assert.equal(signals("Pune", rows, [])("D1003").popularity, 0);
  assert.deepEqual(
    signals(
      "Pune",
      [...rows, sample("c")],
      [sample("me", "Pune", false), sample("me")],
    )("D1003"),
    { popularity: 3, repeats: 1 },
  );
});
test("personal picks respect diet, allergens, active restaurant and remaining spend", async () => {
  const id = "eval_" + secret();
  await db.user.create({
    data: {
      id,
      profile: JSON.stringify(
        profile.parse({
          city: "Pune",
          diet: "veg",
          allergens: ["dairy"],
          budget: 500,
        }),
      ),
    },
  });
  const feed = await trending(id);
  assert(feed.items.length > 0);
  for (const d of feed.items) {
    assert.equal(d.veg_type, "veg");
    assert(!d.allergens.includes("dairy"));
    assert(d.price <= 500);
    assert.equal(typeof d.trending, "boolean");
  }
  const first = feed.items[0];
  await runTool(id, "add_to_cart", {
    dish_id: first.id,
    max_total: first.price + 1,
  });
  const after = await trending(id);
  assert.equal(after.remaining, 1);
  assert.deepEqual(after.items, []);
});
