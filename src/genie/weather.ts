// Include Next fetch extensions before next-env.d.ts is generated on a clean checkout.
import type {} from "next";
import { cities } from "@/commerce/cities";

export function weatherPick(temp: number, code: number) {
  if (!Number.isFinite(temp) || !Number.isInteger(code)) return null;
  const rain = code >= 51 && code <= 99;
  const idea = rain
    ? "Samosa"
    : temp >= 32
      ? "A light meal"
      : temp < 18
        ? "Chai"
        : null;
  return idea ? { idea, temperature: Math.round(temp), rain } : null;
}

// Use a fixed city centre. Never send the delivery address or GPS fix.
export async function weather(city: string) {
  const coords = cities[city];
  if (!coords) return null;
  const [lat, lng] = coords;
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code`,
      { next: { revalidate: 1800 }, signal: AbortSignal.timeout(3000) },
    );
    if (!r.ok) return null;
    const { current } = await r.json();
    return weatherPick(current.temperature_2m, current.weather_code);
  } catch {
    return null;
  }
}
