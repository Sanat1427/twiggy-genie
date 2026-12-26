import { packSpeech, unpackSpeech } from "../src/genie/adpcm";
import test from "node:test";
import assert from "node:assert/strict";
import { prepareSpeech, pcm16, wav, sampleRate } from "../src/genie/audio";

test("quiet voices are amplified and surrounding silence trimmed", () => {
  const audio = new Float32Array(sampleRate * 3);
  audio.fill(0.005, sampleRate, sampleRate * 2);
  const speech = prepareSpeech(audio)!;
  assert(speech.length < 2 * sampleRate && speech.length > sampleRate);
  assert(speech.some((x) => x > 0.1));
  assert.equal(prepareSpeech(new Float32Array(sampleRate)), null);
  const click = new Float32Array(sampleRate);
  click[100] = 1;
  assert.equal(prepareSpeech(click), null);
});
test("voice requests use 16 kHz mono 16-bit WAV with the actual data length", async () => {
  const raw = pcm16(new Float32Array([-1, 0, 1]));
  const bytes = Buffer.from(await wav(raw).arrayBuffer());
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 16000);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.readUInt32LE(40), 6);
  assert.equal(bytes.readInt16LE(44), -32767);
  assert.equal(bytes.readInt16LE(48), 32767);
});
test("unauthenticated audio is rejected before transcription", async () => {
  const response = await fetch(
    (process.env.BASE_URL || "http://127.0.0.1:3000") +
      "/api/voice/transcribe?language=en",
    { method: "POST", body: new Uint8Array(3200) },
  );
  assert.equal(response.status, 401);
});

test("voice-only passes expire after use and cannot access commerce", async () => {
  const base = (process.env.BASE_URL || "http://127.0.0.1:3000") + "/api/";
  const { pass } = await (
    await fetch(base + "voice/session", { method: "POST" })
  ).json();
  assert(pass);
  const headers = { "x-voice-pass": pass };
  assert.equal((await fetch(base + "cart", { headers })).status, 401);
  const submit = () =>
    fetch(base + "voice/transcribe?language=en", {
      method: "POST",
      headers,
      body: new Uint8Array(5),
    });
  assert([400, 503].includes((await submit()).status));
  assert.equal((await submit()).status, 401);
});

test("voice upload uses four times fewer bytes and preserves speech-band tones", () => {
  const input = Float32Array.from(
    { length: sampleRate * 20 },
    (_, i) =>
      0.45 * Math.sin((i * 2 * Math.PI * 400) / sampleRate) +
      0.2 * Math.sin((i * 2 * Math.PI * 2100) / sampleRate),
  );
  const packed = packSpeech(input);
  assert.equal(packed.byteLength, pcm16(input).byteLength / 4);
  const decoded = new DataView(unpackSpeech(packed.buffer));
  const mse =
    input.reduce(
      (acc, x, i) => acc + (x - decoded.getInt16(i * 2, true) / 32767) ** 2,
      0,
    ) / input.length;
  assert(Math.sqrt(mse) < 0.025);
  assert.equal(
    unpackSpeech(packSpeech(input.subarray(0, 1601)).buffer).byteLength,
    3204,
  );
});
