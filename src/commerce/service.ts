import { balance, indiaDay } from "./budget";
import {
  db,
  check,
  hash,
  secret,
  schemas,
  profile,
  tighten,
  type Restrictions,
  discover,
  eta,
  fits,
  safe,
  Problem,
  type Tx,
  type Tool,
  type Profile,
  type Dish,
  type Venue,
} from "./core";
import type { User, Purchase } from "@prisma/client";
type Line = {
  dish_id: string;
  quantity: number;
  shared: boolean;
  rules: Restrictions;
};
export function activeRules(user: Pick<User, "cart">) {
  return tighten(...(JSON.parse(user.cart) as Line[]).map((l) => l.rules));
}
export function timeline(o: Purchase) {
  const stages = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  const step = Math.max(1, Number(process.env.ORDER_STEP_SECONDS) || 45) * 1000;
  const receipt = JSON.parse(o.receipt);
  const arrival = o.created.getTime() + (receipt.eta_minutes ?? 0) * 60000;
  const index = Math.min(
    4,
    Math.floor(Math.max(0, Date.now() - o.created.getTime()) / step),
  );
  return {
    order_id: o.id,
    status: o.cancelled ? "CANCELLED" : stages[index],
    created: o.created.toISOString(),
    estimated_delivery_at: o.cancelled
      ? undefined
      : new Date(arrival).toISOString(),
    eta_seconds:
      o.cancelled || index === 4
        ? 0
        : Math.max(0, Math.ceil((arrival - Date.now()) / 1000)),
    simulation_seconds: o.cancelled
      ? 0
      : Math.max(
          0,
          Math.ceil((o.created.getTime() + step * 4 - Date.now()) / 1000),
        ),
    receipt,
  };
}
async function cartState(t: Tx, u: User, members: User[], host: User) {
  const p: Profile = JSON.parse(host.profile);
  const lines = members.flatMap((m, i) =>
    (JSON.parse(m.cart) as Line[]).map((l) => ({ ...l, member: i, owner: m })),
  );
  const raw = await t.dish.findMany({
    where: { id: { in: lines.map((l) => l.dish_id) } },
    include: { restaurant: true },
  });
  const items = lines.map((l) => {
    const row = raw.find((x) => x.id === l.dish_id);
    check(row, "MISSING", "Dish unavailable.");
    const d: Dish = JSON.parse(row.data),
      r: Venue = JSON.parse(row.restaurant.data);
    check(r.is_open, "CLOSED", "Restaurant is closed.");
    check(
      r.city === p.city,
      "CITY",
      "Select a restaurant in your delivery city.",
    );
    check(
      r.id === raw[0].restaurantId,
      "RESTAURANT",
      "Finish or clear your existing restaurant cart first.",
    );
    check(
      fits(d, r, JSON.parse(l.owner.profile), {
        ...l.rules,
        max_eta_minutes: undefined,
        max_total: undefined,
      }) &&
        (!l.shared ||
          members.every((m) =>
            fits(d, r, JSON.parse(m.profile), activeRules(m)),
          )),
      "UNSAFE",
      d.name + " conflicts with dietary or allergy restrictions.",
    );
    return {
      ...d,
      dish_id: d.id,
      quantity: l.quantity,
      shared: l.shared,
      member: l.member + 1,
      mine: l.owner.id === u.id,
      restaurant: r.name,
      eta_minutes: eta(r, d, p),
    };
  });
  const total = items.reduce((v, d) => v + d.price * d.quantity, 0),
    time = Math.max(0, ...items.map((d) => d.eta_minutes));
  check(
    lines.every(
      (l) =>
        total <= (l.rules.max_total ?? Infinity) &&
        time <= (l.rules.max_eta_minutes ?? Infinity),
    ),
    "LIMIT",
    "This change would exceed the requested price or ETA.",
  );
  const funds = await balance(t, host.id, p);
  return {
    items,
    total,
    subtotal: total,
    eta_minutes: time,
    budget: funds.remaining,
    daily_limit: funds.amount,
    over_budget: funds.remaining !== null && total > funds.remaining,
    host: host.id === u.id,
    group: !!u.groupId,
    member_count: members.length,
    participants: members.map((member, i) => ({
      member: i + 1,
      host: member.id === host.id,
      mine: member.id === u.id,
      total: items
        .filter((item) => item.member === i + 1)
        .reduce((sum, item) => sum + item.price * item.quantity, 0),
    })),
    city: p.city,
    destination: u.id === host.id ? p.address : undefined,
  };
}
// Only the evaluation endpoint can mint this reserved ID prefix.
// Older anonymous sessions have ordinary UUIDs and remain browse-only.
export function canOrder(user: User) {
  return Boolean((user.email && user.password) || user.id.startsWith("eval_"));
}
function requireAccount(user: User) {
  check(
    canOrder(user),
    "LOGIN_REQUIRED",
    "Log in or sign up to continue checkout.",
    401,
  );
}
export async function carryGuestCart(
  t: Tx,
  guestId: string,
  accountId: string,
) {
  const guest = await t.user.findUnique({ where: { id: guestId } });
  if (!guest || canOrder(guest) || guest.cart === "[]" || guest.groupId)
    return null;
  const account = await t.user.findUniqueOrThrow({ where: { id: accountId } });
  if (account.groupId || account.cart !== "[]")
    return "Your saved cart was kept. Guest items were not merged.";
  const candidate = { ...account, cart: guest.cart };
  try {
    await cartState(t, candidate, [candidate], candidate);
  } catch (e) {
    if (e instanceof Problem)
      return "Your guest items no longer match this account. " + e.message;
    throw e;
  }
  await t.user.update({
    where: { id: guestId, version: guest.version },
    data: { cart: "[]", chat: "{}", version: { increment: 1 } },
  });
  await t.user.update({
    where: { id: accountId, version: account.version },
    data: { cart: guest.cart, chat: "{}", version: { increment: 1 } },
  });
  return null;
}
export async function runTool(
  id: string,
  name: Tool,
  input: unknown = {},
): Promise<any> {
  const a: any = schemas[name].parse(input);
  return db.$transaction(
    async (t) => {
      const u = await t.user.findUniqueOrThrow({ where: { id } });
      if (name === "preview_order" || name === "place_order") requireAccount(u);
      const p: Profile = JSON.parse(u.profile);
      if (name === "track_order" || name === "cancel_order") {
        const order = await t.purchase.findFirst({
          where: { id: a.order_id, userId: id },
        });
        check(order, "NOT_FOUND", "Order not found.", 404);
        if (name === "cancel_order" && !order.cancelled) {
          check(
            ["PLACED", "ACCEPTED"].includes(timeline(order).status),
            "TOO_LATE",
            "Preparation has started.",
          );
          order.cancelled = true;
          await t.purchase.update({
            where: { id: order.id },
            data: { cancelled: true },
          });
        }
        return { order: timeline(order) };
      }
      const group = u.groupId
        ? await t.groupCart.findUniqueOrThrow({
            where: { id: u.groupId },
            include: { members: { orderBy: { id: "asc" } } },
          })
        : null;
      const members = group?.members ?? [u],
        host = group ? members.find((m) => m.id === group.host) : u;
      check(host, "HOST", "Group host is missing.");
      if (name === "search_restaurants" || name === "get_menu")
        return discover(
          t,
          {
            ...p,
            ...(group
              ? {
                  lat: JSON.parse(host.profile).lat,
                  lng: JSON.parse(host.profile).lng,
                }
              : {}),
          },
          { ...a, ...tighten(activeRules(u), a) },
        );
      const me = members.find((m) => m.id === id)!;
      if (name === "add_to_cart") {
        const key = a.operation_id ? hash(id + ":" + a.operation_id) : null;
        if (key) {
          const old = await t.attempt.findUnique({ where: { key } });
          if (old) {
            check(
              old.result === hash(JSON.stringify(a)),
              "RETRY",
              "Operation ID already used.",
            );
            return { cart: await cartState(t, u, members, host) };
          }
        }
        const lines: Line[] = JSON.parse(me.cart);
        const additional = a.additional_items ?? [];
        check(
          !additional.length || a.operation === "add",
          "BATCH",
          "Extra items require an add operation.",
        );
        const rules = tighten(activeRules(me), a);
        for (const entry of [a, ...additional]) {
          const idx = lines.findIndex(
            (l) =>
              l.dish_id ===
              (a.operation === "swap" ? a.replace_id : entry.dish_id),
          );
          if (["remove", "swap"].includes(a.operation))
            check(idx >= 0, "MISSING", "Choose an existing line.");
          const prev = idx >= 0 ? lines.splice(idx, 1)[0] : undefined;
          if (a.operation !== "remove") {
            check(
              !lines.some((l) => l.dish_id === entry.dish_id),
              "DUPLICATE",
              "Change the existing quantity instead.",
            );
            const quantity =
              a.operation === "add"
                ? entry.quantity + (prev?.quantity ?? 0)
                : entry.quantity;
            check(quantity <= 100, "QUANTITY", "Maximum 100 per dish.");
            lines.push({
              dish_id: entry.dish_id,
              quantity,
              shared: a.shared ?? prev?.shared ?? false,
              rules,
            });
          }
        }
        if (a.operation !== "remove")
          for (const line of lines) line.rules = rules;
        me.cart = JSON.stringify(lines);
        const cart = await cartState(t, u, members, host);
        await t.user.update({
          where: { id, version: u.version },
          data: { cart: me.cart, version: { increment: 1 } },
        });
        if (group)
          await t.groupCart.update({
            where: { id: group.id, version: group.version },
            data: { version: { increment: 1 } },
          });
        if (key)
          await t.attempt.create({
            data: { key, result: hash(JSON.stringify(a)) },
          });
        return { cart };
      }
      const cart = await cartState(t, u, members, host);
      if (name === "view_cart") return { cart };
      check(cart.host, "HOST_ONLY", "Only the host can check out.", 403);
      check(cart.items.length, "EMPTY", "Cart is empty.");
      const snapshot = hash(
        JSON.stringify([
          cart,
          group?.id,
          group?.version,
          members.map((m) => [m.id, m.version]),
        ]),
      );
      async function issue(stage: string) {
        const token = secret(),
          expires = new Date(Date.now() + 300000);
        await t.preview.create({
          data: { digest: hash(token), userId: id, stage, snapshot, expires },
        });
        return {
          cart,
          expires_at: expires.toISOString(),
          ...(stage === "budget"
            ? { budget_approval_id: token, requires_budget_approval: true }
            : {
                confirmation_id: token,
                requires_second_confirmation: stage === "second",
              }),
        };
      }
      async function consume(token: string, stages: string[]) {
        const digest = hash(token);
        const row = await t.preview.findFirst({
          where: {
            digest,
            userId: id,
            snapshot,
            used: false,
            expires: { gt: new Date() },
            stage: { in: stages },
          },
        });
        check(
          row,
          "INVALID_CONFIRMATION",
          "Approval expired, already used or cart changed. Preview again.",
          409,
        );
        const change = await t.preview.updateMany({
          where: { digest, used: false },
          data: { used: true },
        });
        check(change.count === 1, "USED", "Already used.", 409);
        return row;
      }
      if (name === "preview_order") {
        if (cart.over_budget) {
          if (!a.budget_approval_id) return issue("budget");
          await consume(a.budget_approval_id, ["budget"]);
        }
        return issue("first");
      }
      const approval = await consume(a.confirmation_id, ["first", "second"]);
      if (cart.total > 2000 && approval.stage === "first")
        return issue("second");
      if (group)
        await t.groupCart.update({
          where: { id: group.id, version: group.version },
          data: { version: { increment: 1 } },
        });
      for (const m of members)
        await t.user.update({
          where: { id: m.id, version: m.version },
          data: { cart: "[]", version: { increment: 1 } },
        });
      const order = await t.purchase.create({
        data: {
          userId: id,
          receipt: JSON.stringify(cart),
          preview: approval.digest,
        },
      });
      return { order: timeline(order) };
    },
    { isolationLevel: "Serializable", timeout: 12000 },
  );
}
export async function updateProfile(
  id: string,
  changes: any,
  amount?: number | null,
) {
  return db.$transaction(
    async (t) => {
      const u = await t.user.findUniqueOrThrow({ where: { id } });
      const old: Profile = JSON.parse(u.profile);
      const group = u.groupId
        ? await t.groupCart.findUniqueOrThrow({
            where: { id: u.groupId },
            include: { members: true },
          })
        : null;
      if (amount !== undefined)
        check(
          !group || group.host === id,
          "HOST_ONLY",
          "Only the host can set the group food budget.",
        );
      const updated = {
        ...old,
        ...changes,
        saved: old.saved,
        memorySince: old.memorySince,
        budget: id.startsWith("eval_") ? old.budget : undefined,
        daily:
          amount === undefined
            ? old.daily
            : amount === null
              ? undefined
              : { day: indiaDay(), amount },
      };
      if (updated.lat === null && updated.lng === null) {
        delete updated.lat;
        delete updated.lng;
      }
      const p = profile.parse(updated);
      check(
        !group || p.city === old.city,
        "CITY",
        "Everyone in a group must use the same delivery city. Other preferences can be changed here.",
      );
      check(
        p.city === old.city || u.cart === "[]",
        "CITY",
        "Your cart has dishes from " +
          old.city +
          ". Finish or remove those items before switching cities.",
      );
      const next = { ...u, profile: JSON.stringify(p) };
      const members = group
        ? group.members.map((m) => (m.id === id ? next : m))
        : [next];
      const host = group ? members.find((m) => m.id === group.host) : next;
      check(host, "HOST", "Group host is missing.");
      try {
        await cartState(t, next, members, host);
      } catch (e) {
        if (e instanceof Problem && e.code === "UNSAFE")
          throw new Problem(
            "UNSAFE",
            e.message + " Remove that item before saving this change.",
          );
        throw e;
      }
      await t.user.update({
        where: { id, version: u.version, profile: u.profile },
        data: { profile: next.profile, version: { increment: 1 }, chat: "{}" },
      });
      return p;
    },
    { isolationLevel: "Serializable", timeout: 12000 },
  );
}
export async function groupAction(id: string, action: string, invite?: string) {
  return db.$transaction(
    async (t) => {
      const u = await t.user.findUniqueOrThrow({ where: { id } });
      if (action === "create" || action === "join") requireAccount(u);
      if (action === "leave" || action === "revoke") {
        check(u.groupId, "GROUP", "No active group.");
        const group = await t.groupCart.findUniqueOrThrow({
          where: { id: u.groupId },
        });
        if (action === "revoke") {
          check(group.host === id, "HOST_ONLY", "Host only.");
          await t.groupCart.update({
            where: { id: group.id },
            data: { expires: new Date() },
          });
        } else if (group.host === id) {
          await t.user.updateMany({
            where: { groupId: group.id },
            data: { groupId: null, version: { increment: 1 } },
          });
          await t.groupCart.delete({ where: { id: group.id } });
        } else {
          await t.user.update({
            where: { id },
            data: { groupId: null, version: { increment: 1 } },
          });
          await t.groupCart.update({
            where: { id: group.id },
            data: { version: { increment: 1 } },
          });
        }
        return { ok: true };
      }
      check(!u.groupId, "GROUP", "Leave your current group first.");
      const code = secret();
      if (action === "create") {
        const group = await t.groupCart.create({
          data: {
            host: id,
            invite: hash(code),
            expires: new Date(Date.now() + 86400000),
          },
        });
        await t.user.update({
          where: { id },
          data: { groupId: group.id, version: { increment: 1 } },
        });
        return { invite: code };
      }
      check(
        action === "join" && invite && u.cart === "[]",
        "GROUP",
        "Join with an empty cart and a valid invite.",
      );
      const group = await t.groupCart.findFirst({
        where: { invite: hash(invite), expires: { gt: new Date() } },
        include: { members: true },
      });
      check(group && group.members.length < 12, "GROUP", "Invite unavailable.");
      const host = group.members.find((m) => m.id === group.host)!;
      check(
        JSON.parse(u.profile).city === JSON.parse(host.profile).city,
        "CITY",
        "Choose the same delivery city as the host.",
      );
      await cartState(t, u, [...group.members, u], host);
      await t.user.update({
        where: { id },
        data: { groupId: group.id, version: { increment: 1 } },
      });
      await t.groupCart.update({
        where: { id: group.id },
        data: { version: { increment: 1 } },
      });
      return { ok: true };
    },
    { isolationLevel: "Serializable" },
  );
}
