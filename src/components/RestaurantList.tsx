import { useState } from "react";
import { Search, Star, MapPin, Clock3 } from "lucide-react";
import type { restaurantSummary } from "@/commerce/core";
type Entry = ReturnType<typeof restaurantSummary>;
const styles = [
  "South Indian",
  "North Indian",
  "Chinese",
  "Street Food",
  "Biryani",
  "Healthy",
  "Seafood",
  "Desserts",
];
function storefront(r: Entry) {
  const style = Math.max(0, styles.indexOf(r.cuisine));
  const variation = Math.floor((Number(r.id.slice(1)) - 1) / 6) % 2;
  return "/restaurants/" + (style + 8 * variation) + ".webp";
}
function estimate(r: Entry) {
  if (!r.is_open) return "Closed";
  if (!r.delivery) return "No matching dishes";
  const { min, max } = r.delivery;
  return (min === max ? min : min + "–" + max) + " min";
}
export function RestaurantList({
  origin,
  city,
  rows,
  select,
}: {
  origin: string;
  city: string;
  rows: Entry[];
  select: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const matches = rows.filter((r) =>
    [r.name, r.cuisine].some((s) => s.toLowerCase().includes(term)),
  );
  return (
    <>
      <label className="venue-search">
        <Search size={18} />
        <input
          type="search"
          autoFocus
          placeholder="Search restaurants or cuisines"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <small aria-live="polite">
        {matches.length} {matches.length === 1 ? "restaurant" : "restaurants"}{" "}
        in {city} · Straight-line distances from {origin}
      </small>
      <p className="venue-note">
        Storefronts are illustrative. Delivery times vary by dish.
      </p>
      {matches.length === 0 && (
        <p>Try a different name or cuisine, or change your delivery city.</p>
      )}
      <div className="venue-grid">
        {matches.map((r) => (
          <button key={r.id} disabled={!r.is_open} onClick={() => select(r.id)}>
            <img
              width={100}
              height={100}
              loading="lazy"
              src={storefront(r)}
              alt=""
            />
            <span className="venue-info">
              <strong>{r.name}</strong>
              <small>
                <span className="venue-rating">
                  <Star size={11} fill="currentColor" />
                  {r.rating.toFixed(1)}
                </span>
                {r.cuisine}
              </small>
              <span className="venue-stats">
                <span>
                  <MapPin size={13} />
                  {r.distance_km < 1
                    ? Math.round(r.distance_km * 1000) + " m"
                    : r.distance_km.toFixed(1) + " km"}
                </span>
                <span>
                  <Clock3 size={13} />
                  {estimate(r)}
                </span>
              </span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
