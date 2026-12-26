import { db, hash, secret, check, Problem, profile } from "@/commerce/core";
import { indiaDay } from "@/commerce/budget";
import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { carryGuestCart, canOrder } from "@/commerce/service";
import { NextResponse } from "next/server";
const derive = (pw: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(pw, salt, 64, { N: 32768, maxmem: 67108864 }, (e, k) =>
      e ? reject(e) : resolve(k),
    ),
  );
export function error(e: any) {
  if (e instanceof Problem)
    return { code: e.code, message: e.message, status: e.status };
  if (e instanceof z.ZodError)
    return {
      code: "INVALID",
      message: e.issues
        .map((i) => i.path.join(".") + " " + i.message)
        .join(", "),
      status: 400,
    };
  if (e.code === "P2002")
    return {
      code: "CONFLICT",
      message: "Already registered or processed.",
      status: 409,
    };
  if (["P2034", "P2025", "P1008"].includes(e.code))
    return {
      code: "CONFLICT",
      message: "State changed. Refresh and retry.",
      status: 409,
    };
  console.error(e?.code ?? e?.name);
  return {
    code: "SERVER",
    message: "Service temporarily unavailable.",
    status: 500,
  };
}
export function origin(req: Request) {
  const o = req.headers.get("origin");
  if (o)
    check(
      new URL(req.url).origin === o ||
        o ===
          (req.headers.get("x-forwarded-proto") === "https"
            ? "https"
            : "http") +
            "://" +
            req.headers.get("host") ||
        o === process.env.APP_ORIGIN,
      "ORIGIN",
      "Origin not allowed.",
      403,
    );
}
export function token(req: Request, bearer = false) {
  return (
    req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1] ??
    (!bearer
      ? req.headers.get("cookie")?.match(/(?:^|;\s*)twiggy=([^;]+)/)?.[1]
      : undefined)
  );
}
export async function identity(req: Request, bearer = false) {
  origin(req);
  const raw = token(req, bearer);
  check(raw, "AUTH", "Bearer token required.", 401);
  const row = await db.token.findUnique({ where: { digest: hash(raw) } });
  check(row && row.expires > new Date(), "AUTH", "Session expired.", 401);
  if (row.userId.startsWith("eval_"))
    check(
      token(req, true),
      "AUTH",
      "Evaluation sessions require a bearer token.",
      401,
    );
  return row.userId;
}
export async function auth(req: Request, path: string, a: any) {
  const key = hash(
    (req.headers.get("x-real-ip") || "local") +
      Math.floor(Date.now() / 60000) +
      path,
  );
  const limit = await db.rate.upsert({
    where: { key },
    create: { key, count: 1 },
    update: { count: { increment: 1 } },
  });
  check(
    limit.count <= (path === "eval/token" ? 120 : 30),
    "LIMIT",
    "Please retry in a minute.",
    429,
  );
  let id: string;
  if (path === "eval/token" || path === "auth/guest") {
    id = (
      await db.user.create({
        data: {
          id: path === "eval/token" ? "eval_" + secret() : undefined,
          profile: JSON.stringify(
            profile.parse({
              ...a,
              budget: path === "eval/token" ? (a.budget ?? 500) : undefined,
              daily: undefined,
              saved: undefined,
            }),
          ),
        },
      })
    ).id;
  } else {
    const email = z
      .string()
      .trim()
      .email()
      .max(254)
      .parse(a.email)
      .toLowerCase();
    const pw = z.string().min(8).max(128).parse(a.password);
    if (path === "auth/signup") {
      const salt = randomBytes(16).toString("hex");
      id = (
        await db.user.create({
          data: {
            email,
            password: salt + ":" + (await derive(pw, salt)).toString("hex"),
            profile: JSON.stringify(
              profile.parse({
                ...a,
                budget: undefined,
                daily: undefined,
                saved: undefined,
              }),
            ),
          },
        })
      ).id;
    } else {
      const user = await db.user.findUnique({ where: { email } });
      const [salt, expected] = (user?.password ?? "missing:").split(":");
      const actual = await derive(pw, salt);
      check(
        user &&
          expected &&
          timingSafeEqual(actual, Buffer.from(expected, "hex")),
        "AUTH",
        "Invalid login.",
        401,
      );
      id = user.id;
    }
  }
  const raw = secret();
  const old = token(req);
  const notice = await db.$transaction(
    async (t) => {
      let warning: string | null = null;
      if (old && (path === "auth/login" || path === "auth/signup")) {
        const prior = await t.token.findUnique({
          where: { digest: hash(old) },
          include: { user: true },
        });
        if (prior && prior.expires > new Date() && !canOrder(prior.user)) {
          const guest = profile.parse(JSON.parse(prior.user.profile));
          if (guest.saved?.length || guest.daily?.day === indiaDay()) {
            const account = await t.user.findUniqueOrThrow({ where: { id } });
            const p = profile.parse(JSON.parse(account.profile));
            p.saved = [
              ...new Set([...(p.saved ?? []), ...(guest.saved ?? [])]),
            ];
            if (guest.daily?.day === indiaDay() && p.daily?.day !== indiaDay())
              p.daily = guest.daily;
            await t.user.update({
              where: { id, profile: account.profile },
              data: { profile: JSON.stringify(p), version: { increment: 1 } },
            });
          }
          warning = await carryGuestCart(t, prior.userId, id);
          await t.token.deleteMany({ where: { userId: prior.userId } });
        }
      }
      await t.token.create({
        data: {
          digest: hash(raw),
          userId: id,
          expires: new Date(Date.now() + 86400000),
        },
      });
      return warning;
    },
    { isolationLevel: "Serializable" },
  );
  if (path === "eval/token") return NextResponse.json({ token: raw });
  const res = NextResponse.json({ ok: true, notice });
  res.cookies.set("twiggy", raw, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.url.startsWith("https:"),
    path: "/",
    maxAge: 86400,
  });
  return res;
}
