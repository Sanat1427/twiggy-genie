"use client";
import { useEffect, useState, useRef } from "react";
import {
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Plus,
  Star,
} from "lucide-react";
import type { TrendingFeed } from "@/commerce/trending";
import { Favourite } from "./Favourite";
import { DishPhoto } from "./DishPhoto";

export function Trending({
  busy,
  add,
  menu,
}: {
  busy: boolean;
  add: (d: TrendingFeed["items"][number]) => void;
  menu: (rid: string) => void;
}) {
  const [feed, setFeed] = useState<TrendingFeed>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/trending", { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!controller.signal.aborted) setFeed(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [retry]);
  const hot = feed?.items.some((d) => d.trending);
  const slide = (direction: number) =>
    rail.current?.scrollBy({ left: direction * 202, behavior: "smooth" });
  return (
    <section className="local-picks" aria-label="Local dish picks">
      <div className="row">
        <h2>
          <TrendingUp size={21} />
          {hot && feed
            ? "Trending in " + feed.city
            : feed
              ? "Picked for you in " + feed.city
              : "Local favourites"}
        </h2>
        {feed && feed.items.length > 1 && (
          <div className="inline">
            <button aria-label="Previous dishes" onClick={() => slide(-1)}>
              <ChevronLeft size={17} />
            </button>
            <button aria-label="Next dishes" onClick={() => slide(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </div>
      {failed ? (
        <button
          className="link"
          onClick={() => {
            setFailed(false);
            setRetry((x) => x + 1);
          }}
        >
          Couldn't load dishes · Retry
        </button>
      ) : !feed ? (
        <small role="status">Finding dishes that fit your preferences…</small>
      ) : !feed.items.length ? (
        <small>
          No matching dishes
          {feed.remaining != null ? " within ₹" + feed.remaining : ""}. Try
          adjusting your budget or preferences.
        </small>
      ) : (
        <>
          <small>
            {hot
              ? "Trending this week and personal picks"
              : "Based on your preferences and nearby ratings"}{" "}
            {feed.remaining != null && <>· Up to ₹{feed.remaining} </>}· From{" "}
            {feed.origin}
          </small>
          <div ref={rail} className="local-rail">
            {feed.items.map((d) => (
              <div className="local-dish" key={d.id}>
                <div className="local-photo">
                  <DishPhoto name={d.name} />
                  <Favourite id={d.id} name={d.name} />
                  {(d.trending || d.favourite || d.savedVenue) && (
                    <strong>
                      {d.trending
                        ? "Trending"
                        : d.savedVenue
                          ? "Saved spot"
                          : "Ordered before"}
                    </strong>
                  )}
                  <span>
                    <Star size={12} fill="currentColor" />
                    {d.rating.toFixed(1)}
                  </span>
                </div>
                <h3 title={d.name}>{d.name}</h3>
                <button className="link" onClick={() => menu(d.restaurant_id)}>
                  {d.restaurant}
                </button>
                <small>
                  {d.veg_type === "veg"
                    ? "Veg"
                    : d.veg_type === "egg"
                      ? "Egg"
                      : "Non-veg"}{" "}
                  · {d.km} km · {d.minutes} min
                </small>
                <small title={d.allergens.join(", ")}>
                  {d.allergens.length
                    ? "Contains " + d.allergens.join(", ").replaceAll("_", " ")
                    : "No allergens listed"}
                </small>
                <div className="row">
                  <b>₹{d.price}</b>
                  <button
                    className="add"
                    aria-label={"Add " + d.name}
                    disabled={busy}
                    onClick={() => add(d)}
                  >
                    Add <Plus size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
