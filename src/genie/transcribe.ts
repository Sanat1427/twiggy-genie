import { check, db, hash, secret } from "@/commerce/core";
import { identity, token } from "@/auth/session";
import { unpackSpeech } from "./adpcm";
import { maxSamples, wav } from "./audio";

const minute = () => Math.floor(Date.now() / 60000);
const address = (req: Request) => req.headers.get("x-real-ip") || "local";
// Bind a grant to the issuing browser and connection. Only its digest is stored.
const passKey = (req: Request, value: string) =>
  "voice:" + hash(JSON.stringify([address(req), token(req), value]));
async function reserve(req: Request, id: string) {
  const window = minute();
  await Promise.all(
    [
      ["user:" + id, 8],
      ["ip:" + address(req), 20],
    ].map(async ([source, max]) => {
      const key = hash("speech:" + window + ":" + source);
      const limit = await db.rate.upsert({
        where: { key },
        create: { key, count: 1 },
        update: { count: { increment: 1 } },
      });
      check(limit.count <= Number(max), "LIMIT", "Please retry later.", 429);
    }),
  );
}

export async function voiceSession(req: Request) {
  const id = token(req) ? await identity(req) : "visitor:" + address(req);
  await reserve(req, id);
  const pass = secret();
  await Promise.all([
    db.rate.create({ data: { key: passKey(req, pass), count: minute() } }),
    db.rate.deleteMany({
      where: { key: { startsWith: "voice:" }, count: { lt: minute() - 1 } },
    }),
  ]);
  return Response.json(
    { pass },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
async function authorize(req: Request) {
  const pass = req.headers.get("x-voice-pass");
  // Older authenticated clients can still submit directly.
  if (!pass) return reserve(req, await identity(req));
  check(pass.length <= 128, "AUTH", "Voice session required.", 401);
  const claim = await db.rate.deleteMany({
    where: { key: passKey(req, pass), count: { gte: minute() - 1 } },
  });
  check(claim.count === 1, "AUTH", "Voice session expired.", 401);
}

export async function transcribe(req: Request, language: string | null) {
  const start = performance.now();
  await authorize(req);
  const authorized = performance.now();
  const key = process.env.GROQ_API_KEY?.trim();
  check(key, "OFFLINE", "Groq transcription unavailable.", 503);
  check(
    language === "en" || language === "hi",
    "LANGUAGE",
    "Choose English or Hindi.",
  );
  const type = req.headers.get("content-type");
  const packed = type === "application/x-ima-adpcm";
  const size = Number(req.headers.get("content-length"));
  check(
    packed
      ? size >= 800 && size <= maxSamples / 2
      : type === "application/octet-stream" &&
          size >= 3200 &&
          size <= maxSamples * 2 &&
          size % 2 === 0,
    "AUDIO",
    "Expected up to 20 seconds of speech.",
    400,
  );
  const bytes = await req.arrayBuffer();
  check(bytes.byteLength === size, "AUDIO", "Incomplete recording.");
  const body = new FormData();
  body.append("file", wav(packed ? unpackSpeech(bytes) : bytes), "order.wav");
  body.append("model", "whisper-large-v3-turbo");
  body.append("language", language);
  body.append("temperature", "0");
  body.append(
    "prompt",
    language === "hi"
      ? "भारतीय खाने का ऑर्डर। पनीर, बिरयानी, डोसा, इडली, जैन, मूंगफली।"
      : "Indian food orders. Paneer, biryani, dosa, idli, chole, roti, Jain, rupees.",
  );
  const sent = performance.now();
  const response = await fetch(
    "https://api.groq.com/openai/v1/audio/transcriptions",
    {
      method: "POST",
      headers: { Authorization: "Bearer " + key },
      body,
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(6500)]),
      cache: "no-store",
    },
  );
  check(response.status !== 429, "LIMIT", "Please retry later.", 429);
  check(response.ok, "OFFLINE", "Groq transcription unavailable.", 503);
  const { text } = await response.json();
  check(
    typeof text === "string" && text.trim().length > 0 && text.length <= 800,
    "AUDIO",
    "No clear speech.",
  );
  const end = performance.now();
  return Response.json(
    { text: text.trim() },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Server-Timing": [
          "auth;dur=" + Math.round(authorized - start),
          "audio;dur=" + Math.round(sent - authorized),
          "groq;dur=" + Math.round(end - sent),
        ].join(", "),
      },
    },
  );
}
