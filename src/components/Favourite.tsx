"use client";
import { createContext, useContext } from "react";
import { Heart } from "lucide-react";

export const FavouritesContext = createContext<{
  ids: string[];
  busy: boolean;
  toggle: (id: string, on: boolean) => void;
}>({ ids: [], busy: false, toggle: () => {} });
export function Favourite({ id, name }: { id: string; name: string }) {
  const { ids, toggle, busy } = useContext(FavouritesContext);
  const on = ids.includes(id);
  const label = on
    ? "Remove " + name + " from favourites"
    : "Save " + name + " to favourites";
  return (
    <button
      type="button"
      className="heart-toggle"
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={busy}
      onClick={() => toggle(id, !on)}
    >
      <Heart size={17} fill={on ? "currentColor" : "none"} />
    </button>
  );
}
