"use client";
import { useEffect, useState, useRef } from "react";
import {
  Sparkles,
  Heart,
  MessageSquarePlus,
  MapPin,
  ChevronDown,
  ArrowUp,
  ShoppingBag,
  UsersRound,
  Plus,
  Minus,
  Clock3,
  SlidersHorizontal,
  X,
  Volume2,
  VolumeX,
  Leaf,
  Check,
  Flame,
  Utensils,
  History,
  ArrowRight,
  Star,
  Search,
  Soup,
  ShieldCheck,
  RefreshCw,
  Compass,
  Copy,
} from "lucide-react";
import { AccountDialog } from "@/components/AccountDialog";
import { DishPhoto } from "@/components/DishPhoto";
import { Favourite, FavouritesContext } from "@/components/Favourite";
import { DailyBudget } from "@/components/DailyBudget";
import { Trending } from "@/components/Trending";
import { VoiceInput } from "@/components/VoiceInput";
import { Delivery } from "@/components/Delivery";
import { arrivalTime } from "@/commerce/arrival";
import { Bowl } from "@/components/Bowl";

import { CityPicker } from "@/components/CityPicker";
import {
  RestaurantGrid,
  RestaurantList,
  defaultFilters,
} from "@/components/RestaurantList";
import { locateCity, cities } from "@/commerce/cities";

