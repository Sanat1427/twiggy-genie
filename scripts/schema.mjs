import {
  readFileSync,
  writeFileSync,
  openSync,
  closeSync,
  existsSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { loadEnvFile } from "node:process";
try {
  loadEnvFile();
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const pg = process.env.DATABASE_URL?.startsWith("postgres");
if (!pg && process.env.VERCEL)
  throw Error("Configure a PostgreSQL DATABASE_URL for deployment");
const schema = readFileSync("prisma/base.prisma", "utf8").replace(
  '"sqlite"',
  pg ? '"postgresql"' : '"sqlite"',
);
writeFileSync("prisma/schema.prisma", schema);
if (!pg && process.env.DATABASE_URL === "file:./twiggy.db")
  closeSync(openSync("prisma/twiggy.db", "a"));
// A running Windows dev server locks Prisma's engine DLL. Only regenerate when needed.
const generated = "node_modules/.prisma/client/schema.prisma";
const compact = (s) => s.replace(/\s+/g, "");
if (
  process.platform !== "win32" ||
  !existsSync(generated) ||
  compact(readFileSync(generated, "utf8")) !== compact(schema)
) {
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "generate"], {
    stdio: "inherit",
  });
}
