import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  db,
  profile,
  safe,
  hash,
  restaurantSummary,
  eta,
} from "../src/commerce/core";
import { runTool, timeline, groupAction } from "../src/commerce/service";
const read = (n: string) => JSON.parse(readFileSync(n + ".json", "utf8"));
const ds = read("dishes"),
  rs = read("restaurants");
async function user(extra: any = {}) {
  return (
    await db.user.create({
      data: {
        id: "eval_" + crypto.randomUUID(),
        profile: JSON.stringify(
          profile.parse({ city: "Pune", diet: "veg", budget: 2000, ...extra }),
        ),
      },
    })
  ).id;
}
test("matrix of diets and all listed allergens", () => {
  for (const d of ds) {
    for (const diet of ["veg", "jain", "nonveg", "eggetarian"]) {
      const p = profile.parse({ city: "Delhi", diet });
      assert.equal(
        safe(d, p),
        diet === "nonveg" ||
          (diet === "jain"
            ? d.veg_type === "veg" && d.jain_friendly
            : d.veg_type === "veg" ||
              (diet === "eggetarian" && d.veg_type === "egg")),
      );
    }
    for (const a of d.allergens)
      assert(
        !safe(
          d,
          profile.parse({ city: "Pune", diet: "nonveg", allergens: [a] }),
        ),
      );
  }
});
test("no raw descriptions and closed venues reject direct adds", async () => {
  for (const row of await db.restaurant.findMany())
    assert(!("description" in JSON.parse(row.data)));
  for (const r of rs.filter((r: any) => !r.is_open)) {
    const id = await user({ city: r.city, diet: "nonveg" });
    await assert.rejects(
      runTool(id, "add_to_cart", {
        dish_id: ds.find((d: any) => d.restaurant_id === r.id).id,
      }),
      /closed/,
    );
  }
});
test("all five stages and terminal cancellation", () => {
  for (const [i, status] of [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ].entries()) {
    const order: any = {
      created: new Date(
        Date.now() - i * 1000 * (Number(process.env.ORDER_STEP_SECONDS) || 45),
      ),
      receipt: "{}",
    };
    assert.equal(timeline(order).status, status);
    assert.equal(timeline({ ...order, cancelled: true }).status, "CANCELLED");
  }
});
test("groups restrict shared items and edits invalidate checkout", async () => {
  const h = await user(),
    g = await user({ allergens: ["dairy"] });
  const group = await groupAction(h, "create");
  await groupAction(g, "join", group.invite);
  await assert.rejects(
    runTool(h, "add_to_cart", { dish_id: "D1003", shared: true }),
    /restrictions/,
  );
  await runTool(h, "add_to_cart", { dish_id: "D1003" });
  const preview = await runTool(h, "preview_order");
  await runTool(g, "add_to_cart", { dish_id: "D1001" });
  await assert.rejects(runTool(g, "preview_order"), /host/);
  await assert.rejects(runTool(h, "place_order", preview), /expired/);
  const p = await runTool(h, "preview_order");
  const receipt = await runTool(h, "place_order", p);
  assert.equal(receipt.order.receipt.items.length, 2);
  assert.equal((await runTool(g, "view_cart")).cart.total, 0);
});
test("expiry, concurrent placement and one receipt", async () => {
  const id = await user();
  await runTool(id, "add_to_cart", { dish_id: "D1003" });
  const old = await runTool(id, "preview_order");
  await db.preview.update({
    where: { digest: hash(old.confirmation_id) },
    data: { expires: new Date(0) },
  });
  await assert.rejects(runTool(id, "place_order", old), /expired/);
  const a = await runTool(id, "preview_order");
  const done = await Promise.allSettled([
    runTool(id, "place_order", a),
    runTool(id, "place_order", a),
  ]);
  assert.equal(done.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await db.purchase.count({ where: { userId: id } }), 1);
});
test("exact budget boundary and above ₹2000 without budget override", async () => {
  const boundary = await user();
  await runTool(boundary, "add_to_cart", { dish_id: "D0559", quantity: 20 });
  const first = await runTool(boundary, "preview_order");
  assert.equal(first.cart.total, 2000);
  assert((await runTool(boundary, "place_order", first)).order);
  const id = await user({ budget: 2500 });
  await runTool(id, "add_to_cart", { dish_id: "D1003", quantity: 10 });
  const p = await runTool(id, "preview_order");
  assert(p.confirmation_id);
  const r = await runTool(id, "place_order", p);
  assert(r.requires_second_confirmation);
});
test("arrival uses the quoted meal ETA, not the demo duration", () => {
  const now = Date.now();
  const sample: any = {
    created: new Date(now),
    receipt: JSON.stringify({ eta_minutes: 37 }),
    cancelled: false,
  };
  const active = timeline(sample);
  assert.equal(Date.parse(active.estimated_delivery_at!), now + 37 * 60000);
  assert(Math.abs(active.eta_seconds - 37 * 60) <= 1);
  const cancelled = timeline({ ...sample, cancelled: true });
  assert.equal(cancelled.eta_seconds, 0);
  assert.equal(cancelled.estimated_delivery_at, undefined);
});

test("every menu entry has a local dish photo", () => {
  const files = new Set<string>();
  for (const d of ds) {
    files.add(
      "public/dishes/" +
        d.name.split(" (")[0].toLowerCase().replaceAll(" ", "-") +
        ".webp",
    );
  }
  assert.equal(files.size, 46);
  for (const f of files)
    assert.equal(readFileSync(f).toString("ascii", 8, 12), "WEBP");
});

test("restaurant distances and ETA range use the delivery point and matching menu", () => {
  const r = { ...rs[0], is_open: true };
  const p = profile.parse({
    city: r.city,
    lat: r.lat,
    lng: r.lng,
    diet: "veg",
    allergens: ["peanut"],
  });
  const dishes = [10, 20, 60].map((prep_minutes, i) => ({
    ...ds[0],
    prep_minutes,
    veg_type: "veg",
    allergens: i === 2 ? ["peanut"] : [],
  }));
  const summary = restaurantSummary(r, dishes, p);
  assert.equal(summary.distance_km, 0);
  assert.deepEqual(summary.delivery, { min: 10, max: 20 });
  const away = { ...p, lat: p.lat! + 0.01 };
  const other = restaurantSummary(r, dishes, away);
  assert.ok(Math.abs(other.distance_km - 1.112) < 0.001);
  assert.equal(other.delivery?.min, eta(r, dishes[0], away));
  assert.equal(other.delivery?.max, 24);
  assert.equal(
    restaurantSummary({ ...r, is_open: false }, dishes, p).delivery,
    null,
  );
  assert.equal(restaurantSummary(r, [dishes[2]], p).delivery, null);
});
