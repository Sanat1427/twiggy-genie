import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
const base = (process.env.BASE_URL || "http://127.0.0.1:3000") + "/api/";
async function request(path: string, body: any, cookie = "") {
  return fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
}
test("signup, logout, login and denial after logout", async () => {
  const creds = {
    email: randomUUID() + "@example.com",
    password: randomUUID(),
  };
  const signup = await request("auth/signup", {
    ...creds,
    city: "Delhi",
    diet: "jain",
    address: "Test address",
  });
  assert(signup.ok);
  const cookie = signup.headers.get("set-cookie")!.split(";")[0];
  assert.equal(
    (await (await request("profile", null, cookie)).json()).diet,
    "jain",
  );
  assert((await request("auth/logout", {}, cookie)).ok);
  assert.equal((await request("profile", null, cookie)).status, 401);
  assert.equal(
    (await request("auth/login", { ...creds, password: "incorrect" })).status,
    401,
  );
  assert((await request("auth/login", creds)).ok);
});
test("Genie requires context, explicit approval and renewed approval after edit", async () => {
  const guest = await request("auth/signup", {
    email: randomUUID() + "@example.com",
    password: randomUUID(),
    city: "Pune",
    diet: "veg",
    budget: 3000,
  });
  const cookie = guest.headers.get("set-cookie")!.split(";")[0];
  const ask = async (text: string) =>
    JSON.parse(
      (await (await request("chat", { text }, cookie)).text())
        .trim()
        .split("\n")
        .at(-1)!,
    );
  assert.equal((await ask("yes")).kind, "clarify");
  assert.equal((await ask("make it two")).kind, "clarify");
  await request("cart/items", { dish_id: "D1003" }, cookie);
  assert.equal((await ask("preview")).kind, "preview");
  const two = await ask("do kar do");
  assert.equal(two.cart.items[0].quantity, 2);
  assert.equal(
    (await (await request("orders", null, cookie)).json()).orders.length,
    0,
  );
  await request("cart/items", { dish_id: "D1003" }, cookie);
  assert.equal((await ask("yes")).kind, "error");
  assert.equal((await ask("preview")).kind, "preview");
  assert.equal((await ask("haan")).kind, "ordered");
  assert.equal((await ask("yes")).kind, "clarify");
});

test("guest checkout is denied by REST and Genie until signup, then requires new consent", async () => {
  const guest = await request("auth/guest", {
    city: "Pune",
    diet: "veg",
    email: "spoof@example.com",
    id: "eval_fake",
  });
  const cookie = guest.headers.get("set-cookie")!.split(";")[0];
  assert((await request("cart/items", { dish_id: "D1003" }, cookie)).ok);
  for (const [path, data] of [
    ["orders/preview", {}],
    ["orders", { confirmation_id: "f".repeat(40) }],
    ["group", { action: "create" }],
  ] as const) {
    const denied = await request(path, data, cookie);
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).code, "LOGIN_REQUIRED");
  }
  const chat = await request("chat", { text: "preview" }, cookie);
  assert.match(await chat.text(), /LOGIN_REQUIRED/);
  assert.equal(
    (await (await request("orders", null, cookie)).json()).orders.length,
    0,
  );
  const account = await request(
    "auth/signup",
    {
      city: "Pune",
      diet: "veg",
      email: randomUUID() + "@example.com",
      password: randomUUID(),
    },
    cookie,
  );
  const signed = account.headers.get("set-cookie")!.split(";")[0];
  assert.equal((await request("profile", null, cookie)).status, 401);
  assert.equal(
    (await (await request("cart", null, signed)).json()).cart.total,
    228,
  );
  assert.equal(
    (await (await request("orders", null, signed)).json()).orders.length,
    0,
  );
  assert(
    (await (await request("orders/preview", {}, signed)).json())
      .confirmation_id,
  );
});
test("login rejects a guest item that conflicts with saved allergies", async () => {
  const creds = {
    email: randomUUID() + "@example.com",
    password: randomUUID(),
  };
  const profile = { city: "Pune", diet: "veg" };
  await request("auth/signup", { ...creds, ...profile, allergens: ["dairy"] });
  const guest = await request("auth/guest", profile);
  const cookie = guest.headers.get("set-cookie")!.split(";")[0];
  assert((await request("cart/items", { dish_id: "D1003" }, cookie)).ok);
  const login = await request("auth/login", creds, cookie);
  assert.match((await login.json()).notice, /restrictions/);
  const signed = login.headers.get("set-cookie")!.split(";")[0];
  assert.equal(
    (await (await request("cart", null, signed)).json()).cart.total,
    0,
  );
});
