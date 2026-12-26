import { transcribe, voiceSession } from "@/genie/transcribe";
import { trending } from "@/commerce/trending";
import { weather } from "@/genie/weather";
import { auth, identity, origin, error, token } from "@/auth/session";
import {
  db,
  hash,
  check,
  profile,
  Tool,
  restaurantSummary,
  savedId,
  fits,
  eta,
  type Dish,
  type Venue,
} from "@/commerce/core";
import {
  activeRules,
  groupAction,
  timeline,
  updateProfile,
} from "@/commerce/service";
import { invoke } from "@/mcp/tools";
import { NextResponse } from "next/server";
import { chat } from "@/genie/chat";
export const dynamic = "force-dynamic";
async function route(req: Request) {
  try {
    origin(req);
    const url = new URL(req.url),
      path = url.pathname.slice(5),
      method = req.method;
    if (method === "POST" && path === "voice/session")
      return await voiceSession(req);
    if (method === "POST" && path === "voice/transcribe")
      return await transcribe(req, url.searchParams.get("language"));
    let a: any = Object.fromEntries(url.searchParams);
    if (method !== "GET") {
      const body = await req.text();
      check(body.length < 32000, "SIZE", "Request too large.");
      if (body) {
        check(
          req.headers.get("content-type")?.includes("application/json"),
          "FORMAT",
          "Expected JSON.",
        );
        try {
          a = JSON.parse(body);
        } catch {
          check(false, "FORMAT", "Invalid JSON.");
        }
      }
    } else
      for (const k of Object.keys(a)) {
        if (
          [
            "min_rating",
            "max_price",
            "max_total",
            "min_spice",
            "max_spice",
            "max_eta_minutes",
            "limit",
          ].includes(k)
        )
          a[k] = Number(a[k]);
        if (k === "veg") a[k] = a[k] === "true";
        if (k === "allergens") a[k] = a[k].split(",");
      }
    if (
      method === "POST" &&
      ["auth/guest", "auth/signup", "auth/login", "eval/token"].includes(path)
    )
      return await auth(req, path, a);
    if (method === "GET" && path === "health") {
      try {
        const [restaurants, dishes] = await Promise.all([
          db.restaurant.count(),
          db.dish.count(),
        ]);
        const ready = restaurants === 120 && dishes === 3000;
        return NextResponse.json(
          { ready, restaurants, dishes },
          {
            status: ready ? 200 : 503,
            headers: { "Cache-Control": "no-store" },
          },
        );
      } catch {
        return NextResponse.json({ ready: false }, { status: 503 });
      }
    }
    const id = await identity(req);
    const send = (x: any) =>
      NextResponse.json(x, {
        headers: { "Cache-Control": "private, no-store" },
      });
    if (method === "POST" && path === "auth/logout") {
      await db.token.deleteMany({ where: { digest: hash(token(req)!) } });
      const res = send({ ok: true });
      res.cookies.delete("twiggy");
      return res;
    }
    if (method === "POST" && path === "chat/reset") {
      await db.user.update({ where: { id }, data: { chat: "{}" } });
      return send({ ok: true });
    }
    if (method === "POST" && path === "favourites") {
      const key = savedId.parse(a.id);
      check(typeof a.saved === "boolean", "INPUT", "Choose save or remove.");
      const user = await db.user.findUniqueOrThrow({ where: { id } });
      const p = profile.parse(JSON.parse(user.profile));
      const saved = new Set(p.saved);
      if (a.saved) {
        const venue = key.startsWith("D")
          ? (
              await db.dish.findUnique({
                where: { id: key },
                select: { restaurant: { select: { city: true } } },
              })
            )?.restaurant
          : await db.restaurant.findUnique({
              where: { id: key },
              select: { city: true },
            });
        check(venue?.city === p.city, "CITY", "Select a listing in your city.");
        saved.add(key);
      } else saved.delete(key);
      p.saved = [...saved];
      const change = await db.user.updateMany({
        where: { id, profile: user.profile },
        data: { profile: JSON.stringify(p) },
      });
      check(
        change.count === 1,
        "CONFLICT",
        "Your saved items changed. Refresh and try again.",
        409,
      );
      return send({ saved: p.saved });
    }
    if (
      method === "GET" &&
      (path === "restaurants/directory" || path === "favourites")
    ) {
      const user = await db.user.findUniqueOrThrow({
        where: { id },
        select: {
          profile: true,
          cart: true,
          group: { select: { host: true } },
        },
      });
      const customer = profile.parse(JSON.parse(user.profile));
      const destination = user.group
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
        : customer;
      const deliveryProfile = {
        ...customer,
        lat: destination.lat,
        lng: destination.lng,
      };
      const rows = await db.restaurant.findMany({
        where: { city: customer.city },
        select: { data: true, dishes: { select: { data: true } } },
      });
      const restaurants = rows
        .map((row) =>
          restaurantSummary(
            JSON.parse(row.data),
            row.dishes.map((d) => JSON.parse(d.data)),
            deliveryProfile,
          ),
        )
        .sort(
          (a, b) =>
            a.distance_km - b.distance_km ||
            b.rating - a.rating ||
            a.name.localeCompare(b.name),
        );
      if (path === "favourites") {
        const saved = new Set(customer.saved);
        const rules = activeRules(user);
        const dishes = rows.flatMap((row) => {
          const r: Venue = JSON.parse(row.data);
          return row.dishes.flatMap((entry) => {
            const d: Dish = JSON.parse(entry.data);
            if (!saved.has(d.id)) return [];
            const unavailable = !r.is_open
              ? "Closed"
              : !fits(d, r, deliveryProfile, rules)
                ? "Outside preferences"
                : undefined;
            return [
              {
                ...d,
                restaurant: r.name,
                eta_minutes: eta(r, d, deliveryProfile),
                unavailable,
              },
            ];
          });
        });
        return send({
          dishes,
          restaurants: restaurants.filter((r) => saved.has(r.id)),
          city: customer.city,
        });
      }
      return send({
        restaurants,
        origin:
          destination.lat == null
            ? "city centre"
            : user.group
              ? "group host’s location"
              : "your location",
      });
    }
    if (method === "GET" && path === "trending")
      return send(await trending(id));
    if (method === "GET" && path === "weather") {
      const u = await db.user.findUniqueOrThrow({ where: { id } });
      return send({ pick: await weather(JSON.parse(u.profile).city) });
    }
    if (method === "POST" && path === "memory/reset") {
      const u = await db.user.findUniqueOrThrow({ where: { id } });
      await db.user.update({
        where: { id, version: u.version, profile: u.profile },
        data: {
          profile: JSON.stringify({
            ...JSON.parse(u.profile),
            memorySince: Date.now(),
          }),
          chat: "{}",
          version: { increment: 1 },
        },
      });
      return send({ ok: true });
    }
    if (method === "POST" && path === "budget/today") {
      check(
        a.amount === null ||
          (Number.isInteger(a.amount) && a.amount > 0 && a.amount <= 1000000),
        "BUDGET",
        "Enter a whole rupee amount from ₹1 to ₹10,00,000.",
      );
      await updateProfile(id, {}, a.amount);
      return send(await invoke(id, "view_cart", {}));
    }
    if (path === "profile") {
      if (method === "PATCH") return send(await updateProfile(id, a));
      const u = await db.user.findUniqueOrThrow({ where: { id } });
      const p = JSON.parse(u.profile);
      if (!id.startsWith("eval_")) delete p.budget;
      return send({ ...p, email: u.email });
    }
    if (method === "POST" && path === "group")
      return send(await groupAction(id, a.action, a.invite));
    if (method === "POST" && path === "chat") return await chat(id, a);
    if (method === "GET" && path === "orders")
      return send({
        orders: (
          await db.purchase.findMany({
            where: { userId: id },
            orderBy: { created: "desc" },
            take: 12,
          })
        ).map(timeline),
      });
    if (method === "GET" && path === "events") {
      const stream = new ReadableStream({
        async start(controller) {
          let prev = "";
          try {
            for (let i = 0; i < 15 && !req.signal.aborted; i++) {
              const order = await db.purchase.findFirst({
                where: { userId: id },
                orderBy: { created: "desc" },
              });
              const data = JSON.stringify({
                order: order ? timeline(order) : null,
                cart: (await invoke(id, "view_cart", {})).cart,
              });
              if (prev !== data) {
                controller.enqueue(
                  new TextEncoder().encode("data: " + data + "\n\n"),
                );
                prev = data;
              }
              await new Promise((r) => setTimeout(r, 2000));
            }
          } catch {
          } finally {
            try {
              controller.close();
            } catch {}
          }
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
        },
      });
    }
    const map: Record<string, Tool> = {
      "GET restaurants": "search_restaurants",
      "GET cart": "view_cart",
      "POST cart/items": "add_to_cart",
      "POST orders/preview": "preview_order",
      "POST orders": "place_order",
    };
    let name = map[method + " " + path];
    const parts = path.split("/");
    if (method === "GET" && /^restaurants\/R\d{3}\/menu$/.test(path)) {
      name = "get_menu";
      a.restaurant_id = parts[1];
    }
    if (method === "GET" && /^orders\/[^/]+$/.test(path)) {
      name = "track_order";
      a.order_id = parts[1];
    }
    if (method === "POST" && /^orders\/[^/]+\/cancel$/.test(path)) {
      name = "cancel_order";
      a.order_id = parts[1];
    }
    if (name === "get_menu" || name === "search_restaurants") {
      const { cart } = await invoke(id, "view_cart", {});
      if (cart.daily_limit !== undefined) {
        const remaining = cart.budget - cart.total;
        if (remaining < 1) {
          if (name === "search_restaurants") return send({ restaurants: [] });
          const { restaurant } = await invoke(id, name, a);
          return send({
            restaurant: { ...restaurant, dishes: [] },
            dishes: [],
          });
        }
        a.max_price = Math.min(a.max_price ?? Infinity, remaining);
      }
    }
    check(name, "NOT_FOUND", "Unknown route.", 404);
    return send(await invoke(id, name, a));
  } catch (e) {
    const x = error(e);
    return NextResponse.json(x, { status: x.status });
  }
}
export { route as GET, route as POST, route as PATCH };
