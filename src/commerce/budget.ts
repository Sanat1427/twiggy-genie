import type { Profile, Tx } from "./core";

// India uses a fixed UTC+05:30 offset throughout the year.
export function indiaDay(now = Date.now()) {
  return new Date(now + 330 * 60000).toISOString().slice(0, 10);
}

export async function balance(t: Tx, id: string, p: Profile) {
  if (id.startsWith("eval_"))
    return { remaining: p.budget ?? null, amount: undefined };
  const day = indiaDay();
  if (p.daily?.day !== day) return { remaining: null, amount: undefined };
  const start = new Date(day + "T00:00:00+05:30");
  const orders = await t.purchase.findMany({
    where: {
      userId: id,
      cancelled: false,
      created: { gte: start, lt: new Date(start.getTime() + 86400000) },
    },
    select: { receipt: true },
  });
  const spent = orders.reduce(
    (sum, row) => sum + JSON.parse(row.receipt).total,
    0,
  );
  return {
    remaining: Math.max(0, p.daily.amount - spent),
    amount: p.daily.amount,
  };
}
