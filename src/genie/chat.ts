import { db, check, Tool, Problem, secret, type Venue } from "@/commerce/core";
import { deliveryMessage } from "@/commerce/arrival";
import { localClient } from "@/mcp/local";
import { error } from "@/auth/session";
import { understand } from "./intent";
import {
  normalizeRequest,
  hinglish,
  replyInHinglish,
  parseItems,
  combine,
} from "./language";
import { z } from "zod";
export async function chat(id: string, body: any) {
  const text = z.string().trim().min(1).max(800).parse(body.text);
  const user = await db.user.findUniqueOrThrow({ where: { id } });
  const state = JSON.parse(user.chat),
    profile = JSON.parse(user.profile);
  const s = normalizeRequest(text);
  const hindi =
    hinglish(text) || (state.hindi && /^(yes|no|[1-6]|confirm)$/.test(s));
  const client = await localClient(id);
  const stream = new ReadableStream({
    async start(controller) {
      const out = (event: any) => {
        try {
          controller.enqueue(
            new TextEncoder().encode(JSON.stringify(event) + "\n"),
          );
        } catch {}
      };
      const call = async (name: Tool, args: any = {}) => {
        out({ tool: name });
        const start = performance.now();
        try {
          const result = await client.call(name, args);
          const count =
            result.restaurants?.length ??
            result.dishes?.length ??
            result.cart?.items?.length;
          out({
            trace: name,
            ms: Math.round(performance.now() - start),
            count,
          });
          return result;
        } catch (error) {
          out({
            trace: name,
            ms: Math.round(performance.now() - start),
            failed: true,
          });
          throw error;
        }
      };
      let meta: any = { provider: "Rules", tokens: 0, attempts: [] };
      const done = async (
        message: string,
        kind: string,
        data: any = {},
        pending: any = null,
      ) => {
        if (hindi) message = replyInHinglish(message, kind);
        const saved = {
          hindi,
          pending,
          context: kind === "clarify" ? text : undefined,
          choices: data.dishes?.map((d: any) => d.id),
          rules: data.rules,
        };
        await db.user.update({
          where: { id },
          data: { chat: JSON.stringify(saved) },
        });
        delete data.rules;
        for (const part of message.match(/.{1,20}(?:\s|$)|\S+/g) ?? [message])
          out({ delta: part });
        out({ message, kind, ...data, ...meta, hindi });
      };
      const preview = async (result?: any) => {
        const r = result ?? (await call("preview_order"));
        if (r.order)
          return done("Order placed! " + deliveryMessage(r.order), "ordered", {
            order: r.order,
          });
        const amount = "₹" + r.cart.total;
        if (r.requires_budget_approval)
          return done(
            amount +
              " exceeds your ₹" +
              r.cart.budget +
              " budget. Allow this total just once?",
            "budget",
            { cart: r.cart },
            { budget: r.budget_approval_id },
          );
        const second = r.requires_second_confirmation;
        return done(
          second
            ? "This exceeds ₹2,000. Confirm " + amount + " once more?"
            : "Review your cart for " + amount + ". Place this order? ",
          second ? "second" : "preview",
          { cart: r.cart },
          { confirmation: r.confirmation_id },
        );
      };
      const addChoice = async (dish_id: string) => {
        const changed = await call("add_to_cart", {
          dish_id,
          ...state.rules,
          operation_id: secret(),
        });
        if (!changed.cart.host)
          return await done(
            "Updated your group cart. The host checks out.",
            "cart",
            changed,
          );
        return await preview();
      };
      const alternativesForConflict = async ({ filters, quantity }: any) => {
        const { restaurants } = await call("search_restaurants", filters);
        const dishes = restaurants
          .flatMap((r: any) => r.dishes)
          .filter(
            (d: any) => d.price * quantity <= (filters.max_total ?? Infinity),
          )
          .slice(0, 4);
        if (!dishes.length)
          return done(
            "No alternatives match those restrictions. What would you like to try instead?",
            "clarify",
          );
        return done(
          "These alternatives match your restrictions. Which would you like?",
          "suggestions",
          { dishes, alternative: true, rules: { ...filters, quantity } },
        );
      };
      try {
        if (/^(yes|yes please|confirm|haan|ha|han|हाँ|place it)$/.test(s)) {
          if (state.pending?.limit)
            return await done(
              "What amount in rupees should I use for this search?",
              "clarify",
              {},
              state.pending,
            );
          if (!state.pending)
            return await done("Please review your cart first.", "clarify");
          const lock = await db.user.updateMany({
            where: { id, chat: user.chat },
            data: { chat: "{}" },
          });
          check(lock.count, "STALE", "Review the latest cart.");
          if (state.pending.alternatives)
            return await alternativesForConflict(state.pending.alternatives);
          if (state.pending.usual) return await addChoice(state.pending.usual);
          return await preview(
            state.pending.budget
              ? await call("preview_order", {
                  budget_approval_id: state.pending.budget,
                })
              : await call("place_order", {
                  confirmation_id: state.pending.confirmation,
                }),
          );
        }
        if (/^(no|nope|nahi|nahin|cancel)$/.test(s))
          return await done(
            "Nothing placed. You can keep editing your cart.",
            "stopped",
          );
        if (/^(preview|checkout|place order|review cart|order now)$/.test(s))
          return await preview();
        if (
          /^(track|track order|cancel order|my usual|usual|reorder)$/.test(s)
        ) {
          const old = await db.purchase.findFirst({
            where: { userId: id, cancelled: false },
            orderBy: { created: "desc" },
          });
          if (!old)
            return await done(
              "There’s no recent order yet. What sounds good?",
              "clarify",
            );
          if (/track|cancel/.test(s)) {
            const r = await call(
              s.startsWith("track") ? "track_order" : "cancel_order",
              { order_id: old.id },
            );
            return await done(
              "Order " +
                r.order.status.toLowerCase().replaceAll("_", " ") +
                (["CANCELLED", "DELIVERED"].includes(r.order.status)
                  ? ""
                  : ". " + deliveryMessage(r.order).slice(0, -1)) +
                ".",
              "tracking",
              r,
            );
          }
          const past = await db.purchase.findMany({
            where: {
              userId: id,
              cancelled: false,
              created: {
                gt:
                  profile.memorySince == null
                    ? undefined
                    : new Date(profile.memorySince),
                lte: new Date(
                  Date.now() -
                    4000 * (Number(process.env.ORDER_STEP_SECONDS) || 45),
                ),
              },
            },
            orderBy: { created: "desc" },
            take: 10,
          });
          const lines = past.flatMap((o) => {
            const receipt = JSON.parse(o.receipt);
            return receipt.city === profile.city
              ? receipt.items.filter((d: any) => d.mine)
              : [];
          });
          if (!lines.length)
            return await done(
              "I don’t have a delivered favourite in this city yet. What would you like?",
              "clarify",
            );
          const counts = lines.reduce(
            (m: any, d: any) => ({ ...m, [d.id]: (m[d.id] || 0) + 1 }),
            {},
          );
          const d = lines.sort(
            (a: any, b: any) => counts[b.id] - counts[a.id],
          )[0];
          const menu = await call("get_menu", {
            restaurant_id: d.restaurant_id,
          });
          const same =
            menu.restaurant.is_open &&
            menu.dishes.find((x: any) => x.id === d.id);
          return await done(
            same
              ? "Your usual at today’s price. Add it?"
              : "That dish is unavailable. Which dish would you like instead?",
            "suggestions",
            { dishes: same ? [same] : [], usual: !!same },
            same ? { usual: same.id } : null,
          );
        }
        const { cart } = await call("view_cart");
        if (/^(cart|view cart|show cart)$/.test(s))
          return await done("Your live cart.", "cart", { cart });
        const available = cart.daily_limit != null ? cart.budget : Infinity;
        const mine = cart.items.filter((d: any) => d.mine);
        const choice = s.match(
          /^(?:add |order )?(?:option )?([1-6]|first|second|third)(?: one)?$/,
        );
        if (choice && state.choices) {
          const idx =
            Number(choice[1]) ||
            ["", "first", "second", "third"].indexOf(choice[1]);
          const dish_id = state.choices[idx - 1];
          check(dish_id, "CHOICE", "Choose a listed dish.");
          return await addChoice(dish_id);
        }
        const revised =
          state.pending?.limit &&
          s.match(/^(?:under |within |up to )?₹?\s*(\d{1,6})(?: rupees)?$/);
        const { intent, ...info } = revised
          ? { intent: state.pending.limit }
          : await understand(text, state.context ?? "");
        if (!revised) meta = info;
        const qty =
          Number(s.match(/(?:order|add|make it|quantity)\s+(\d+)/)?.[1]) ||
          (/\b(two|do kar|double)\b/.test(s) ? 2 : (intent.quantity ?? 1));
        const multi = parseItems(s);
        const ordinal = s.match(
          /^(?:remove|delete) (?:the )?(first|second|third|[1-9])(?: item| dish)?$/,
        );
        if (ordinal) {
          const index =
            Number(ordinal[1]) ||
            ["", "first", "second", "third"].indexOf(ordinal[1]);
          const target = mine[index - 1];
          if (!target)
            return await done("Which cart item should I remove?", "clarify");
          const changed = await call("add_to_cart", {
            dish_id: target.id,
            operation: "remove",
          });
          return changed.cart.items.length && changed.cart.host
            ? await preview()
            : await done("Cart updated.", "cart", changed);
        }
        const swap =
          /swap|less spicy|kam teekh|milder/.test(s) ||
          intent.action === "swap";
        if (
          /^(?:i(?: am|[’']m) hungry(?:,? help me choose)?|help me choose|surprise me|(?:order |get me )?(?:something(?: nice| good)?|anything|food)|kuch acha|hello|hi)$/.test(
            s,
          )
        )
          return await done(
            "What cuisine or dish are you in the mood for?",
            "clarify",
          );
        const { action, query, quantity, ...filters } = intent;
        const f: any = { ...filters };
        const budget = s.match(
          /(?:under|below|within|budget|₹|less than)\s*₹?\s*(\d+)/,
        );
        if (budget) f.max_total = Number(budget[1]);
        if (revised) f.max_total = Number(revised[1]);
        const time = s.match(/(\d+)\s*min/);
        if (time) f.max_eta_minutes = Number(time[1]);
        if (/jain/.test(s)) f.diet = "jain";
        else if (/\bveg(etarian)?\b/.test(s) && !s.includes("non"))
          f.diet = "veg";
        if (/spicy|teekh|tikha/.test(s)) f.min_spice = 4;
        if (/mild|light|less spicy|kam teekh/.test(s)) {
          delete f.min_spice;
          f.max_spice = 2;
        }
        const exclusions = new Set<string>([
          ...profile.allergens,
          ...(f.allergens ?? []),
        ]);
        for (const label of [
          "peanut",
          "dairy",
          "soy",
          "gluten",
          "shellfish",
          "tree nut",
          "egg",
        ])
          if (s.includes(label) && /allerg|without|free|\bno\b|avoid/.test(s))
            exclusions.add(label.replace(" ", "_"));
        if (
          /\b(?:nuts?|nut allergy)\b/.test(s.replace(/tree nut/g, "")) &&
          /allerg|without|free|\bno\b|avoid/.test(s)
        ) {
          exclusions.add("tree_nut");
          exclusions.add("peanut");
        }
        f.allergens = [...exclusions];
        if (
          (/prawn|shrimp/.test(s) && exclusions.has("shellfish")) ||
          (/egg fried/.test(s) && exclusions.has("egg")) ||
          (/chicken|mutton|prawn/.test(s) && profile.diet !== "nonveg")
        )
          return await done(
            "That dish conflicts with your profile. Would you like a safe alternative?",
            "refused",
            {},
            { alternatives: { filters: f, quantity: qty } },
          );
        const rules = {
          diet: f.diet,
          allergens: f.allergens,
          max_total: f.max_total,
          max_eta_minutes: f.max_eta_minutes,
        };
        if (
          !multi.length &&
          !swap &&
          (/make it|do kar do|quantity|double it/.test(s) ||
            intent.action === "quantity")
        ) {
          if (mine.length !== 1)
            return await done(
              "Which dish should I change the quantity of?",
              "clarify",
            );
          const changed = await call("add_to_cart", {
            dish_id: mine[0].id,
            operation: "set",
            ...rules,
            quantity: qty,
          });
          if (!changed.cart.host)
            return await done(
              "Updated your group cart. The host checks out.",
              "cart",
              changed,
            );
          return await preview();
        }
        const named = s.match(/\bfrom (.+? \d+)\b/);
        const match = s.match(
          /paneer biryanis?|chicken biryani|egg fried rice|prawn curry|paneer|biryani|dosa|pizza|burger|chinese|noodles|thali|rice|dal|pasta|chai|idli|momos|samosa|paratha/,
        );
        const q =
          named?.[1] ??
          s.match(
            /(?:north indian|south indian|street food|kadai paneer|paneer butter masala|masala dosa)/,
          )?.[0] ??
          match?.[0].replace("biryanis", "biryani") ??
          (query &&
          !/^(?:a |light |veg |vegetarian |jain )*(?:food|lunch|dinner|meal|breakfast|desserts?|something|spicy|vegetarian|jain)$/i.test(
            query,
          )
            ? query
            : undefined);
        if (
          !multi.length &&
          !swap &&
          !revised &&
          !named &&
          !match &&
          !/spic|mild|veg|jain|allerg|without|under|below|dessert|minutes?|₹|gluten|dairy/.test(
            s,
          ) &&
          (action === "clarify" || (!q && !f.max_total && !f.max_eta_minutes))
        )
          return await done("What dish or cuisine would you like?", "clarify");
        const target = swap
          ? mine.filter(
              (x: any) =>
                !s.includes("paneer") ||
                x.name.toLowerCase().includes("paneer"),
            )
          : [];
        if (swap && target.length !== 1)
          return await done("Which item should I swap?", "clarify");
        if (swap) {
          delete f.min_spice;
          f.max_spice = target[0].spice_level - 1;
        }
        if (s.includes("dessert")) f.cuisine = "Desserts";
        if (multi.length) {
          if (
            multi.length > 10 ||
            multi.some((x) => x.quantity < 1 || x.quantity > 100)
          )
            return await done(
              "Please choose up to ten dishes with 1–100 portions each. What would you like?",
              "clarify",
            );
          const sets = [];
          for (const item of multi) {
            const { restaurants } = await call("search_restaurants", {
              ...f,
              query: item.query,
              limit: 120,
            });
            sets.push(
              restaurants.filter(
                (v: Venue) =>
                  (!named || v.name.toLowerCase() === named[1]) &&
                  (!cart.items.length || cart.items[0].restaurant_id === v.id),
              ),
            );
            if (!sets.at(-1).length) break;
          }
          const batch =
            sets.length === multi.length &&
            combine(
              sets,
              multi,
              Math.min(f.max_total ?? Infinity, available) - cart.total,
            );
          if (!batch)
            return await done(
              "I couldn’t match the entire request at one restaurant within your limits. Nothing was added. Which dish should we change?",
              "clarify",
            );
          const [first, ...rest] = batch.lines;
          const changed = await call("add_to_cart", {
            ...rules,
            dish_id: first.dish_id,
            quantity: first.quantity,
            additional_items: rest.map(({ dish_id, quantity }) => ({
              dish_id,
              quantity,
            })),
            operation_id: secret(),
          });
          return changed.cart.host
            ? await preview()
            : await done("Group cart updated.", "cart", changed);
        }
        const allowance =
          available -
          cart.total +
          (swap ? target[0].price * target[0].quantity : 0);
        if (allowance <= 0)
          return await done(
            "Today’s budget is already used. Would you like to adjust it in the cart?",
            "clarify",
          );
        const search = {
          ...f,
          ...(Number.isFinite(allowance)
            ? { max_price: allowance / (swap ? target[0].quantity : qty) }
            : {}),
          query: swap || f.cuisine ? undefined : q,
        };
        let dishes: any[];
        if (cart.items.length) {
          const r = await call("get_menu", {
            ...search,
            restaurant_id: cart.items[0].restaurant_id,
          });
          dishes = r.dishes;
        } else {
          const r = await call("search_restaurants", search);
          dishes = r.restaurants
            .filter((v: any) => !named || v.name.toLowerCase() === named[1])
            .flatMap((v: any) => v.dishes);
        }
        const n = swap ? target[0].quantity : qty;
        const hearts = new Set<string>(profile.saved);
        const preference = (d: { id: string; restaurant_id: string }) =>
          Number(hearts.has(d.id)) * 2 + Number(hearts.has(d.restaurant_id));
        dishes = dishes
          .filter(
            (d) =>
              d.price * n + cart.total - (swap ? target[0].price * n : 0) <=
                Math.min(f.max_total ?? Infinity, available) &&
              (!swap || !mine.some((x: any) => x.id === d.id)),
          )
          .sort(
            (a, b) =>
              Number(a.price * n > (cart.budget ?? Infinity)) -
                Number(b.price * n > (cart.budget ?? Infinity)) ||
              preference(b) - preference(a) ||
              b.rating - a.rating ||
              a.eta_minutes - b.eta_minutes,
          );
        if (!dishes.length && !cart.items.length && (q || f.cuisine) && !swap) {
          const requested = f.cuisine || q;
          // Keep every hard constraint. Rank related dishes first, never add a substitute automatically.
          const related =
            !named &&
            !f.cuisine &&
            q?.match(/chicken|paneer|biryani|dosa|rice|noodles/i)?.[0];
          const findAlternatives = async (term?: string) => {
            const result = await call("search_restaurants", {
              ...f,
              query: term,
              cuisine: undefined,
              max_price: f.max_total
                ? Math.floor(f.max_total / n) || 1
                : undefined,
            });
            const ranked = result.restaurants
              .flatMap((r: any) => r.dishes)
              .filter(
                (d: any) =>
                  d.price * n <= Math.min(f.max_total ?? Infinity, available),
              )
              .sort(
                (a: any, b: any) =>
                  Number(a.price * n > (cart.budget ?? Infinity)) -
                    Number(b.price * n > (cart.budget ?? Infinity)) ||
                  b.rating - a.rating ||
                  a.price - b.price,
              );
            if (!named) return ranked.slice(0, 4);
            // A shared trailing number is only a hint. Never alias one restaurant to another.
            const number = named[1].split(" ").at(-1);
            const seen = new Set<string>();
            return ranked
              .filter((dish: any) => {
                if (seen.has(dish.restaurant_id)) return false;
                seen.add(dish.restaurant_id);
                return true;
              })
              .sort(
                (a: any, b: any) =>
                  Number(b.restaurant.endsWith(" " + number)) -
                  Number(a.restaurant.endsWith(" " + number)),
              )
              .slice(0, 4);
          };
          let choices = await findAlternatives(related || undefined);
          if (!choices.length && related) choices = await findAlternatives();
          if (choices.length) {
            const candidate =
              named &&
              choices.find(
                (d: any) =>
                  d.restaurant.endsWith(" " + named[1].split(" ").at(-1)) &&
                  d.restaurant.toLowerCase() !== named[1],
              );
            const explanation =
              "No exact match for " +
              requested +
              " in " +
              profile.city +
              ". " +
              (candidate
                ? candidate.restaurant +
                  " has the same number but a different name. "
                : "");
            return await done(
              explanation +
                "These are alternatives" +
                (n > 1 ? " for " + n + " portions (prices per item)" : "") +
                ". Which would you prefer?",
              "suggestions",
              {
                dishes: choices,
                rules: { ...rules, quantity: n },
                alternative: true,
              },
            );
          }
        }
        if (
          !dishes.length &&
          f.max_total &&
          !cart.items.length &&
          !swap &&
          (q || f.cuisine)
        ) {
          const category = f.cuisine || q;
          return await done(
            "No matching " +
              category.toLowerCase() +
              " within ₹" +
              f.max_total +
              " in " +
              profile.city +
              ". No other dishes match your restrictions at that price. Your cart and budget are unchanged. Would you like to try a different limit?",
            "clarify",
            {
              unavailable: {
                city: profile.city,
                category,
                max_total: f.max_total,
              },
            },
            { limit: { ...f, query: q, quantity: n, action: "search" } },
          );
        }
        if (!dishes.length)
          return await done(
            f.max_total
              ? "Nothing matches within ₹" +
                  f.max_total +
                  " in " +
                  profile.city +
                  ". What new limit would you like to try?"
              : "No exact match with those restrictions. What other dish would you like?",
            "clarify",
            {},
            f.max_total
              ? { limit: { ...f, query: q, quantity: n, action: "search" } }
              : null,
          );
        if (
          !swap &&
          !/\b(order|add|mangao|lao)\b/.test(s) &&
          action !== "order"
        )
          return await done(
            "These fit your preferences. Which one would you like?",
            "suggestions",
            { dishes: dishes.slice(0, 6), rules: { ...rules, quantity: n } },
          );
        const item = dishes[0];
        const result = await call("add_to_cart", {
          ...rules,
          dish_id: item.id,
          quantity: n,
          operation: swap ? "swap" : "add",
          replace_id: target[0]?.id,
          operation_id: secret(),
        });
        if (!result.cart.host)
          return await done(
            "Added to your group cart. The host can check out.",
            "cart",
            result,
          );
        return await preview();
      } catch (e) {
        const x = error(e);
        if (x.code === "UNSAFE" || x.code === "LIMIT") {
          return await done(
            x.message +
              " Your cart is unchanged. Please review it before checkout.",
            "refused",
            { code: x.code },
          );
        }
        out({ message: x.message, kind: "error", code: x.code, ...meta });
      } finally {
        await client.close();
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
    },
  });
}
