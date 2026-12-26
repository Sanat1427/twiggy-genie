import { pipeline, env } from "./runtime/transformers.min.js";
env.backends.onnx.wasm.wasmPaths = new URL(
  "./runtime/",
  self.location.href,
).href;
env.backends.onnx.wasm.numThreads = 1;
const model = "onnx-community/whisper-tiny";
let loading;
async function load() {
  const cached = await fetch("/voice/models/" + model + "/config.json", {
    method: "HEAD",
  }).catch(() => null);
  env.allowLocalModels = !!cached?.ok;
  env.localModelPath = "/voice/models/";
  const files = new Map();
  let last = 0;
  return pipeline("automatic-speech-recognition", model, {
    device: "wasm",
    dtype: "q8",
    progress_callback(info) {
      if (info.status !== "progress" || !info.loaded) return;
      files.set(info.file, info.loaded);
      const mb = Math.floor(
        [...files.values()].reduce((a, b) => a + b, 0) / 1048576,
      );
      if (mb > last) {
        last = mb;
        self.postMessage({
          progress: "Loading private voice model · " + mb + " MB",
        });
      }
    },
  });
}
self.onmessage = async ({ data }) => {
  try {
    // Warmup and a quick tap on Done must share a single download.
    const engine = await (loading ??= load());
    if (data.warm) return;
    self.postMessage({ progress: "Transcribing on this device…" });
    const result = await engine(data.samples, {
      language: data.language,
      task: "transcribe",
      max_new_tokens: 100,
    });
    self.postMessage({ text: result.text.trim() });
  } catch {
    loading = undefined;
    if (!data.warm) self.postMessage({ error: true });
  }
};
