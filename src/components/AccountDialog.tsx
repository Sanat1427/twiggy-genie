import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShoppingBag,
  Soup,
  X,
  ShieldCheck,
  LoaderCircle,
} from "lucide-react";
import { DishPhoto } from "./DishPhoto";

export function AccountDialog({
  initial,
  profile,
  cart,
  reason,
  close,
  authenticate,
}: {
  initial: string;
  profile: any;
  cart: any;
  reason: string;
  close: () => void;
  authenticate: (path: string, details: any) => Promise<void>;
}) {
  const quantity = cart.items.reduce((n: number, x: any) => n + x.quantity, 0);
  const ref = useRef<HTMLDialogElement>(null);
  const [signup, switchMode] = useState(initial === "signup");
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [show, toggle] = useState(false);
  const [error, report] = useState(""),
    [saving, save] = useState(false),
    [city, choose] = useState(profile.city),
    [diet, setDiet] = useState(profile.diet);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog
      .querySelector<HTMLInputElement>("input")
      ?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  function tab(next: boolean) {
    if (next !== signup) {
      switchMode(next);
      setPassword("");
      toggle(false);
      report("");
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!email.trim() || !password || password.length < 8)
      return report(
        "Enter your email and a password of at least 8 characters.",
      );
    save(true);
    report("");
    try {
      const credentials = { email: email.trim(), password };
      await authenticate(
        signup ? "signup" : "login",
        signup
          ? {
              ...profile,
              ...credentials,
              city,
              diet,
              ...(city !== profile.city
                ? { address: "", lat: undefined, lng: undefined }
                : {}),
            }
          : credentials,
      );
    } catch (e: any) {
      report(
        e.message.includes("Already registered")
          ? "This email already has an account. Log in instead."
          : e.message === "Invalid login."
            ? "Email or password is incorrect. Try again."
            : e.message,
      );
      save(false);
    }
  }
  return (
    <dialog
      className="account"
      ref={ref}
      aria-labelledby="account-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
      onClick={(e) => {
        if (!saving && e.target === ref.current) close();
      }}
    >
      <div className="account-body">
        <div className="account-cover">
          <div className="account-logo">
            <Soup size={23} />
            twiggy
          </div>
          <div className="account-plates" aria-hidden="true">
            <DishPhoto name="Pav Bhaji" />
            <DishPhoto name="Veg Dum Biryani" />
            <DishPhoto name="Masala Dosa" />
          </div>
          <button
            className="account-close"
            aria-label="Close"
            type="button"
            disabled={saving}
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        <div className="account-main">
          <h2 id="account-title">
            {signup
              ? "Create your account"
              : reason === "checkout"
                ? "Log in to check out"
                : "Welcome back"}
          </h2>
          <p>
            {reason === "group"
              ? "Sign in to join or host a group order."
              : reason === "checkout"
                ? "You’ll review your order before confirming it."
                : signup
                  ? "Save your preferences and track every order."
                  : "Log in to see your cart, past orders and preferences."}
          </p>
          {cart.items.length > 0 && (
            <div className="account-cart">
              <ShoppingBag size={17} />
              <span>
                {cart.items[0].restaurant} · {quantity}{" "}
                {quantity === 1 ? "item" : "items"}
              </span>
              <b>₹{cart.total}</b>
            </div>
          )}
          <div className="account-tabs">
            {["Log in", "Sign up"].map((name, i) => (
              <button
                key={name}
                disabled={saving}
                type="button"
                aria-pressed={signup === Boolean(i)}
                onClick={() => tab(Boolean(i))}
              >
                {name}
              </button>
            ))}
          </div>
          <form onSubmit={submit}>
            <label>
              Email address
              <span>
                <Mail size={18} />
                <input
                  autoComplete="email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </span>
            </label>
            <label>
              Password
              <span>
                <LockKeyhole size={17} />
                <input
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={
                    signup ? "At least 8 characters" : "Enter your password"
                  }
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  aria-label={show ? "Hide password" : "Show password"}
                  type="button"
                  onClick={() => toggle(!show)}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>
            {signup && (
              <>
                <div className="account-fields">
                  <label>
                    City
                    <select
                      required
                      value={city}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option disabled value="">Choose city</option>
                      {[
                        "Bengaluru",
                        "Mumbai",
                        "Delhi",
                        "Hyderabad",
                        "Chennai",
                        "Pune",
                      ].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Diet
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                    >
                      {Object.entries({
                        veg: "Vegetarian",
                        jain: "Jain",
                        eggetarian: "Eggetarian",
                        nonveg: "Non-veg",
                      }).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <small>
                  Budget ₹{profile.budget} ·{" "}
                  {profile.allergens.length
                    ? "Avoiding " + profile.allergens.join(", ")
                    : "No allergens selected"}
                  . Edit in Preferences.
                </small>
              </>
            )}
            {error && (
              <p className="account-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="primary" disabled={saving}>
              {saving ? (
                <LoaderCircle className="animate-spin" size={19} />
              ) : (
                <>
                  {signup ? "Create account" : "Log in"}
                  {reason === "checkout" ? " & review cart" : ""}
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
          <small className="account-foot">
            <ShieldCheck size={16} />
            We check your saved diet and allergens at checkout.
          </small>
        </div>
      </div>
    </dialog>
  );
}
