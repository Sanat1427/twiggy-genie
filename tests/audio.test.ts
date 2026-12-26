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
