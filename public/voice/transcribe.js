import { pipeline, env } from "./runtime/transformers.min.js";
env.backends.onnx.wasm.wasmPaths = new URL(
  "./runtime/",
  self.location.href,
).href;
env.backends.onnx.wasm.numThreads = 1;
const model = "onnx-community/whisper-tiny";
let engine;
self.onmessage = async ({ data }) => {
  try {
    if (!engine) {
      const cached = await fetch("/voice/models/" + model + "/config.json", {
        method: "HEAD",
      });
      env.allowLocalModels = cached.ok;
      env.localModelPath = "/voice/models/";
      self.postMessage({
        progress: cached.ok
          ? "Loading voice recognition…"
          : "Loading voice recognition · first download about 42 MB",
      });
      engine = await pipeline("automatic-speech-recognition", model, {
        device: "wasm",
        dtype: "q8",
      });
    }
    self.postMessage({ progress: "Transcribing on this device…" });
    const result = await engine(data.samples, {
      language: data.language,
      task: "transcribe",
      max_new_tokens: 100,
    });
    self.postMessage({ text: result.text.trim() });
  } catch (error) {
    console.warn("Local transcription failed", error);
    self.postMessage({ error: true });
  }
};
