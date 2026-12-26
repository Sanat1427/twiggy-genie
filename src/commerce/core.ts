import { PrismaClient, Prisma } from "@prisma/client";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
const g = globalThis as any;
export const db: PrismaClient = (g.twiggy ??= new PrismaClient());
export type Tx = Prisma.TransactionClient;
export const secret = () => randomBytes(32).toString("base64url");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export class Problem extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  code: string,
  message: string,
  status = 400,
): asserts ok {
  if (!ok) throw new Problem(code, message, status);
}
import { cities } from "./cities";
export const allergen = z
  .string()
  .trim()
  .toLowerCase()
  .transform((x) =>
    x
      .replace(/[ -]/g, "_")
      .replace(/^(groundnuts?|moongphali|mungfali|moongfali|मूंगफली)$/, "peanut")
      .replace(/^(doodh|dudh|दूध|paneer)$/, "dairy")
      .replace(/^(kaju|badam|cashews?|almonds?)$/, "tree_nut")
      .replace(/^(anda|ande|अंडा)$/, "egg")
      .replace(/^(peanut|egg|tree_nut)s$/, "$1")
      .replace(/^milk$/, "dairy")
      .replace(/^soya$/, "soy"),
  )
  .pipe(
    z.enum([
      "peanut",
      "tree_nut",
      "egg",
      "soy",
      "dairy",
      "gluten",
      "shellfish",
    ]),
  );
