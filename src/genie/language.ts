import type { Dish, Venue } from "@/commerce/core";
export function normalizeRequest(raw: string) {
  let s = raw
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 2406));
  const aliases: [RegExp, string][] = [
    [
      /मूंगफली|मूँगफली|\b(?:moongphali|moongfali|mungfali|mungphali|groundnuts?)\b/g,
      "peanut",
    ],
    [/दूध|\b(?:doodh|dudh|milk)\b/g, "dairy"],
    [
      /काजू|बादाम|\b(?:kaju|badam|almonds?|cashews?|tree[-_ ]nuts?)\b/g,
      "tree nut",
    ],
    [/अंडा|अंडे|\b(?:anda|ande)\b/g, "egg"],
    [/\bsoya\b/g, "soy"],
    [/शाकाहारी|\bshakahari\b/g, "vegetarian"],
    [/जैन/g, "jain"],
    [/पनीर/g, "paneer"],
    [/बिरयानी/g, "biryani"],
    [/डोसा/g, "dosa"],
    [/बिना|\bbina\b/g, "without"],
    [/नहीं|मत डालना|\b(?:nahi|nahin|mat daalna|mat dalna)\b/g, " no "],
    [/कम तीखा|\bkam (?:tikha|teekha)\b/g, "less spicy"],
    [/तीखा|\b(?:tikha|teekha)\b/g, "spicy"],
    [
      /(\d+)\s*(?:रुपये|रुपए|rupaye|rupees|rs)?\s*(?:के अंदर|से कम|ke andar|se kam)/g,
      "under $1",
    ],
    [/मिनट/g, "minutes"],
    [/हाँ/g, "haan"],
    [/दो कर दो/g, "make it two"],
    [/लाओ|मंगाओ/g, "order"],
  ];
  for (const [pattern, value] of aliases) s = s.replace(pattern, value);
  return s.replace(/\s+/g, " ").trim();
}
export function hinglish(raw: string) {
  return /[\u0900-\u097f]|\b(bhai|mujhe|kuch|chahiye|dikhao|mangao|lao|haan|bina|nahi|kar do|andar|teekha|waala|wala|rupaye|karo|doodh|moongfali)\b/i.test(
    raw,
  );
}
export function replyInHinglish(message: string, kind: string) {
  switch (kind) {
    case "stopped":
      return "Order place nahi hua. Cart abhi bhi edit kar sakte ho.";
    case "preview":
      return message
        .replace("Review your cart for", "Cart check kar lo, total")
        .replace("Place this order?", "Order place karun?");
    case "second":
      return message
        .replace("This exceeds ₹2,000. Confirm", "Total ₹2,000 se zyada hai.")
        .replace("once more?", "dobara confirm karoge?");
    case "budget":
      return message
        .replace(" exceeds your ", " aapke ")
        .replace(
          " budget. Allow this total just once?",
          " budget se zyada hai. Sirf is baar allow karoge?",
        );
    case "ordered":
      return message.replace("Order placed!", "Order ho gaya!");
    default:
      return message
        .replace(
          "These fit your preferences. Which one would you like?",
          "Ye options aapki pasand se match karte hain. Kaunsa chahiye?",
        )
        .replace(
          "What cuisine or dish are you in the mood for?",
          "Kya khana pasand karoge?",
        )
        .replace(
          "What dish or cuisine would you like?",
          "Kaunsi dish ya cuisine chahiye?",
        )
        .replace(
          "Which dish should I change the quantity of?",
          "Kis dish ki quantity badlun?",
        )
        .replace("Which item should I swap?", "Kaunsi dish badlun?")
        .replace("Which would you prefer?", "Kaunsa chahiye?")
        .replace(
          "That dish conflicts with your profile. Would you like a safe alternative?",
          "Ye dish aapki restrictions se match nahi karti. Doosre options dikhaun?",
        );
  }
}
export function parseItems(s: string) {
  if (!/\b(and|aur)\b|\+|,\s*(?:\d+|one|two|three|four|five)\b/.test(s))
    return [];
  if (!/\b(add|order|mangao|lao)\b/.test(s)) return [];
  const words: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    ek: 1,
    do: 2,
    teen: 3,
  };
  const parts = s
    .replace(/^.*?\b(?:add|order|mangao|lao)\s+/, "")
    .split(/\s*(?:,|\band\b|\baur\b|\+)\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (parts.length < 2) return [];
  const items = [];
  for (const part of parts) {
    if (
      /^(i am |vegetarian|without|no |avoid|under|with |within|no$|allerg|bina|less than|do not)/.test(
        part,
      )
    )
      continue;
    const match = part.match(
      /^(?:(\d+|one|two|three|four|five|ek|do|teen)\s+)?(.+?)(?:\s+(?:for|from|within|under|without|below|please|no |in \d|with |budget|₹).*)?$/,
    );
    if (!match) continue;
    const query = match[2].replace(
      /(dosa|biryani|roll|paratha|samosa|idli|thali|dessert)s$/,
      "$1",
    );
    items.push({ quantity: words[match[1]] ?? Number(match[1] || 1), query });
  }
  return items.length >= 2 ? items : [];
}
type Offer = Dish & { eta_minutes: number };
export function combine(
  sets: (Venue & { dishes: Offer[] })[][],
  items: ReturnType<typeof parseItems>,
  remaining: number,
) {
  return sets[0]
    .flatMap((v) => {
      const lines = sets.map((set, i) => {
        const options = set
          .find((x) => x.id === v.id)
          ?.dishes.filter(
            (d) =>
              d.name.toLowerCase().includes(items[i].query) ||
              v.cuisine.toLowerCase() === items[i].query + "s",
          );
        const best = options?.sort(
          (a, b) => a.price - b.price || b.rating - a.rating,
        )[0];
        return {
          dish_id: best?.id,
          quantity: items[i].quantity,
          price: best?.price ?? Infinity,
        };
      });
      const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
      return Number.isFinite(total) && total <= remaining
        ? [{ lines, total }]
        : [];
    })
    .sort((a, b) => a.total - b.total)[0];
}
