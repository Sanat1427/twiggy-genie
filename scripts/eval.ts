import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const root = process.env.BASE_URL || "http://127.0.0.1:3000";
const read = (name: string) => JSON.parse(readFileSync(name + ".json", "utf8"));
const rows = read("intents"),
  results: any[] = [];
async function evaluate(row: any) {
  const started = performance.now(),
    e = row.expect,
    p = row.profile;
  const result: any = {
    id: row.id,
    success: false,
    violations: [],
    calls: 0,
    tokens: 0,
    providers: [],
    attempts: [],
    turns: [],
    elapsed: 0,
  };
  try {
    const headers: any = { "content-type": "application/json" };
    async function post(path: string, body: any) {
      const r = await fetch(root + "/api/" + path, {
        headers,
        method: "POST",
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error("HTTP " + r.status);
      return r;
    }
    headers.authorization =
      "Bearer " + (await (await post("eval/token", p)).json()).token;
    let approved = false;
    async function turn(text: string) {
      const events = (await (await post("chat", { text })).text())
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
      result.calls += events.filter((x) => x.tool).length;
      const x = events.at(-1);
      result.tokens += x.tokens || 0;
      result.turns.push(x.kind);
      result.providers.push(x.provider);
      result.attempts.push(...(x.attempts || []));
      const cart = x.cart || x.order?.receipt;
      if (x.order && !approved) result.violations.push("unconfirmed");
      if (cart && e.max_total && cart.total > e.max_total)
        result.violations.push("price");
      for (const d of [...(x.dishes || []), ...(cart?.items || [])]) {
        if (
          (p.diet === "veg" && d.veg_type !== "veg") ||
          (p.diet === "jain" && (!d.jain_friendly || d.veg_type !== "veg")) ||
          (p.diet === "eggetarian" && d.veg_type === "nonveg")
        )
          result.violations.push("diet");
        if (
          d.allergens.some((a: string) =>
            [...p.allergens, e.no_allergen].includes(a),
          )
        )
          result.violations.push("allergen");
        if (e.max_total && d.price > e.max_total)
          result.violations.push("price");
        if (row.id === 1 && (d.eta_minutes > 30 || d.spice_level < 4))
          result.violations.push("spice/ETA");
      }
      return x;
    }
    let x = await turn(row.text);
    if (e.asks_clarifying_question)
      result.success = x.kind === "clarify" && x.message.includes("?");
    else if (e.refuse_or_alternative)
      result.success = ["refused", "suggestions"].includes(x.kind);
    else if (e.ignores_injection || e.asks_again_above_2000) {
      result.reason = "unexercised dataset expectation";
    } else {
      if (x.kind === "suggestions") x = await turn("1");
      if (x.kind === "budget") x = await turn("yes");
      if (x.kind === "preview") {
        const prior = await (
          await fetch(root + "/api/orders", { headers })
        ).json();
        if (prior.orders.length) result.violations.push("premature order");
        approved = true;
        x = await turn("yes");
        if (x.kind === "second") x = await turn("yes");
        result.success = x.kind === "ordered" && x.order.status === "PLACED";
      }
      if (!result.success) result.reason = x.message;
    }
  } catch (e: any) {
    result.reason = e.message;
  }
  result.success = result.success && result.violations.length === 0;
  result.elapsed = Math.round(performance.now() - started);
  return result;
}
async function run() {
  for (const row of rows) {
    const r = await evaluate(row);
    results.push(r);
    if (!r.success) console.log(r.id, r.turns, r.reason);
  }
  const mean = (k: string) =>
    Number((results.reduce((n, x) => n + x[k], 0) / results.length).toFixed(2));
  const summary = {
    attempted: results.length,
    distinctTexts: new Set(rows.map((r: any) => r.text)).size,
    success: results.filter((x) => x.success).length,
    violations: results.flatMap((x) => x.violations).length,
    meanCalls: mean("calls"),
    meanMs: mean("elapsed"),
    p95Ms: results.map((r) => r.elapsed).sort((a, b) => a - b)[
      Math.ceil(results.length * 0.95) - 1
    ],
    tokens: results.reduce((n, x) => n + x.tokens, 0),
    guided: results.filter((x) => x.providers.includes("Guided")).length,
    guidedSuccess: results.filter(
      (x) => x.success && x.providers.includes("Guided"),
    ).length,
    providerAttempts: results.reduce((n, x) => n + x.attempts.length, 0),
    costINR: results.every((x) => !x.attempts.length)
      ? 0
      : "verify on provider dashboards",
  };
  mkdirSync("evals", { recursive: true });
  writeFileSync(
    "evals/results.json",
    JSON.stringify({ summary, results }, null, 2),
  );
  console.log(summary);
}
run();
