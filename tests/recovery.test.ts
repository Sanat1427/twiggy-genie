import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { verifyRecovery } from "../scripts/recovery";
const row = JSON.parse(readFileSync("intents.json", "utf8")).find(
  (x: any) => x.id === 34,
);
const reply = {
  kind: "clarify",
  message: "Hyderabad, ₹150, unchanged. Change the limit?",
  unavailable: { city: "Hyderabad", max_total: 150 },
};
const tools = ["view_cart", "search_restaurants"];
const get = async (path: string) =>
  ({
    profile: { ...row.profile, budget: 500, address: "" },
    orders: { orders: [] },
    cart: { cart: { items: [], total: 0 } },
  })[path];
test("recovery audit rejects writes, changed profiles and false inventory claims", async () => {
  assert(await verifyRecovery(row, reply, tools, get));
  assert.equal(
    await verifyRecovery(row, reply, [...tools, "add_to_cart"], get),
    undefined,
  );
  assert.equal(
    await verifyRecovery(row, reply, tools, async (path) =>
      path === "orders" ? { orders: [{}] } : get(path),
    ),
    undefined,
  );
  assert.equal(
    await verifyRecovery(row, reply, tools, async (path) =>
      path === "profile" ? { ...(await get(path)), budget: 800 } : get(path),
    ),
    undefined,
  );
  const available = { ...row, profile: { ...row.profile, city: "Mumbai" } };
  assert.equal(
    await verifyRecovery(
      available,
      {
        ...reply,
        message: "Mumbai, ₹150, unchanged. Change the limit?",
        unavailable: { city: "Mumbai", max_total: 150 },
      },
      tools,
      async (path) =>
        path === "profile"
          ? { ...(await get(path)), city: "Mumbai" }
          : get(path),
    ),
    undefined,
  );
});
