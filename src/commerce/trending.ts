import {
  db,
  distanceKm,
  eta,
  fits,
  profile,
  type Dish,
  type Venue,
} from "./core";
import { activeRules, runTool } from "./service";

type Receipt = { city: string; items: { id: string; mine: boolean }[] };
type Sample = { userId: string; receipt: string };
export function signals(city: string, recent: Sample[], personal: Sample[]) {
  const buyers = new Map<string, Set<string>>();
  const favourites = new Map<string, number>();
  for (const { receipt, userId } of recent) {
    const row: Receipt = JSON.parse(receipt);
    if (row.city !== city) continue;
    for (const item of row.items) {
      const set = buyers.get(item.id) ?? new Set<string>();
      set.add(userId);
      buyers.set(item.id, set);
    }
  }
  for (const { receipt } of personal) {
    const row: Receipt = JSON.parse(receipt);
    if (row.city !== city) continue;
    for (const item of row.items)
      if (item.mine)
        favourites.set(item.id, (favourites.get(item.id) ?? 0) + 1);
  }
  return (id: string) => {
    const count = buyers.get(id)?.size ?? 0;
    return {
      popularity: count >= 3 ? count : 0,
      repeats: favourites.get(id) ?? 0,
    };
  };
}

export async function trending(id: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id },
    include: { group: { select: { host: true } } },
  });
  const p = profile.parse(JSON.parse(user.profile));
  const host =
    user.group && user.group.host !== id
      ? profile.parse(
          JSON.parse(
            (
              await db.user.findUniqueOrThrow({
                where: { id: user.group.host },
                select: { profile: true },
              })
            ).profile,
          ),
        )
      : p;
  const destination = { ...p, lat: host.lat, lng: host.lng };
  const rules = activeRules(user);
  const now = Date.now();
  const delivered = new Date(
    now - 4000 * Math.max(1, Number(process.env.ORDER_STEP_SECONDS) || 45),
  );
  const select = { userId: true, receipt: true };
  const [recent, personal, venues, { cart }] = await Promise.all([
    db.purchase.findMany({
      where: {
        cancelled: false,
        created: { gte: new Date(now - 7 * 86400000), lte: delivered },
        user: { email: { not: null } },
      },
      orderBy: { created: "desc" },
      take: 1000,
      select,
    }),
    db.purchase.findMany({
      where: {
        userId: id,
        cancelled: false,
        created: { gt: new Date(p.memorySince ?? 0), lte: delivered },
      },
      orderBy: { created: "desc" },
      take: 10,
      select,
    }),
    db.restaurant.findMany({
      where: { city: p.city },
      select: { data: true, dishes: { select: { data: true } } },
    }),
    runTool(id, "view_cart", {}),
  ]);
  const saved = new Set(p.saved);
  const signal = signals(p.city, recent, personal);
  const remaining =
    Math.min(cart.budget ?? Infinity, rules.max_total ?? Infinity) - cart.total;
  const candidates = venues
    .flatMap((row) => {
      const r: Venue = JSON.parse(row.data);
      if (
        !r.is_open ||
        (cart.items.length && cart.items[0].restaurant_id !== r.id)
      )
        return [];
      const km = distanceKm(r, destination);
      return row.dishes.flatMap((entry) => {
        const d: Dish = JSON.parse(entry.data);
        if (d.price > remaining || !fits(d, r, destination, rules)) return [];
        const { popularity, repeats } = signal(d.id);
        const minutes = eta(r, d, destination);
        const score =
          (saved.has(d.id) ? 5 : 0) +
          (saved.has(r.id) ? 2 : 0) +
          2 * Math.log1p(popularity) +
          1.5 * Math.log1p(repeats) +
          d.rating -
          0.12 * km -
          0.02 * minutes;
        return [
          {
            score,
            card: {
              id: d.id,
              name: d.name,
              restaurant: r.name,
              restaurant_id: r.id,
              price: d.price,
              rating: d.rating,
              veg_type: d.veg_type,
              allergens: d.allergens,
              km: Number(km.toFixed(1)),
              minutes,
              savedVenue: saved.has(r.id),
              trending: !!popularity,
              favourite: !!repeats,
            },
          },
        ];
      });
    })
    .sort((a, b) => b.score - a.score || a.card.id.localeCompare(b.card.id));
  const names = new Set<string>();
  const items = candidates
    .filter(({ card }) => {
      const name = card.name.split(" (")[0];
      if (names.has(name)) return false;
      names.add(name);
      return true;
    })
    .slice(0, 8)
    .map((x) => x.card);
  return {
    items,
    city: p.city,
    remaining: Number.isFinite(remaining) ? Math.max(0, remaining) : null,
    origin:
      host.lat == null
        ? "city centre"
        : user.group
          ? "host location"
          : "your location",
  };
}
export type TrendingFeed = Awaited<ReturnType<typeof trending>>;
