export const sampleRate = 16000;
export const maxSamples = sampleRate * 20;

// Use short windows so a click or a loud consonant doesn't drown out quiet words.
export function prepareSpeech(input: Float32Array) {
  const width = 320;
  let first = -1,
    last = 0,
    peak = 0,
    voiced = 0;
  for (let i = 0; i < input.length; i += width) {
    let energy = 0;
    for (let j = i; j < Math.min(i + width, input.length); j++) {
      const x = input[j];
      energy += x * x;
      peak = Math.max(peak, Math.abs(x));
    }
    if (energy / width > 0.001 ** 2) {
      if (first < 0) first = i;
      last = i + width;
      voiced++;
    }
  }
  if (voiced < 5 || !Number.isFinite(peak)) return null;
  const audio = input.slice(Math.max(0, first - 4000), last + 4800);
  const gain = Math.min(24, 0.9 / peak);
  for (let i = 0; i < audio.length; i++) audio[i] *= gain;
  return audio;
}

export function pcm16(samples: Float32Array) {
  const data = new ArrayBuffer(samples.length * 2);
  const view = new DataView(data);
  samples.forEach((x, i) =>
    view.setInt16(
      i * 2,
      Math.round(Math.min(1, Math.max(-1, x)) * 32767),
      true,
    ),
  );
  return data;
}

// Construct a fixed mono PCM header here instead of forwarding arbitrary uploads.
export function wav(pcm: ArrayBuffer) {
  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);
  function tag(offset: number, text: string) {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  }
  tag(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  return new Blob([buffer, pcm], { type: "audio/wav" });
}
