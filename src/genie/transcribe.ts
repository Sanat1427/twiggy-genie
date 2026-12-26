import { check, db, hash } from "@/commerce/core";
import { identity } from "@/auth/session";
import { maxSamples, wav } from "./audio";

export async function transcribe(req: Request, language: string | null) {
  const id = await identity(req);
  const key = process.env.GROQ_API_KEY?.trim();
  check(key, "OFFLINE", "Fast voice unavailable.", 503);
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
  check(response.ok, "OFFLINE", "Fast voice unavailable.", 503);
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
