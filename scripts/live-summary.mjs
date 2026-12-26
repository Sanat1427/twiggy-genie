import { readFileSync } from "node:fs";
const folder =
  process.env.EVAL_RUN === "submission" ? "evals/submission" : "evals";
const ids = JSON.parse(readFileSync("intents.json", "utf8")).map(
  (row) => row.id,
);
for (const model of ["gemini", "groq"]) {
  const byId = new Map(),
    reports = [];
  let label = model;
  while (byId.size < ids.length) {
    const data = JSON.parse(
      readFileSync(folder + "/" + label + ".json", "utf8"),
    );
    reports.push(label);
    const expected = ids.filter((id) => !byId.has(id));
    if (
      JSON.stringify(expected) !== JSON.stringify(data.results.map((r) => r.id))
    )
      throw Error("Invalid or incomplete report: " + label);
    for (const r of data.results) {
      if (r.providers.some((p) => p.toLowerCase() === model)) byId.set(r.id, r);
      else if (!r.providers.includes("Guided"))
        throw Error("No provider or fallback recorded for " + r.id);
    }
    label += "-retry";
  }
  const rows = [...byId.values()];
  const total = (k) => rows.reduce((s, r) => s + r[k], 0);
  const usages = rows.flatMap((r) => r.usage);
  const input = usages.reduce((s, u) => s + u.input, 0),
    output = usages.reduce((s, u) => s + u.output, 0);
  console.log({
    model,
    reports,
    attempted: rows.length,
    success: rows.filter((r) => r.success).length,
    failures: rows.filter((r) => !r.success).map((r) => r.id),
    acceptedAlternatives: rows.filter(
      (r) => r.success && r.ordered && r.alternative,
    ).length,
    violations: rows.flatMap((r) => r.violations).length,
    meanCalls: (total("calls") / rows.length).toFixed(3),
    meanMs: (total("elapsed") / rows.length).toFixed(2),
    p95Ms: rows.map((r) => r.elapsed).sort((a, b) => a - b)[
      Math.ceil(0.95 * rows.length) - 1
    ],
    input,
    output,
    estimatedListUSD: (
      Math.round(
        (model === "gemini"
          ? input * 25 + output * 150
          : input * 33 + output * 71) / 100,
      ) / 1e6
    ).toFixed(6),
  });
}
