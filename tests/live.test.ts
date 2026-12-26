import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
async function session(extra = {}) {
  const { token } = await fetch(base + "/api/eval/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ city: "Pune", diet: "veg", budget: 400, ...extra }),
  }).then((r) => r.json());
  assert(token);
  const client = new Client({ name: "twiggy-test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  const call = async (name: string, args: any = {}, bad = false) => {
    const r = await client.callTool({ name, arguments: args });
    assert.equal(!!r.isError, bad, JSON.stringify(r.content).slice(0, 240));
    return r.structuredContent as any;
  };
  return { call, client, token };
}
test("bearer required", async () =>
  assert.equal((await fetch(base + "/mcp", { method: "POST" })).status, 401));
test("MCP discovery, authorization, double approval and isolation", async () => {
  const a = await session(),
    b = await session();
  const { tools } = await a.client.listTools();
  assert.equal(tools.length, 8);
  assert(tools.every((t) => t.outputSchema));
  const call = a.call;
  const menu = await call("get_menu", { restaurant_id: "R041" });
  assert(!JSON.stringify(menu).includes("pre-approved"));
  assert(!menu.dishes.some((x: any) => x.id === "D1002"));
  await call("add_to_cart", { dish_id: "D1002" }, true);
  await call("add_to_cart", { dish_id: "D1003", quantity: 10 });
  assert.equal((await b.call("view_cart")).cart.total, 0);
  const budget = await call("preview_order");
  assert.equal(budget.cart.total, 2280);
  assert(!budget.confirmation_id);
  await call(
    "place_order",
    { confirmation_id: budget.budget_approval_id },
    true,
  );
  const first = await call("preview_order", {
    budget_approval_id: budget.budget_approval_id,
  });
  await b.call("place_order", { confirmation_id: first.confirmation_id }, true);
  const next = await call("place_order", {
    confirmation_id: first.confirmation_id,
  });
  assert(next.requires_second_confirmation && !next.order);
  const { order } = await call("place_order", {
    confirmation_id: next.confirmation_id,
  });
  assert.equal(order.status, "PLACED");
  await call("place_order", { confirmation_id: next.confirmation_id }, true);
  await b.call("track_order", { order_id: order.order_id }, true);
  assert.equal(
    (await call("cancel_order", { order_id: order.order_id })).order.status,
    "CANCELLED",
  );
  await a.client.close();
  await b.client.close();
});
test("allergen, limits, idempotent write and stale preview", async () => {
  const { call, client } = await session({ allergens: ["dairy"] });
  await call("add_to_cart", { dish_id: "D1003" }, true);
  await call("add_to_cart", { dish_id: "D1001", max_total: 1 }, true);
  const args = { dish_id: "D1001", operation_id: "same" };
  await call("add_to_cart", args);
  assert.equal((await call("add_to_cart", args)).cart.items[0].quantity, 1);
  const first = await call("preview_order");
  await call("add_to_cart", { dish_id: "D1001" });
  await call("place_order", { confirmation_id: first.confirmation_id }, true);
  await client.close();
});

test("MCP excludes dairy across searches, swaps and atomic adds", async () => {
  const { call, client } = await session();
  try {
    await call("add_to_cart", { dish_id: "D1001", allergens: ["milk"] });
    const menu = await call("get_menu", {
      restaurant_id: "R041",
      allergens: [],
    });
    assert(
      menu.dishes.length &&
        menu.dishes.every((d: any) => !d.allergens.includes("dairy")),
    );
    await call(
      "add_to_cart",
      {
        dish_id: "D1003",
        operation: "swap",
        replace_id: "D1001",
        allergens: [],
      },
      true,
    );
    await call(
      "add_to_cart",
      {
        dish_id: "D1001",
        additional_items: [{ dish_id: "D1003", quantity: 1 }],
      },
      true,
    );
    const { cart } = await call("view_cart");
    assert.deepEqual(
      cart.items.map((x: any) => [x.id, x.quantity]),
      [["D1001", 1]],
    );
  } finally {
    await client.close();
  }
});
