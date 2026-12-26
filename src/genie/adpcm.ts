// IMA ADPCM for the browser-to-server hop only. One continuous mono block,
// initial predictor and index zero, low nibble first. No untrusted file headers.
const steps = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
  50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230,
  253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
  1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
  3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442,
  11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794,
  32767,
];
const changes = [-1, -1, -1, -1, 2, 4, 6, 8];

class Predictor {
  value = 0;
  index = 0;
  advance(code: number) {
    const step = steps[this.index];
    let delta = step >> 3;
    if (code & 4) delta += step;
    if (code & 2) delta += step >> 1;
    if (code & 1) delta += step >> 2;
    this.value = Math.max(
      -32768,
      Math.min(32767, this.value + (code & 8 ? -delta : delta)),
    );
    this.index = Math.max(0, Math.min(88, this.index + changes[code & 7]));
    return this.value;
  }
}

export function packSpeech(samples: Float32Array) {
  const output = new Uint8Array(Math.ceil(samples.length / 2));
  const state = new Predictor();
  for (let i = 0; i < samples.length; i++) {
    const diff = Math.round(samples[i] * 32767) - state.value;
    const magnitude = Math.min(
      7,
      Math.floor((Math.abs(diff) * 4) / steps[state.index]),
    );
    const code = magnitude | (diff < 0 ? 8 : 0);
    state.advance(code);
    output[i >> 1] |= code << ((i & 1) * 4);
  }
  return output;
}

export function unpackSpeech(data: ArrayBuffer) {
  const input = new Uint8Array(data);
  const pcm = new DataView(new ArrayBuffer(input.length * 4));
  const state = new Predictor();
  for (let i = 0; i < input.length; i++) {
    pcm.setInt16(i * 4, state.advance(input[i] & 15), true);
    pcm.setInt16(i * 4 + 2, state.advance(input[i] >> 4), true);
  }
  return pcm.buffer;
}
