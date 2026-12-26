import { Favourite } from "./Favourite";
import { useState } from "react";
import { Search, Star, MapPin, Clock3, SlidersHorizontal } from "lucide-react";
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
export const defaultFilters = {
  search: "",
  sort: "nearest",
  cuisine: "",
  distance: "",
  minutes: "",
  rating: "",
  open: false,
};
type Filters = typeof defaultFilters;
function earliest(r: Entry) {
  return r.delivery?.min ?? Infinity;
}
export function filterRestaurants(rows: Entry[], f: Filters) {
  const term = f.search.trim().toLowerCase();
  return rows
    .filter(
      (r) =>
        [r.name, r.cuisine].some((s) => s.toLowerCase().includes(term)) &&
        (!f.cuisine || r.cuisine === f.cuisine) &&
        (!f.distance || r.distance_km <= Number(f.distance)) &&
        (!f.minutes || earliest(r) <= Number(f.minutes)) &&
        (!f.rating || r.rating >= Number(f.rating)) &&
        (!f.open || r.is_open),
    )
    .sort((a, b) => {
      const primary =
        f.sort === "fastest"
          ? earliest(a) - earliest(b)
          : f.sort === "rating"
            ? b.rating - a.rating
            : f.sort === "cuisine"
              ? a.cuisine.localeCompare(b.cuisine)
              : 0;
      return (
        primary ||
        a.distance_km - b.distance_km ||
        b.rating - a.rating ||
        a.name.localeCompare(b.name)
      );
    });
}
export function RestaurantList({
  filters: f,
  update,
  origin,
  city,
  rows,
  select,
}: {
  filters: Filters;
  update: (next: Filters) => void;
  origin: string;
  city: string;
  rows: Entry[];
  select: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const matches = filterRestaurants(rows, f);
  const count = [f.distance, f.rating, f.minutes, f.open].filter(
    Boolean,
  ).length;
  return (
    <>
      <label className="venue-search">
        <Search size={18} />
        <input
          type="search"
          placeholder="Search restaurants or cuisines"
          value={f.search}
          onChange={(e) => update({ ...f, search: e.target.value })}
        />
      </label>
      <div className="venue-controls">
        <select
          aria-label="Sort restaurants"
          value={f.sort}
          onChange={(e) => update({ ...f, sort: e.target.value })}
        >
          <option value="nearest">Nearest first</option>
          <option value="fastest">Fastest delivery</option>
          <option value="rating">Highest rated</option>
          <option value="cuisine">Cuisine A–Z</option>
        </select>
        <select
          aria-label="Cuisine"
          value={f.cuisine}
          onChange={(e) => update({ ...f, cuisine: e.target.value })}
        >
          <option value="">All cuisines</option>
          {[...new Set(rows.map((r) => r.cuisine))].sort().map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button
          className="pill"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <SlidersHorizontal size={15} /> Filters
          {count ? " (" + count + ")" : ""}
        </button>
        {(count > 0 || f.search || f.cuisine || f.sort !== "nearest") && (
          <button className="link" onClick={() => update(defaultFilters)}>
            Reset all
          </button>
        )}
      </div>
      {expanded && (
        <div className="venue-controls extra">
          <select
            aria-label="Maximum distance"
            value={f.distance}
            onChange={(e) => update({ ...f, distance: e.target.value })}
          >
            <option value="">Any distance</option>
            {[2, 5, 10, 15].map((k) => (
              <option key={k} value={k}>
                Within {k} km
              </option>
            ))}
          </select>
          <select
            aria-label="Earliest delivery"
            value={f.minutes}
            onChange={(e) => update({ ...f, minutes: e.target.value })}
          >
            <option value="">Any delivery time</option>
            {[20, 30, 45, 60].map((k) => (
              <option key={k} value={k}>
                Within {k} min
              </option>
            ))}
          </select>
          <select
            aria-label="Minimum rating"
            value={f.rating}
            onChange={(e) => update({ ...f, rating: e.target.value })}
          >
            <option value="">Any rating</option>
            {[3.5, 4, 4.5].map((k) => (
              <option key={k} value={k}>
                ★ {k.toFixed(1)}+
              </option>
            ))}
          </select>
          <label className="inline">
            <input
              type="checkbox"
              checked={f.open}
              onChange={(e) => update({ ...f, open: e.target.checked })}
            />{" "}
            Open now
          </label>
        </div>
      )}
      <small aria-live="polite">
        {matches.length} {matches.length === 1 ? "restaurant" : "restaurants"}{" "}
        in {city} · Straight-line distances from {origin}
      </small>
      <p className="venue-note">
        Illustrative storefronts ·{" "}
        {f.minutes || f.sort === "fastest"
          ? "Delivery times use the fastest matching dish."
          : "Delivery times vary by dish."}
      </p>
      {matches.length === 0 && (
        <p>No matches. Try changing your search, filters or delivery city.</p>
      )}
      <RestaurantGrid matches={matches} select={select} />{" "}
    </>
  );
}

export function RestaurantGrid({
  matches,
  select,
}: {
  matches: Entry[];
  select: (id: string) => void;
}) {
  return (
    <div className="venue-grid">
      {matches.map((r) => (
        <div className="venue-card" key={r.id}>
          <button
            className="venue-open"
            disabled={!r.is_open}
            onClick={() => select(r.id)}
          >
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
          <Favourite id={r.id} name={r.name} />
        </div>
      ))}
    </div>
  );
}
