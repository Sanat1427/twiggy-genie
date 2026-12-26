import { mkdirSync, copyFileSync } from "node:fs";
const src = "node_modules/@huggingface/transformers/dist/";
const dest = "public/voice/runtime/";
mkdirSync(dest, { recursive: true });
for (const name of [
  "transformers.min.js",
  "ort-wasm-simd-threaded.jsep.wasm",
  "ort-wasm-simd-threaded.jsep.mjs",
])
  copyFileSync(src + name, dest + name);
