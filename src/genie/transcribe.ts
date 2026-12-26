import { check, db, hash, secret } from "@/commerce/core";
import { identity } from "@/auth/session";
import { maxSamples, wav } from "./audio";

// A short-lived, single-use voice pass gives pre-city visitors no cart or menu access.
const minute = () => Math.floor(Date.now() / 60000);
const address = (req: Request) => req.headers.get("x-real-ip") || "local";
const passKey = (value: string) => hash("dictation:" + value);
export async function voiceSession(req: Request) {
  const bucket = hash("voice-session:" + address(req) + ":" + minute());
  const limit = await db.rate.upsert({
    where: { key: bucket },
    create: { key: bucket, count: 1 },
    update: { count: { increment: 1 } },
  });
  check(limit.count <= 20, "LIMIT", "Please retry later.", 429);
  const pass = secret();
  await db.rate.create({ data: { key: passKey(pass), count: minute() } });
  return Response.json(
    { pass },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
async function speaker(req: Request) {
  const pass = req.headers.get("x-voice-pass");
  if (!pass) return identity(req);
  check(pass.length <= 128, "AUTH", "Voice session required.", 401);
  const claim = await db.rate.deleteMany({
    where: { key: passKey(pass), count: { gte: minute() - 1 } },
  });
  check(claim.count === 1, "AUTH", "Voice session expired.", 401);
  return "visitor:" + address(req);
}

export async function transcribe(req: Request, language: string | null) {
  const id = await speaker(req);
  const key = process.env.GROQ_API_KEY?.trim();
  check(key, "OFFLINE", "Groq transcription unavailable.", 503);
  check(
    language === "en" || language === "hi",
    "LANGUAGE",
    "Choose English or Hindi.",
  );
  const size = Number(req.headers.get("content-length"));
  check(
    req.headers.get("content-type") === "application/octet-stream" &&
      size >= 3200 &&
      size <= maxSamples * 2 &&
      size % 2 === 0,
    "AUDIO",
    "Expected up to 20 seconds of speech.",
    400,
  );
  const pcm = await req.arrayBuffer();
  check(pcm.byteLength === size, "AUDIO", "Incomplete recording.");
  const minute = Math.floor(Date.now() / 60000);
  for (const source of [
    "user:" + id,
    "ip:" + (req.headers.get("x-real-ip") || "local"),
  ]) {
    const bucket = hash("speech:" + minute + ":" + source);
    const limit = await db.rate.upsert({
      where: { key: bucket },
      create: { key: bucket, count: 1 },
      update: { count: { increment: 1 } },
    });
    check(
      limit.count <= (source.startsWith("user:") ? 8 : 20),
      "LIMIT",
      "Please retry later.",
      429,
    );
  }
  const body = new FormData();
  body.append("file", wav(pcm), "order.wav");
  body.append("model", "whisper-large-v3-turbo");
  body.append("language", language);
  body.append("temperature", "0");
  body.append(
    "prompt",
    language === "hi"
      ? "भारतीय खाने का ऑर्डर। पनीर, बिरयानी, डोसा, इडली, जैन, मूंगफली।"
      : "Indian food orders. Paneer, biryani, dosa, idli, chole, roti, Jain, rupees.",
  );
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
  return Response.json(
    { text: text.trim() },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
