import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PrismaClient();
async function run() {
  const read = (name: string) =>
    JSON.parse(readFileSync(name + ".json", "utf8"));
  const rs = read("restaurants"),
    ds = read("dishes");
  const ids = new Set(rs.map((r: any) => r.id));
  assert(
    rs.length === 120 &&
      ids.size === 120 &&
      new Set(rs.map((r: any) => r.city)).size === 6,
  );
  assert(
    ds.length === 3000 &&
      new Set(ds.map((d: any) => d.id)).size === 3000 &&
      ds.every(
        (d: any) =>
          ids.has(d.restaurant_id) && Array.isArray(d.allergens) && d.price > 0,
      ),
  );
  await db.$transaction(
    async (t) => {
      await t.dish.deleteMany();
      await t.restaurant.deleteMany();
      await t.restaurant.createMany({
        data: rs.map(({ description, ...r }: any) => ({
          id: r.id,
          city: r.city,
          data: JSON.stringify(r),
        })),
      });
      for (let n = 0; n < ds.length; n += 200)
        await t.dish.createMany({
          data: ds
            .slice(n, n + 200)
            .map((d: any) => ({
              id: d.id,
              restaurantId: d.restaurant_id,
              data: JSON.stringify(d),
            })),
        });
    },
    { timeout: 60000 },
  );
  console.log(
    await db.restaurant.count(),
    "restaurants",
    await db.dish.count(),
    "dishes",
  );
}
run().finally(() => db.$disconnect());
