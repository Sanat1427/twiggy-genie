// Isolated loopback server for the actual commerce and chat HTTP handlers.
import { createServer } from "node:http";
import { loadEnvFile } from "node:process";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { once } from "node:events";
async function main() {
  const mode = process.argv[2];
  if (!["guided", "gemini", "groq"].includes(mode))
    throw Error("Choose guided, gemini or groq");
  try {
    loadEnvFile();
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  if (!process.env.DATABASE_URL?.startsWith("file:"))
    throw Error("Use a local seeded SQLite database");
  for (const provider of ["gemini", "groq"]) {
    const key = provider.toUpperCase() + "_API_KEY";
    if (mode !== provider) process.env[key] = "";
    else if (!process.env[key]?.trim()) throw Error("Missing " + key);
    else process.env[key] = process.env[key]!.trim();
  }
  process.env.GEMINI_MODEL = "gemini-3.1-flash-lite";
  process.env.GROQ_MODEL = "openai/gpt-oss-120b";
  const recovery = process.argv.includes("--recovery");
  const suffix = process.argv.slice(3).filter((x) => x !== "--recovery");
  if (recovery && suffix.length)
    throw Error("Run recovery verification separately");
  if (suffix.some((x) => x !== "--retry")) throw Error("Unknown argument");
  const retrySource = suffix.length
    ? mode + "-retry".repeat(suffix.length - 1)
    : "";
  const { POST, GET } = await import("../src/app/api/[...path]/route");
  const server = createServer(async (req, res) => {
    try {
      if (
        ![
          "/api/eval/token",
          "/api/chat",
          "/api/orders",
          "/api/cart",
          "/api/profile",
        ].includes(req.url || "")
      ) {
        res.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const request = new Request(base + req.url, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: body.length ? body : undefined,
      });
      const response = await (req.method === "POST" ? POST : GET)(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      const reader = response.body?.getReader();
      if (reader)
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          res.write(part.value);
        }
      res.end();
    } catch {
      res.writeHead(500).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No local port");
  const base = "http://127.0.0.1:" + address.port;
  try {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", resolve("scripts/eval.ts")],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          BASE_URL: base,
          EVAL_LABEL: recovery
            ? mode + "-recovery"
            : mode + "-retry".repeat(suffix.length),
          VERIFY_RECOVERY:
            recovery || process.env.EVAL_RUN === "submission" ? "1" : "",
          EVAL_RETRY: retrySource,
          EVAL_GAP_MS:
            process.env.EVAL_GAP_MS ??
            (mode === "guided" ? "0" : mode === "groq" ? "8500" : "6000"),
        },
      },
    );
    const [code] = await once(child, "exit");
    process.exitCode = code ?? 1;
  } finally {
    server.close();
  }
}
main();
