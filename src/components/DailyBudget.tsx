"use client";
import { useState } from "react";
import { Wallet, ArrowRight } from "lucide-react";

type Props = {
  limit?: number;
  left?: number;
  busy: boolean;
  choose: (amount: number | null) => void;
  browse: () => void;
};
export function DailyBudget({ limit, left, busy, choose, browse }: Props) {
  const [amount, setAmount] = useState("");
  return (
    <section className="today-food" aria-label="Today's food budget">
      <div className="row">
        <h3>
          <Wallet size={17} />
          What’s your food budget today?
        </h3>
        {limit != null && (
          <button className="link" disabled={busy} onClick={() => choose(null)}>
            Clear
          </button>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          choose(Number(amount));
          setAmount("");
        }}
      >
        {[200, 300, 500, 800].map((value) => (
          <button
            type="button"
            key={value}
            disabled={busy}
            aria-pressed={value === limit}
            onClick={() => {
              setAmount("");
              choose(value);
            }}
          >
            ₹{value}
          </button>
        ))}
        <label>
          ₹
          <input
            aria-label="Custom food budget"
            type="number"
            min="1"
            max="1000000"
            step="1"
            required
            placeholder="Custom"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="apply-budget"
          disabled={busy || !amount}
          aria-label="Apply custom budget"
        >
          <ArrowRight size={16} />
        </button>
      </form>
      <div className="row">
        <small>
          {limit == null
            ? "Optional · No limit set"
            : `₹${left} left of ₹${limit} after orders and cart`}{" "}
          · Resets at midnight IST
        </small>
        {limit != null && (
          <button className="link" disabled={busy} onClick={browse}>
            View dishes
          </button>
        )}
      </div>
    </section>
  );
}
