import { useState } from "react";
import { Search, Star, ArrowRight, Store } from "lucide-react";
import type { Venue } from "@/commerce/core";

type Entry = Pick<
  Venue,
  "id" | "name" | "cuisine" | "rating" | "is_open" | "open_hours"
>;
export function RestaurantList({
  city,
  rows,
  select,
}: {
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
        in {city}
      </small>
      {matches.length === 0 && (
        <p>Try a different name or cuisine, or change your delivery city.</p>
      )}
      <div className="venue-grid">
        {matches.map((r) => (
          <button key={r.id} disabled={!r.is_open} onClick={() => select(r.id)}>
            <span className="venue-icon">
              <Store size={21} />
            </span>
            <span>
              <strong>{r.name}</strong>
              <small>
                {r.cuisine} · <Star size={12} fill="currentColor" />
                {r.rating}
              </small>
            </span>
            {r.is_open ? <ArrowRight size={18} /> : <span>Closed</span>}
          </button>
        ))}
      </div>
    </>
  );
}