const initial = {
  city: "",
  address: "",
  diet: "veg",
  allergens: [],
};
const diets: any = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};
const categories = [
  "All",
  "South Indian",
  "North Indian",
  "Chinese",
  "Street Food",
  "Biryani",
  "Healthy",
  "Seafood",
  "Desserts",
];
async function api(path: string, data?: any, method?: string) {
  const res = await fetch("/api/" + path, {
    method: method || (data ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  const x = await res.json();
  if (!res.ok) throw new Error(x.message);
  return x;
}
let preparing: Promise<any> | undefined;
async function session() {
  return (preparing ??= api("profile").catch(async (e) => {
    if (!/token|expired/i.test(e.message)) throw e;
    return initial;
  }));
}
const label = (s: string) => s.replaceAll("_", " ").toLowerCase();
function Cards({ items, add, menu, busy }: any) {
  return (
    <div className="cards">
      {items.map((d: any) => (
        <article key={d.id}>
          <div className="dish-frame">
            <DishPhoto name={d.name} />
            <Favourite id={d.id} name={d.name} />
            <span>Illustrative</span>
          </div>
          <div className="row">
            <span className={"food " + d.veg_type}>●</span>
            <small>
              <Star size={13} fill="currentColor" /> {d.rating} ·{" "}
              {d.eta_minutes} min
            </small>
          </div>
          <h3>{d.name}</h3>
          <button className="link" onClick={() => menu(d.restaurant_id)}>
            {d.restaurant} ↗
          </button>
          <small>
            {d.veg_type} · Spice {d.spice_level}/5
            {d.jain_friendly ? " · Jain" : ""}
          </small>
          <small>
            {d.allergens.length
              ? "Contains " + d.allergens.map(label).join(", ")
              : "No listed allergens"}
          </small>
          <div className="row">
            <b>₹{d.price}</b>
            <button
              className="add"
              disabled={busy || !!d.unavailable}
              onClick={() => add(d)}
            >
              {d.unavailable || (
                <>
                  Add <Plus size={15} />
                </>
              )}
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
export default function Home() {
  const [p, setP] = useState<any>(initial),
    [form, F] = useState<any>(initial),
    [cart, C] = useState<any>({ items: [], total: 0 }),
    [order, O] = useState<any>(),
    [modal, M] = useState(""),
    [messages, L] = useState<any[]>([]),
    [text, T] = useState(""),
    [busy, B] = useState(false),
    [drawer, D] = useState(false),
    [toast, E] = useState(""),
    [mode, V] = useState(""),
    [minimized, minimize] = useState(false),
    [venueFilters, setVenueFilters] = useState(defaultFilters),
    [directoryError, setDirectoryError] = useState(""),
    [originLabel, setOriginLabel] = useState(""),
    [venues, setVenues] = useState<any[]>([]),
    [restaurant, setRestaurant] = useState<any>(null),
    [loading, setLoading] = useState(false),
    [resume, setResume] = useState(""),
    [list, R] = useState<any[]>([]),
    [category, K] = useState("All"),
    [query, Q] = useState(""),
    [cap, A] = useState(""),
    [eta, H] = useState(""),
    [savedList, setSavedList] = useState<any>(null),
    [savedTab, setSavedTab] = useState("dishes"),
    [receiptId, setReceiptId] = useState(""),
    [history, Y] = useState<any[]>([]),
    [link, I] = useState(""),
    [dictating, setDictating] = useState(false),
    [fastVoice, setFastVoice] = useState(false),
    [voiceLanguage, setLanguage] = useState("english"),
    [pick, setPick] = useState<any>(null),
    [voice, S] = useState(false),
    [shared, J] = useState(false),
    [ready, U] = useState(false),
    [period, P] = useState("today");
  const [reason, setReason] = useState("");
  useEffect(() => {
    let current = true;
    setPick(null);
    if (ready && p.city)
      api("weather")
        .then((x) => {
          if (current) setPick(x.pick);
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [ready, p.city]);
  const revealBudget = useRef(false);
  const pendingBudget = useRef<number | null>(null);
  useEffect(() => {
    if (!p.city || !cart.daily_limit) return;
    const ms = 86400000 - ((Date.now() + 330 * 60000) % 86400000);
    const timer = window.setTimeout(() => refresh().catch(err), ms + 100);
    return () => window.clearTimeout(timer);
  }, [p.city, cart.daily_limit]);
  const requestId = useRef(0);
  const latestReply = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null),
    composer = useRef<HTMLInputElement>(null);
  const err = (e: any) => E(e.message || String(e));
  async function refresh() {
    C((await api("cart")).cart);
  }
  useEffect(() => {
    let off = false;
    session()
      .then(async (a) => {
        if (off) return;
        setP(a);
        F(a);
        if (a.city) await refresh();
        U(true);
        const code = location.hash.slice(1);
        if (code) {
          I(location.href);
          if (a.email) M("group");
          else {
            setReason("group");
            M("login");
          }
        }
        const hour = Number(
          new Date().toLocaleString("en-GB", {
            hour: "2-digit",
            hourCycle: "h23",
            timeZone: "Asia/Kolkata",
          }),
        );
        P(
          hour < 11
            ? "breakfast"
            : hour < 16
              ? "lunch"
              : hour < 19
                ? "a snack"
                : "dinner",
        );
        if (!a.city) return;
        const orders = await api("orders");
        O(orders.orders[0]);
        if (
          orders.orders[0] &&
          !["DELIVERED", "CANCELLED"].includes(orders.orders[0].status)
        )
          setReceiptId(orders.orders[0].order_id);
      })
      .catch(err);
    return () => {
      off = true;
    };
  }, []);
  useEffect(() => {
    if (
      !ready ||
      (!cart.group &&
        (!order || ["DELIVERED", "CANCELLED"].includes(order.status)))
    )
      return;
    const events = new EventSource("/api/events");
    events.onmessage = (e) => {
      const x = JSON.parse(e.data);
      C(x.cart);
      O(x.order);
    };
    const timer = setInterval(() => {
      if (events.readyState !== 1) {
        refresh().catch(err);
        api("orders")
          .then((r) => O(r.orders[0]))
          .catch(err);
      }
    }, 7000);
    return () => {
      clearInterval(timer);
      events.close();
    };
  }, [ready, cart.group, order?.order_id, order?.status]);
  useEffect(() => {
    if (
      !messages.length &&
      (!order || ["DELIVERED", "CANCELLED"].includes(order.status))
    ) {
      bottom.current?.parentElement?.scrollTo({ top: 0 });
      return;
    }
    if (messages.at(-1)?.dishes?.length)
      latestReply.current?.scrollIntoView({ block: "start" });
    else bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, order?.order_id, minimized]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => E(""), 5000);
      return () => clearTimeout(id);
    }
  }, [toast]);
  async function authenticate(path: string, data: any) {
    const result = await api("auth/" + path, data);
    preparing = undefined;
    const [account, loaded, purchases] = await Promise.all([
      session(),
      api("cart"),
      api("orders"),
    ]);
    setFastVoice(false);
    setP(account);
    F(account);
    C(loaded.cart);
    O(purchases.orders[0]);
    L([]);
    setReceiptId("");
    M("");
    D(false);
    if (result.notice) {
      E(result.notice);
      return;
    }
    if (reason === "group") {
      M("group");
      return;
    }
    if (reason === "checkout" && loaded.cart.items.length && loaded.cart.host) {
      send("preview", true);
    } else E(path === "signup" ? "Account created." : "You're logged in.");
  }
  function open(m: string, why = "") {
    if (m === "profile" && !p.city) return askCity("profile");
    if (!p.email && ["group", "history"].includes(m)) {
      why = m;
      m = "login";
    }
    setReason(why);
    F(p);
    M(m);
    D(false);
  }
  async function work(fn: () => Promise<any>) {
    if (busy) return;
    B(true);
    try {
      await fn();
    } catch (e) {
      err(e);
    } finally {
      B(false);
    }
  }
  function send(raw: string, afterAuth = false) {
    if (dictating || !raw.trim() || busy || !ready) return;
    if (!p.city && !afterAuth) {
      T(raw);
      return askCity("chat");
    }
    setReceiptId("");
    minimize(false);
    T("");
    D(false);
    M("");
    const trace: string[] = [];
    const start = afterAuth
      ? [{ user: "Review my cart" }]
      : [...messages, { user: raw }];
    L([...start, { tools: trace }]);
    work(async () => {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: raw }),
      });
      if (!res.ok) throw Error((await res.json()).message);
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "",
        msg: any = { tools: trace, message: "" };
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          const item = JSON.parse(line);
          if (item.tool) trace.push(item.tool);
          else if (item.trace) (msg.metrics ??= []).push(item);
          else if (item.delta) msg.message += item.delta;
          else {
            Object.assign(msg, item);
            if (item.provider !== "Rules") V(item.provider);
            if (item.order) {
              O(item.order);
              setReceiptId(item.order.order_id);
              if (item.kind === "ordered") C({ ...cart, items: [], total: 0 });
            }
          }
          L([...start, { ...msg }]);
        }
      }
      if (msg.code === "LOGIN_REQUIRED") {
        await refresh();
        open("login", "checkout");
        return;
      }
      if (voice && window.speechSynthesis) {
        const speech = new SpeechSynthesisUtterance(msg.message);
        speech.lang =
          msg.hindi || voiceLanguage === "hindi" ? "hi-IN" : "en-IN";
        window.speechSynthesis.speak(speech);
      }
      await refresh();
    });
  }
  function change(d: any, amount?: number) {
    work(async () => {
      const result = await api("cart/items", {
        dish_id: d.id,
        quantity: amount || d.requestQuantity || 1,
        operation: amount == null ? "add" : amount === 0 ? "remove" : "set",
        shared: amount == null ? shared : undefined,
        ...d.rules,
        operation_id: crypto.randomUUID(),
      });
      C(result.cart);
      if (amount == null) E(d.name + " added");
      M("");
      J(false);
    });
  }
  function closeModal() {
    pendingBudget.current = null;
    setResume("");
    M("");
  }
  function askCity(next = "") {
    if (!ready || busy) return;
    D(false);
    setResume(next);
    M("city");
  }
  function chooseCity(city: string, lat?: number, lng?: number) {
    work(async () => {
      const data = {
        city,
        lat: lat ?? null,
        lng: lng ?? null,
        ...(city !== p.city ? { address: "" } : {}),
      };
      if (!p.city) {
        await api("auth/guest", { ...initial, city, lat, lng });
        if (pendingBudget.current != null) {
          await api("budget/today", { amount: pendingBudget.current });
          revealBudget.current = true;
          pendingBudget.current = null;
        }
      } else {
        await api("profile", data, "PATCH");
      }
      preparing = undefined;
      const account = await session();
      setP(account);
      F(account);
      L([]);
      setReceiptId("");
      Q("");
      A("");
      H("");
      K("All");
      M("");
      await refresh();
    });
  }
  useEffect(() => {
    if (!resume || !p.city || modal || busy) return;
    setResume("");
    if (resume === "favourites") showSaved();
    if (resume === "chat") send(text);
    if (resume === "profile") open("profile");
    if (resume === "venues") directory();
    if (resume === "browse") browse("All", "", "");
  }, [p.city, modal, busy, resume]);
  function directory() {
    if (!p.city) return askCity("venues");
    ++requestId.current;
    D(false);
    setRestaurant(null);
    setLoading(false);
    M(minimized ? "" : "venues");
  }
  const showDirectory = minimized || modal === "venues";
  useEffect(() => {
    setVenueFilters(defaultFilters);
  }, [p.city]);
  useEffect(() => {
    if (!showDirectory || !p.city) return;
    let active = true;
    setOriginLabel("");
    setDirectoryError("");
    api("restaurants/directory")
      .then((x) => {
        if (active) {
          setVenues(x.restaurants);
          setOriginLabel(x.origin);
        }
      })
      .catch((e) => {
        if (active)
          setDirectoryError(e.message || "Unable to load restaurants.");
      });
    return () => {
      active = false;
    };
  }, [showDirectory, p, cart.group]);
  function minimizeGenie() {
    minimize(true);
    M("");
    D(false);
  }
  async function browse(cat = "All", rid = "", q = "", reset = true) {
    if (!p.city) return askCity("browse");
    const id = ++requestId.current;
    K(cat);
    Q(q);
    if (reset) {
      A("");
      H("");
    }
    M("browse");
    D(false);
    R([]);
    setRestaurant(null);
    setLoading(true);
    try {
      const terms = new URLSearchParams();
      if (cat !== "All") terms.set("cuisine", cat);
      if (q.trim()) terms.set("query", q.trim());
      if (!reset && cap) terms.set("max_price", cap);
      if (!reset && eta) terms.set("max_eta_minutes", eta);
      const x = await api(
        (rid ? "restaurants/" + rid + "/menu" : "restaurants") + "?" + terms,
      );
      if (id !== requestId.current) return;
      setRestaurant(x.restaurant ?? null);
      R(x.dishes || x.restaurants.flatMap((r: any) => r.dishes));
    } catch (e) {
      err(e);
      M("");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }
  const showSaved = () => {
    if (!p.city) return askCity("favourites");
    work(async () => {
      const list = await api("favourites");
      setSavedList(list);
      setSavedTab(
        list.dishes.length || !list.restaurants.length
          ? "dishes"
          : "restaurants",
      );
      open("favourites");
    });
  };
  function toggleSaved(id: string, saved: boolean) {
    work(async () => {
      const x = await api("favourites", { id, saved });
      preparing = undefined;
      setP((prev: any) => ({ ...prev, saved: x.saved }));
      if (!saved)
        setSavedList(
          (prev: any) =>
            prev && {
              ...prev,
              dishes: prev.dishes.filter((d: any) => d.id !== id),
              restaurants: prev.restaurants.filter((r: any) => r.id !== id),
            },
        );
      E(saved ? "Saved to favourites" : "Removed from favourites");
    });
  }
  function newChat() {
    work(async () => {
      if (p.city) await api("chat/reset", {});
      L([]);
      setReceiptId("");
      T("");
      V("");
      minimize(false);
      D(false);
      M("");
    });
  }
  const historyOpen = () =>
    work(async () => {
      Y((await api("orders")).orders);
      open("history");
    });
  const group = (action: string) =>
    work(async () => {
      const x = await api("group", { action, invite: link.split("#").pop() });
      if (x.invite) I(location.origin + "/#" + x.invite);
      else {
        I("");
        window.history.replaceState(null, "", "/");
        M("");
      }
      await refresh();
    });
  const menu = (rid: string) => browse("All", rid, "");
  const left = Math.max(0, (cart.budget ?? 0) - cart.total);
  const chooseBudget = (amount: number | null) => {
    if (!p.city) {
      pendingBudget.current = amount;
      return askCity();
    }
    work(async () => {
      const { cart: next } = await api("budget/today", { amount });
      preparing = undefined;
      revealBudget.current = amount != null;
      C(next);
      if (modal === "daily") {
        M("");
        D(false);
        if (
          messages.length ||
          (order && !["DELIVERED", "CANCELLED"].includes(order.status))
        )
          await browse();
      }
    });
  };
  useEffect(() => {
    if (busy || !revealBudget.current) return;
    revealBudget.current = false;
    if (!modal)
      document
        .querySelector(".intro .today-food, .explore-content .today-food")
        ?.scrollIntoView({ block: "start" });
  }, [busy, modal, cart.daily_limit]);
  const budgetPanel =
    cart.group && !cart.host ? (
      <small>Group checkout uses the host’s budget.</small>
    ) : (
      <DailyBudget
        limit={cart.daily_limit}
        left={left}
        busy={busy || !ready}
        choose={chooseBudget}
        browse={() => browse()}
      />
    );
  const picks =
    ready && p.city && !shared ? (
      <Trending
        key={JSON.stringify([
          p,
          cart.items,
          cart.group,
          cart.member_count,
          cart.daily_limit,
          cart.budget,
          order?.status,
        ])}
        busy={busy}
        add={(d) => change(d)}
        menu={menu}
      />
    ) : null;
  const venueList = directoryError ? (
    <p role="alert">{directoryError}</p>
  ) : !originLabel ? (
    <p role="status">Loading restaurants…</p>
  ) : (
    <RestaurantList
      filters={venueFilters}
      update={setVenueFilters}
      origin={originLabel}
      city={p.city}
      rows={venues}
      select={menu}
    />
  );
  const totalCount = cart.items.reduce(
    (v: number, x: any) => v + x.quantity,
    0,
  );

  const options = ["preview", "budget", "second"];
  const suggestion =
    period === "breakfast"
      ? "Dosa for breakfast"
      : period === "a snack"
        ? "Street food for a snack"
        : period === "lunch"
          ? "A light lunch"
          : "North Indian dinner";
  return (
    <FavouritesContext.Provider
      value={{ ids: p.saved ?? [], busy, toggle: toggleSaved }}
    >
      <header>
        <div className="bar">
          <button className="brand" disabled={busy} onClick={newChat}>
            <span>
              <Soup />
            </span>
            twiggy
          </button>
          <button
            className="location"
            disabled={!ready || busy}
            onClick={() => askCity()}
          >
            <MapPin size={17} />
            {p.city || "Set city"}
            <ChevronDown size={15} />
          </button>
          <div className="spacer" />
          <button
            className="nav saved-nav"
            disabled={busy || !ready}
            aria-label="Favourites"
            onClick={showSaved}
          >
            <Heart fill={p.saved?.length ? "currentColor" : "none"} />
            <span>Favourites</span>
          </button>
          <button
            aria-label="Group order"
            className="nav"
            onClick={() => open("group")}
          >
            <UsersRound /> <span>Group order</span>
          </button>
          {p.email ? (
            <>
              <button aria-label="Orders" className="nav" onClick={historyOpen}>
                <History />
                <span>Orders</span>
              </button>
              <button
                className="avatar"
                aria-label="Profile"
                onClick={() => open("profile")}
              >
                {p.email[0].toUpperCase()}
              </button>
            </>
          ) : (
            <div className="entry-actions">
              <button
                className="entry-login"
                disabled={!ready}
                onClick={() => open("login")}
              >
                Log in
              </button>
              <button
                className="entry-signup"
                disabled={!ready}
                onClick={() => open("signup")}
              >
                Sign up
              </button>
            </div>
          )}{" "}
        </div>
      </header>
      <main>
        {minimized ? (
          <section className="explore-page">
            <div className="row explore-head">
              <h2>
                {p.city ? "Restaurants in " + p.city : "Explore restaurants"}
              </h2>
              <button
                className="pill active"
                onClick={() => minimize(false)}
                aria-label="Restore Genie"
              >
                <Sparkles size={16} /> Genie
              </button>
            </div>
            <div className="explore-content">
              {p.city ? (
                <>
                  <div className="row">
                    <button className="link" onClick={() => askCity()}>
                      <MapPin size={16} />
                      {p.city}
                      <ChevronDown size={14} />
                    </button>
                    <button className="pill" onClick={() => browse()}>
                      <Utensils size={16} /> Browse dishes
                    </button>
                  </div>
                  {budgetPanel}
                  {picks}
                  {venueList}
                </>
              ) : (
                <CityPicker current="" busy={busy} choose={chooseCity} />
              )}
            </div>
          </section>
        ) : (
          <section className="chat">
            <div className="chathead row">
              <div className="inline">
                <div className="genie">
                  <Sparkles size={23} />
                </div>
                <div>
                  <strong>Genie</strong>
                  <small>
                    <i />
                    {mode || "Food assistant"}
                  </small>
                </div>
              </div>
              <div className="inline">
                <button
                  className="plain"
                  aria-label="Read replies aloud"
                  onClick={() => {
                    S(!voice);
                    if (voice) window.speechSynthesis?.cancel();
                  }}
                >
                  {voice ? <Volume2 /> : <VolumeX />}
                </button>
                <button className="pill" disabled={!ready} onClick={directory}>
                  <Compass size={17} /> Restaurants
                </button>
                <button
                  className="plain"
                  disabled={!ready || busy}
                  aria-label="Minimize Genie"
                  title="Minimize Genie and explore restaurants"
                  onClick={minimizeGenie}
                >
                  <Minus size={20} />
                </button>
              </div>
            </div>
            <div className="thread">
              {!messages.length &&
                (!order ||
                  ["DELIVERED", "CANCELLED"].includes(order.status)) && (
                  <div className="intro">
                    <div className="hero">
                      <Bowl />
                      <div className="eyebrow">
                        {p.city
                          ? p.city.toUpperCase() +
                            " · " +
                            (period === "a snack"
                              ? "SNACK TIME"
                              : period.toUpperCase())
                          : "YOUR PERSONAL FOOD GENIE"}
                      </div>
                      <h1>
                        What are you
                        <br />
                        craving<span> today?</span>
                      </h1>
                      <p>
                        {p.city ? (
                          <>
                            {diets[p.diet]} picks in {p.city}
                            <br />
                            {p.saved?.length
                              ? "Inspired by your favourites."
                              : "Tell me what you’re in the mood for."}
                          </>
                        ) : (
                          <>
                            Tell me your mood, budget or dietary needs.
                            <br />
                            I’ll find a meal that fits.
                          </>
                        )}
                      </p>
                    </div>
                    {budgetPanel}
                    {picks}
                    <div className="row">
                      <h2>Try asking</h2>
                      <button className="link" onClick={() => open("profile")}>
                        <SlidersHorizontal size={15} /> Preferences
                      </button>
                    </div>
                    <div className="row">
                      {pick && (
                        <small>
                          {pick.temperature}°C {pick.rain ? "· Rain" : ""} ·{" "}
                          <a
                            href="https://open-meteo.com/"
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open-Meteo
                          </a>
                        </small>
                      )}
                    </div>
                    <div className="ideas">
                      {[
                        [<Flame />, "Something spicy under ₹300"],
                        [<Clock3 />, "Veg food in 30 minutes"],
                        [<Utensils />, pick?.idea ?? suggestion],
                        [<RefreshCw />, "My usual"],
                      ].map(([icon, title], i) => (
                        <button
                          key={i}
                          disabled={!ready}
                          onClick={() => send(String(title))}
                        >
                          <span>{icon}</span>
                          {title}
                          <ArrowRight size={17} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              {messages.map((m, i) =>
                m.user ? (
                  <div key={i} className="user">
                    {m.user}
                  </div>
                ) : (
                  <div
                    key={i}
                    ref={i === messages.length - 1 ? latestReply : null}
                    className="reply"
                  >
                    <div className="genie-tag">
                      <Sparkles size={14} /> Genie
                    </div>
                    {m.tools?.length > 0 && (
                      <details>
                        <summary>
                          {m.tools.length} tool call
                          {m.tools.length === 1 ? "" : "s"}{" "}
                          {m.provider && " · " + m.provider}
                        </summary>
                        {m.tools.map((t: string, k: number) => (
                          <small key={k}>
                            ↳ {label(t)}{" "}
                            {m.metrics?.[k] && (
                              <>
                                {" "}
                                ·{" "}
                                {m.metrics[k].failed
                                  ? "Stopped"
                                  : m.metrics[k].count != null
                                    ? m.metrics[k].count + " results"
                                    : "OK"}{" "}
                                · {m.metrics[k].ms} ms
                              </>
                            )}
                          </small>
                        ))}
                      </details>
                    )}
                    {m.message ? (
                      <p>{m.message}</p>
                    ) : (
                      <div className="thinking" role="status">
                        Checking your request
                        <span />
                        <span />
                        <span />
                      </div>
                    )}
                    {m.code === "LOGIN_REQUIRED" && !p.email && (
                      <button
                        className="primary"
                        onClick={() => open("login", "checkout")}
                      >
                        Log in or sign up
                      </button>
                    )}
                    {m.usual && i === messages.length - 1 && (
                      <div className="inline">
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => send("yes")}
                        >
                          Yes, add to cart
                        </button>
                        <button
                          className="pill"
                          disabled={busy}
                          onClick={() => send("no")}
                        >
                          No
                        </button>
                      </div>
                    )}
                    {m.dishes && (
                      <Cards
                        items={m.dishes}
                        add={(d: any) => {
                          if (i === messages.length - 1)
                            send(String(m.dishes.indexOf(d) + 1));
                          else E("Please request fresh suggestions.");
                        }}
                        menu={menu}
                        busy={busy}
                      />
                    )}
                    {m.cart && (
                      <div className="bill">
                        {m.cart.items.map((d: any, k: number) => (
                          <div className="row" key={k}>
                            <div className="dish-title">
                              <DishPhoto small name={d.name} />
                              {d.quantity} × {d.name}
                            </div>
                            <b>₹{d.price * d.quantity}</b>
                          </div>
                        ))}
                        <hr />
                        <div className="row">
                          {m.cart.items[0]?.restaurant} · {m.cart.eta_minutes}{" "}
                          min
                          <b>₹{m.cart.total}</b>
                        </div>
                        <small>{m.cart.destination || m.cart.city}</small>
                      </div>
                    )}
                    {options.includes(m.kind) && i === messages.length - 1 && (
                      <div className="inline">
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => send("yes")}
                        >
                          {m.kind === "budget"
                            ? "Yes, allow once"
                            : m.kind === "second"
                              ? "Yes, confirm again"
                              : "Yes, place order"}
                        </button>
                        <button className="pill" onClick={() => send("no")}>
                          No
                        </button>
                      </div>
                    )}
                    {m.provider === "Guided" && (
                      <button className="link" onClick={() => browse()}>
                        Guided ordering · Browse menu →
                      </button>
                    )}
                  </div>
                ),
              )}
              {order &&
                (!["DELIVERED", "CANCELLED"].includes(order.status) ||
                  receiptId === order.order_id) && (
                  <Delivery
                    order={order}
                    busy={busy}
                    cancel={() =>
                      work(async () => {
                        const result = await api(
                          "orders/" + order.order_id + "/cancel",
                          {},
                        );
                        O(result.order);
                        setReceiptId(result.order.order_id);
                      })
                    }
                  />
                )}{" "}
              <div ref={bottom} />
            </div>
            <footer>
              {messages.length > 0 && (
                <div className="chat-actions">
                  <button
                    className="chat-reset"
                    onClick={newChat}
                    disabled={busy}
                  >
                    <MessageSquarePlus size={15} /> New chat
                  </button>
                  <button
                    className="chat-reset"
                    aria-label="View saved dishes"
                    disabled={busy}
                    onClick={showSaved}
                  >
                    <Heart size={14} /> Favourites
                  </button>
                </div>
              )}
              <form
                className="compose"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(text);
                }}
              >
                <input
                  ref={composer}
                  value={text}
                  onChange={(e) => T(e.target.value)}
                  placeholder="Ask Genie for anything delicious…"
                  maxLength={800}
                />
                <VoiceInput
                  language={voiceLanguage}
                  onActive={setDictating}
                  fast={fastVoice && !!p.city}
                  disabled={busy || !ready}
                  focus={() => composer.current?.focus()}
                  onText={(transcript) =>
                    T((previous) =>
                      (
                        previous.trimEnd() +
                        (previous.trim() ? " " : "") +
                        transcript
                      ).slice(0, 800),
                    )
                  }
                />
                <button
                  className="submit"
                  aria-label="Send"
                  disabled={dictating || !ready || busy || !text.trim()}
                >
                  <ArrowUp />
                </button>
              </form>
              <div className="dictation-settings">
                <select
                  aria-label="Voice language"
                  disabled={dictating}
                  value={voiceLanguage}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  <option value="english">English</option>
                  <option value="hindi">हिन्दी</option>
                </select>
                {p.city ? (
                  <label>
                    <input
                      type="checkbox"
                      disabled={dictating}
                      checked={fastVoice}
                      onChange={(e) => setFastVoice(e.target.checked)}
                    />{" "}
                    Fast voice · Send audio to Groq
                  </label>
                ) : (
                  <button
                    className="link"
                    type="button"
                    disabled={dictating}
                    onClick={() => askCity()}
                  >
                    Set city for fast voice
                  </button>
                )}
              </div>
              <small className="foot">
                Genie asks before ordering · Simulated delivery
              </small>
            </footer>
          </section>
        )}
        {drawer && <div className="shade" onClick={() => D(false)} />}
        <aside className={drawer ? "visible" : ""}>
          <div className="row">
            <h2>
              <ShoppingBag size={21} /> Your cart{" "}
              {totalCount > 0 && "(" + totalCount + ")"}
            </h2>
            <button className="mobile" onClick={() => D(false)}>
              <X />
            </button>
          </div>
          <button className="prefs" onClick={() => open("profile")}>
            <Leaf size={16} />
            {diets[p.diet]} · Preferences <ChevronDown size={15} />
          </button>
          {(!cart.group || cart.host) && (
            <button className="link cart-budget" onClick={() => open("daily")}>
              {cart.daily_limit != null
                ? "₹" + left + " left of ₹" + cart.daily_limit + " today · Edit"
                : "Set today’s food budget"}
            </button>
          )}
          {p.allergens.length > 0 && (
            <small>Avoiding {p.allergens.map(label).join(", ")}</small>
          )}
          {cart.group && (
            <>
              <button className="link" onClick={() => open("group")}>
                Group · {cart.member_count} people ·{" "}
                {cart.host ? "Host" : "Member"}
              </button>
              <label>
                <input
                  type="checkbox"
                  checked={shared}
                  onChange={(e) => J(e.target.checked)}
                />{" "}
                Share next menu item with everyone
              </label>
            </>
          )}
          {!cart.items.length ? (
            <div className="empty">
              <div>
                <ShoppingBag strokeWidth={1.4} size={38} />
                <Sparkles size={18} />
              </div>
              <h3>Your cart is empty</h3>
              <p>
                Ask Genie for ideas or explore
                <br />
                restaurants near you.
              </p>
              <button
                className="pill"
                disabled={!ready}
                onClick={() => browse()}
              >
                Browse menus <ArrowRight size={15} />
              </button>
            </div>
          ) : (
            <>
              <h3>{cart.items[0].restaurant}</h3>
              <div className="lines">
                {cart.items.map((d: any, i: number) => (
                  <div className="line" key={i}>
                    <div className="row">
                      <div className="dish-title">
                        <DishPhoto small name={d.name} />
                        <strong>{d.name}</strong>
                      </div>
                      <b>₹{d.price * d.quantity}</b>
                    </div>
                    <div className="row">
                      <small>
                        {d.shared
                          ? "Shared"
                          : d.mine
                            ? "You"
                            : "Member " + d.member}
                      </small>
                      {d.mine ? (
                        <div className="step">
                          <button
                            disabled={busy}
                            onClick={() => change(d, d.quantity - 1)}
                          >
                            <Minus size={14} />
                          </button>
                          {d.quantity}
                          <button
                            disabled={busy}
                            onClick={() => change(d, d.quantity + 1)}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      ) : (
                        "× " + d.quantity
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="row">
                <b>Total</b>
                <b>₹{cart.total}</b>
              </div>
              <small>Estimated delivery · {cart.eta_minutes} min</small>
              {cart.over_budget && (
                <small className="warning">
                  One-time budget approval required
                </small>
              )}
              <button
                className="primary"
                disabled={!cart.host || busy}
                onClick={() =>
                  p.email ? send("preview") : open("login", "checkout")
                }
              >
                {cart.host
                  ? p.email
                    ? "Review cart"
                    : "Log in to check out"
                  : "Waiting for host"}{" "}
                <ArrowRight size={18} />
              </button>
            </>
          )}
          <div className="safety">
            <ShieldCheck size={19} /> Diet and allergen checks are on
          </div>
        </aside>
      </main>
      <button className="mobile cartbar" onClick={() => D(true)}>
        <ShoppingBag size={18} /> Your cart ({totalCount}) · ₹{cart.total}
      </button>
      {modal === "login" || modal === "signup" ? (
        <AccountDialog
          initial={modal}
          profile={p}
          cart={cart}
          reason={reason}
          close={() => M("")}
          authenticate={authenticate}
        />
      ) : (
        modal && (
          <div
            className="overlay"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !busy) closeModal();
            }}
          >
            <section role="dialog" className={"modal " + modal}>
              <div className="row">
                <h2>
                  {
                    (
                      {
                        daily: "Today’s budget",
                        profile: "Your preferences",
                        signup: "Create account",
                        login: "Welcome back",
                        history: "Your orders",
                        favourites: "Favourites in " + p.city,
                        group: "Group order",
                        city: "Where should we deliver?",
                        venues: "Restaurants in " + p.city,
                        browse: restaurant?.name || "Explore menus",
                      } as any
                    )[modal]
                  }
                </h2>
                {modal === "venues" && !minimized && (
                  <button
                    style={{ marginLeft: "auto" }}
                    className="plain"
                    title="Expand restaurant browser"
                    aria-label="Expand restaurants"
                    onClick={minimizeGenie}
                  >
                    <Compass size={19} />
                  </button>
                )}
                <button aria-label="Close" disabled={busy} onClick={closeModal}>
                  <X />
                </button>
              </div>
              {modal === "daily" ? (
                budgetPanel
              ) : modal === "favourites" && savedList ? (
                <>
                  <div className="inline saved-tabs">
                    {["dishes", "restaurants"].map((tab) => (
                      <button
                        key={tab}
                        className={"pill " + (savedTab === tab ? "active" : "")}
                        aria-pressed={savedTab === tab}
                        onClick={() => setSavedTab(tab)}
                      >
                        {tab === "dishes" ? "Dishes" : "Restaurants"} ·{" "}
                        {savedList[tab].length}
                      </button>
                    ))}
                  </div>
                  {!p.email && (
                    <small>
                      Saved for this guest session. Sign in to keep favourites
                      across devices.
                    </small>
                  )}
                  {!savedList[savedTab].length ? (
                    <div className="saved-empty">
                      <Heart size={32} />
                      <h3>No saved {savedTab} here yet</h3>
                      <p>Tap the heart on a card to save it for later.</p>
                      <button
                        className="primary"
                        onClick={() =>
                          savedTab === "dishes" ? browse() : directory()
                        }
                      >
                        Explore {savedTab}
                      </button>
                    </div>
                  ) : savedTab === "dishes" ? (
                    <Cards
                      items={savedList.dishes}
                      add={change}
                      menu={menu}
                      busy={busy}
                    />
                  ) : (
                    <RestaurantGrid
                      matches={savedList.restaurants}
                      select={menu}
                    />
                  )}
                </>
              ) : modal === "city" ? (
                <CityPicker current={p.city} busy={busy} choose={chooseCity} />
              ) : modal === "venues" || modal === "browse" ? (
                <>
                  <div className="inline menu-tabs">
                    <button
                      className={
                        "pill " +
                        (modal === "venues" || restaurant ? "active" : "")
                      }
                      onClick={directory}
                    >
                      {restaurant ? "← Restaurants" : "Restaurants"}
                    </button>
                    <button
                      className={
                        "pill " +
                        (modal === "browse" && !restaurant ? "active" : "")
                      }
                      onClick={() => browse()}
                    >
                      Dishes
                    </button>
                    <button
                      className="link"
                      onClick={() =>
                        askCity(
                          modal === "venues" || restaurant
                            ? "venues"
                            : "browse",
                        )
                      }
                    >
                      <MapPin size={15} />
                      {p.city}
                    </button>
                  </div>
                  {loading ? (
                    <p role="status">Loading…</p>
                  ) : modal === "venues" ? (
                    venueList
                  ) : (
                    <>
                      {restaurant && (
                        <small>
                          {restaurant.cuisine} · ★ {restaurant.rating} ·{" "}
                          {restaurant.open_hours}
                        </small>
                      )}
                      <form
                        className="filters"
                        onSubmit={(e) => {
                          e.preventDefault();
                          browse(category, restaurant?.id, query, false);
                        }}
                      >
                        <input
                          placeholder={
                            restaurant
                              ? "Search this menu"
                              : "Search dish or restaurant"
                          }
                          value={query}
                          onChange={(e) => Q(e.target.value)}
                        />
                        <input
                          type="number"
                          placeholder="Max ₹"
                          min={1}
                          value={cap}
                          onChange={(e) => A(e.target.value)}
                        />
                        <input
                          type="number"
                          placeholder="Mins"
                          min={1}
                          value={eta}
                          onChange={(e) => H(e.target.value)}
                        />
                        <button className="primary" aria-label="Search menu">
                          <Search size={18} />
                        </button>
                      </form>
                      {!restaurant && (
                        <div className="categories">
                          {categories.map((c) => (
                            <button
                              className={
                                "pill " + (category === c ? "active" : "")
                              }
                              key={c}
                              onClick={() => {
                                Q("");
                                browse(c, "", "", false);
                              }}
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                      )}
                      <Cards
                        items={list}
                        menu={menu}
                        add={change}
                        busy={busy}
                      />
                      {!list.length && (
                        <p>
                          No dishes match your preferences and filters.
                          {cart.daily_limit != null &&
                            " ₹" +
                              left +
                              " left today. Adjust your budget to see more."}
                        </p>
                      )}
                    </>
                  )}
                </>
              ) : modal === "history" ? (
                <>
                  {!history.length && <p>No orders yet.</p>}
                  {history.map((o) => (
                    <div className="bill" key={o.order_id}>
                      <div className="row">
                        <b>{label(o.status)}</b>₹{o.receipt.total}
                      </div>
                      {o.receipt.items
                        .map((d: any) => d.quantity + " × " + d.name)
                        .join(", ")}
                      <small>{new Date(o.created).toLocaleString()}</small>
                      {o.estimated_delivery_at &&
                        !["DELIVERED", "CANCELLED"].includes(o.status) && (
                          <strong>
                            Estimated arrival ·{" "}
                            {arrivalTime(o.estimated_delivery_at)} IST
                          </strong>
                        )}
                    </div>
                  ))}
                  <button className="primary" onClick={() => send("my usual")}>
                    Find my usual
                  </button>
                  <button
                    className="link"
                    onClick={async () => {
                      if (
                        !window.confirm(
                          "Start fresh for My usual? Your receipts will stay in history.",
                        )
                      )
                        return;
                      try {
                        await api("memory/reset", {});
                        preparing = undefined;
                        setP(await session());
                        L([]);
                        setReceiptId("");
                        M("");
                        E("Genie will only use new orders for My usual.");
                      } catch (e) {
                        err(e);
                      }
                    }}
                  >
                    Reset order memory
                  </button>
                </>
              ) : modal === "group" ? (
                <>
                  <p>
                    One restaurant, personal carts and one host checkout.
                    Everyone must choose the same city.
                  </p>
                  {cart.group &&
                    cart.participants?.map((x: any) => (
                      <div key={x.member} className="row">
                        <span>
                          Member {x.member}
                          {x.mine ? " (you)" : ""}
                          {x.host ? " · Host" : ""}
                        </span>
                        <b>₹{x.total}</b>
                      </div>
                    ))}
                  {!cart.group ? (
                    <>
                      {link && (
                        <button
                          className="primary"
                          onClick={() => group("join")}
                        >
                          Join this group
                        </button>
                      )}
                      <button className="pill" onClick={() => group("create")}>
                        Start a group
                      </button>
                    </>
                  ) : (
                    <>
                      {cart.host && link && (
                        <button
                          className="primary"
                          onClick={() =>
                            navigator.clipboard
                              .writeText(link)
                              .then(() => E("Invite copied"))
                              .catch(err)
                          }
                        >
                          <Copy size={16} /> Copy invitation
                        </button>
                      )}
                      {cart.host && (
                        <button
                          className="pill"
                          onClick={() => group("revoke")}
                        >
                          Disable invitations
                        </button>
                      )}
                      <button className="pill" onClick={() => group("leave")}>
                        {cart.host ? "End group" : "Leave group"}
                      </button>
                    </>
                  )}
                </>
              ) : (
                <form
                  className="settings"
                  onSubmit={(e) => {
                    e.preventDefault();
                    work(async () => {
                      const x = await api("profile", form, "PATCH");
                      preparing = undefined;
                      setP({ ...x, email: p.email });
                      L([]);
                      setReceiptId("");
                      M("");
                      await refresh();
                    });
                  }}
                >
                  {modal === "profile" && !p.email && (
                    <div className="inline">
                      <button
                        type="button"
                        className="pill"
                        onClick={() => open("login")}
                      >
                        Log in
                      </button>
                      <button
                        type="button"
                        className="pill"
                        onClick={() => open("signup")}
                      >
                        Sign up
                      </button>
                      <small>Guest session</small>
                    </div>
                  )}
                  <label>
                    Delivery city
                    <select
                      value={form.city}
                      onChange={(e) =>
                        F({
                          ...form,
                          city: e.target.value,
                          address: "",
                          lat: null,
                          lng: null,
                        })
                      }
                    >
                      {Object.keys(cities).map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <input
                    placeholder="Delivery address"
                    value={form.address}
                    onChange={(e) => F({ ...form, address: e.target.value })}
                  />
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      navigator.geolocation
                        ? navigator.geolocation.getCurrentPosition(
                            ({ coords }) => {
                              const city = locateCity(
                                coords.latitude,
                                coords.longitude,
                              );
                              if (!city)
                                return E(
                                  "Outside our delivery areas. Select a city manually.",
                                );
                              F({
                                ...form,
                                city,
                                address: city === form.city ? form.address : "",
                                lat: coords.latitude,
                                lng: coords.longitude,
                              });
                            },
                            () =>
                              E(
                                "Location unavailable. Select a city manually.",
                              ),
                          )
                        : E("Location unavailable. Select a city manually.")
                    }
                  >
                    <MapPin size={16} />
                    {form.lat
                      ? "Using current coordinates"
                      : "Use my location for ETA"}
                  </button>
                  <small>Without coordinates, ETA uses the city centre.</small>
                  <label>
                    Diet
                    <select
                      value={form.diet}
                      onChange={(e) => F({ ...form, diet: e.target.value })}
                    >
                      {Object.keys(diets).map((k) => (
                        <option value={k} key={k}>
                          {diets[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <strong>Avoid allergens</strong>
                  <div className="categories">
                    {[
                      "peanut",
                      "tree_nut",
                      "egg",
                      "dairy",
                      "gluten",
                      "soy",
                      "shellfish",
                    ].map((k) => {
                      const on = form.allergens.includes(k);
                      return (
                        <button
                          type="button"
                          className={"pill " + (on ? "active" : "")}
                          key={k}
                          onClick={() =>
                            F({
                              ...form,
                              allergens: on
                                ? form.allergens.filter((v: string) => v !== k)
                                : [...form.allergens, k],
                            })
                          }
                        >
                          {on && <Check size={13} />}
                          {label(k)}
                        </button>
                      );
                    })}
                  </div>
                  <small>
                    Based on menu labels. Kitchen cross-contact is unknown.
                  </small>
                  <button className="primary" disabled={busy}>
                    Save preferences
                  </button>
                  {modal === "profile" && p.email && (
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        api("auth/logout", {}).then(() => location.reload())
                      }
                    >
                      Sign out · {p.email}
                    </button>
                  )}
                </form>
              )}
            </section>
          </div>
        )
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </FavouritesContext.Provider>
  );
}
