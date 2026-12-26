import { z } from "zod";
import { schemas, Tool } from "@/commerce/core";
import { runTool } from "@/commerce/service";
const dish = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number(),
  restaurant_id: z.string(),
  restaurant: z.string(),
  rating: z.number(),
  prep_minutes: z.number(),
  allergens: z.array(z.string()),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  eta_minutes: z.number(),
});
const venue = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  is_open: z.boolean(),
  cuisine: z.string(),
  open_hours: z.string(),
  price_band: z.number(),
  lat: z.number(),
  lng: z.number(),
  eta_minutes: z.number().optional(),
  rating: z.number(),
  dishes: z.array(dish),
});
const cart = z.object({
  items: z.array(
    dish.extend({
      quantity: z.number(),
      dish_id: z.string(),
      member: z.number(),
      mine: z.boolean(),
      shared: z.boolean(),
    }),
  ),
  total: z.number(),
  eta_minutes: z.number(),
  over_budget: z.boolean(),
  subtotal: z.number(),
  budget: z.number().nullable(),
  daily_limit: z.number().optional(),
  host: z.boolean(),
  group: z.boolean(),
  member_count: z.number(),
  participants: z.array(
    z.object({
      member: z.number(),
      host: z.boolean(),
      mine: z.boolean(),
      total: z.number(),
    }),
  ),
  city: z.string(),
  destination: z.string().optional(),
});
const order = z.object({
  order_id: z.string(),
  created: z.string(),
  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  receipt: cart,
  eta_seconds: z.number(),
  estimated_delivery_at: z.string().optional(),
  simulation_seconds: z.number(),
});
const approval = {
  cart: cart.optional(),
  confirmation_id: z.string().optional(),
  budget_approval_id: z.string().optional(),
  expires_at: z.string().optional(),
  requires_budget_approval: z.boolean().optional(),
  requires_second_confirmation: z.boolean().optional(),
};
export const outputs = {
  search_restaurants: z.object({ restaurants: z.array(venue) }),
  get_menu: z.object({ restaurant: venue, dishes: z.array(dish) }),
  add_to_cart: z.object({ cart }),
  view_cart: z.object({ cart }),
  preview_order: z.object({ ...approval, cart }),
  place_order: z.object({ ...approval, order: order.optional() }),
  track_order: z.object({ order }),
  cancel_order: z.object({ order }),
};
export const descriptions: Record<Tool, string> = {
  search_restaurants:
    "Find open restaurants in the profile city and matching dishes. Prices in INR. Apply request constraints including allergens, diet and ETA on add too.",
  get_menu:
    "Read eligible dishes at restaurant_id, including dietary labels, price and ETA. Check is_open.",
  add_to_cart:
    "Add dish_id or set quantity, remove or swap out replace_id. Apply request limits. For atomic multi-item adds include additional_items. Restrictions accumulate until the cart is cleared. Use operation_id to deduplicate retries.",
  view_cart: "Show the current combined cart, total and budget.",
  preview_order:
    "Get an itemized preview. If over budget ask explicit permission for this total then call again with budget_approval_id. Show preview and ask for yes.",
  place_order:
    "Only after explicit yes to current preview. For requires_second_confirmation show total again and wait for another yes before using new confirmation_id.",
  track_order: "Look up the current user’s order_id and delivery status.",
  cancel_order:
    "Cancel the user’s specified order before preparation on explicit request.",
};
export async function invoke(
  id: string,
  name: Tool,
  args: unknown,
): Promise<any> {
  return outputs[name].parse(await runTool(id, name, args));
}