export const savedId = z.string().regex(/^(?:D\d{4}|R\d{3})$/);
export const profile = z
  .object({
    city: z
      .string()
      .transform(
        (s) =>
          Object.keys(cities).find(
            (c) => c.toLowerCase() === s.trim().toLowerCase(),
          ) ?? "",
      )
      .pipe(z.string().min(1)),
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
    allergens: z.array(allergen).max(15).default([]),
    budget: z.number().int().positive().max(1000000).optional(),
    daily: z
      .object({
        day: z.string(),
        amount: z.number().int().positive().max(1000000),
      })
      .optional(),
    saved: z.array(savedId).max(3120).optional(),
    memorySince: z.number().int().nonnegative().optional(),
    address: z.string().trim().max(300).default(""),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((x) => (x.lat == null) === (x.lng == null));
export type Profile = z.infer<typeof profile>;
export type Dish = {
  id: string;
  restaurant_id: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  rating: number;
};
export type Venue = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  lat: number;
  lng: number;
  is_open: boolean;
  open_hours: string;
  price_band: number;
};
export function safe(d: Dish, p: Profile) {
  return (
    (d.veg_type === "veg" ||
      (p.diet === "nonveg" && ["nonveg", "egg"].includes(d.veg_type)) ||
      (p.diet === "eggetarian" && d.veg_type === "egg")) &&
    (p.diet !== "jain" || d.jain_friendly) &&
    Array.isArray(d.allergens) &&
    d.allergens.every((a) => {
      const label = allergen.safeParse(a);
      return label.success && !p.allergens.includes(label.data);
    }) &&
    !(p.allergens.includes("egg") && d.veg_type === "egg")
  );
}
export function distanceKm(r: Venue, p: Profile) {
  const [lat, lng] = cities[p.city],
    rad = Math.PI / 180,
    a = p.lat ?? lat,
    b = p.lng ?? lng;
  const h =
    Math.sin(((a - r.lat) * rad) / 2) ** 2 +
    Math.cos(a * rad) *
      Math.cos(r.lat * rad) *
      Math.sin(((b - r.lng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function eta(r: Venue, d: Dish, p: Profile) {
  return d.prep_minutes + Math.ceil(distanceKm(r, p) * 3);
}
export function restaurantSummary(r: Venue, dishes: Dish[], p: Profile) {
  const times = r.is_open
    ? dishes.filter((d) => safe(d, p)).map((d) => eta(r, d, p))
    : [];
  const { id, name, cuisine, rating, is_open, open_hours } = r;
  return {
    id,
    name,
    cuisine,
    rating,
    is_open,
    open_hours,
    distance_km: distanceKm(r, p),
    delivery: times.length
      ? { min: Math.min(...times), max: Math.max(...times) }
      : null,
  };
}
export const constraints = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.array(allergen).optional(),
  max_total: z.number().positive().optional(),
  max_eta_minutes: z.number().positive().optional(),
});
export type Restrictions = z.infer<typeof constraints>;
const diets = ["jain", "veg", "eggetarian", "nonveg"] as const;
export function tighten(...inputs: Restrictions[]): Restrictions {
  const result: Restrictions = {};
  for (const x of inputs) {
    if (x.allergens)
      result.allergens = [
        ...new Set([...(result.allergens ?? []), ...x.allergens]),
      ].sort();
    if (
      x.diet &&
      (!result.diet || diets.indexOf(x.diet) < diets.indexOf(result.diet))
    )
      result.diet = x.diet;
    for (const k of ["max_total", "max_eta_minutes"] as const)
      if (x[k] != null) result[k] = Math.min(result[k] ?? Infinity, x[k]);
  }
  return result;
}
export const filters = constraints.extend({
  query: z.string().max(120).optional(),
  cuisine: z.string().optional(),
  veg: z.boolean().optional(),
  max_price: z.number().positive().optional(),
  min_rating: z.number().min(0).max(5).optional(),
  min_spice: z.number().optional(),
  max_spice: z.number().optional(),
  limit: z.number().int().min(1).max(120).optional(),
});
const rid = z.string().regex(/^R\d{3}$/),
  did = z.string().regex(/^D\d{4}$/);
export const schemas = {
  search_restaurants: filters,
  get_menu: filters.extend({ restaurant_id: rid }),
  add_to_cart: constraints.extend({
    dish_id: did,
    quantity: z.number().int().min(1).max(100).default(1),
    operation: z.enum(["add", "set", "remove", "swap"]).default("add"),
    replace_id: did.optional(),
    additional_items: z
      .array(
        z.object({ dish_id: did, quantity: z.number().int().min(1).max(100) }),
      )
      .max(9)
      .optional(),
    shared: z.boolean().optional(),
    operation_id: z.string().max(120).optional(),
  }),
  view_cart: z.object({}),
  preview_order: z.object({ budget_approval_id: z.string().optional() }),
  place_order: z.object({ confirmation_id: z.string().min(20) }),
  track_order: z.object({ order_id: z.string() }),
  cancel_order: z.object({ order_id: z.string() }),
};
export type Tool = keyof typeof schemas;
export function fits(d: Dish, r: Venue, p: Profile, f: any) {
  return (
    safe(d, p) &&
    (!f.veg || d.veg_type === "veg") &&
    safe(d, { ...p, diet: f.diet ?? p.diet, allergens: f.allergens ?? [] }) &&
    eta(r, d, p) <= (f.max_eta_minutes ?? Infinity) &&
    d.price <= Math.min(f.max_price ?? Infinity, f.max_total ?? Infinity) &&
    d.spice_level >= (f.min_spice ?? 0) &&
    d.spice_level <= (f.max_spice ?? 5)
  );
}
export async function discover(t: Tx, p: Profile, f: any) {
  const rows = await t.restaurant.findMany({
    where: { city: p.city, id: f.restaurant_id },
    include: { dishes: true },
    orderBy: { id: "asc" },
  });
  if (f.restaurant_id)
    check(
      rows.length,
      "NOT_FOUND",
      "Restaurant unavailable in your city.",
      404,
    );
  const list = rows.map((row) => {
    const r: Venue = JSON.parse(row.data);
    const dishes = row.dishes
      .map((x) => JSON.parse(x.data) as Dish)
      .filter(
        (d) =>
          fits(d, r, p, f) &&
          (!f.query ||
            (f.restaurant_id ? [d.name] : [r.name, r.cuisine, d.name])
              .join(" ")
              .toLowerCase()
              .includes(f.query.toLowerCase())),
      )
      .map((d) => ({ ...d, eta_minutes: eta(r, d, p), restaurant: r.name }))
      .sort((a, b) => b.rating - a.rating || a.price - b.price);
    return {
      ...r,
      dishes,
      eta_minutes: dishes.length
        ? Math.min(...dishes.map((d) => d.eta_minutes))
        : undefined,
    };
  });
  if (f.restaurant_id) return { restaurant: list[0], dishes: list[0].dishes };
  return {
    restaurants: list
      .filter(
        (r) =>
          r.is_open &&
          r.dishes.length &&
          r.rating >= (f.min_rating ?? 0) &&
          r.cuisine.toLowerCase().includes(f.cuisine?.toLowerCase() ?? ""),
      )
      .sort((a, b) => b.rating - a.rating)
      .slice(0, f.limit ?? 20)
      .map((r) => ({ ...r, dishes: r.dishes.slice(0, 4) })),
  };
}
