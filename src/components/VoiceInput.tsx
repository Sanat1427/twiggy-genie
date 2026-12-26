import { useEffect, useRef, useState } from "react";
import { prepareSpeech, pcm16, sampleRate, maxSamples } from "@/genie/audio";
import { AudioLines, Mic, Square, LoaderCircle, X, Upload } from "lucide-react";
type Mode = "idle" | "request" | "record" | "transcribe" | "error";
const issues: Record<string, string> = {
  NotAllowedError:
    "Microphone access is blocked. Allow the microphone in site settings and Windows privacy settings, then retry.",
  SecurityError:
    "This browser blocks microphone access. Open the app in Chrome or Edge and allow the microphone.",
  NotFoundError:
    "No microphone detected. Connect a microphone or choose an input device in sound settings.",
  NotReadableError:
    "The microphone is busy. Close other apps using it, then retry.",
  insecure: "Voice needs a secure page. Open this app on HTTPS or localhost.",
  unsupported:
    "This browser doesn’t provide microphone recording. Open the app in Chrome or Edge, or attach a short recording.",
  silent:
    "I didn’t hear any speech. Move closer to the microphone and try again.",
  model: "Voice recognition couldn’t load. Check your connection and retry.",
  audio: "I couldn’t read this audio. Try a WAV, MP3 or WebM up to 20 seconds.",
};
export function VoiceInput({
  language,
  fast,
  onActive,
  onText,
  focus,
  disabled,
}: {
  language: string;
  fast: boolean;
  onActive: (active: boolean) => void;
  onText: (s: string) => void;
  focus: () => void;
  disabled: boolean;
}) {
  const [mode, set] = useState<Mode>("idle"),
    [message, say] = useState(""),
    [elapsed, time] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const worker = useRef<Worker | null>(null),
    file = useRef<HTMLInputElement>(null),
    rec = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    serial = useRef(0),
    timeout = useRef<number>(0);
  function release() {
    if (rec.current) {
      rec.current.onstop = null;
      if (rec.current.state !== "inactive") rec.current.stop();
      rec.current = null;
    }
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    window.clearTimeout(timeout.current);
  }
  function clear() {
    serial.current++;
    pending.current?.abort();
    pending.current = null;
    release();
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(() => {
    onActive(mode !== "idle" && mode !== "error");
    return () => onActive(false);
  }, [mode, onActive]);
  useEffect(() => () => clear(), []);
  useEffect(() => {
    if (mode !== "record") return;
    const started = Date.now();
    const tick = setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      time(seconds);
      if (seconds >= 20) stop();
    }, 250);
    return () => clearInterval(tick);
  }, [mode]);
  function fail(reason: string) {
    clear();
    say(
      issues[reason] ||
        "Unable to start the microphone. Check site permissions or try another input device.",
    );
    set("error");
    focus();
  }
  function localEngine() {
    return (worker.current ??= new Worker("/voice/transcribe.js", {
      type: "module",
    }));
  }
  function warmUp() {
    try {
      const engine = localEngine();
      engine.onerror = () => {
        if (worker.current === engine) {
          engine.terminate();
          worker.current = null;
        }
      };
      engine.postMessage({ warm: true });
    } catch {
      /* Retry on Done if the browser couldn't start the worker yet. */
    }
  }
  async function transcribe(blob: Blob) {
    const run = ++serial.current;
    set("transcribe");
    say("Checking audio…");
    try {
      if (!blob.size || blob.size > 8 * 1024 * 1024) return fail("audio");
      const ctx = new OfflineAudioContext(1, sampleRate, sampleRate);
      const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
      if (run !== serial.current) return;
      if (audio.length > maxSamples + sampleRate) return fail("audio");
      const mono = new Float32Array(Math.min(audio.length, maxSamples));
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const input = audio.getChannelData(c);
        for (let i = 0; i < mono.length; i++)
          mono[i] += input[i] / audio.numberOfChannels;
      }
      const samples = prepareSpeech(mono);
      if (!samples) return fail("silent");
      if (fast) {
        say("Transcribing with Groq…");
        const controller = new AbortController();
        pending.current = controller;
        timeout.current = window.setTimeout(() => controller.abort(), 8000);
        try {
          const response = await fetch(
            "/api/voice/transcribe?language=" +
              (language === "hindi" ? "hi" : "en"),
            {
              method: "POST",
              headers: { "Content-Type": "application/octet-stream" },
              body: pcm16(samples),
              signal: controller.signal,
            },
          );
          if (response.ok) {
            const { text } = await response.json();
            if (run !== serial.current) return;
            if (typeof text === "string" && text.trim()) {
              set("idle");
              onText(text.trim());
              focus();
              return;
            }
          }
        } catch {
          /* An outage or timeout still permits private transcription. */
        } finally {
          if (run === serial.current) {
            window.clearTimeout(timeout.current);
            pending.current = null;
          }
        }
        if (run !== serial.current) return;
        say("Fast mode unavailable · Switching to this device…");
      } else say("Preparing private transcription…");
      const engine = localEngine();
      timeout.current = window.setTimeout(() => {
        if (run === serial.current) fail("model");
      }, 45000);
      engine.onerror = () => {
        if (run === serial.current) fail("model");
      };
      engine.onmessage = ({ data }) => {
        if (run !== serial.current) return;
        if (data.progress) {
          say(data.progress);
          return;
        }
        window.clearTimeout(timeout.current);
        if (data.error) return fail("model");
        if (!data.text) return fail("silent");
        set("idle");
        onText(data.text);
        focus();
      };
      engine.postMessage({ samples, language }, [samples.buffer]);
    } catch {
      if (run === serial.current) fail("audio");
    }
  }
  function stop() {
    if (rec.current?.state === "recording") {
      rec.current.stop();
      set("transcribe");
      say("Finishing recording…");
    }
  }
  async function listen() {
    if (mode === "record") {
      stop();
      return;
    }
    if (!window.isSecureContext) return fail("insecure");
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    )
      return fail("unsupported");
    const run = ++serial.current;
    set("request");
    say("Allow microphone access to start speaking.");
    window.speechSynthesis?.cancel();
    try {
      const source = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (serial.current !== run) {
        source.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = source;
      const recorder = (rec.current = new MediaRecorder(source));
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.onerror = () => {
        if (serial.current === run) fail("NotReadableError");
      };
      recorder.onstop = () => {
        if (serial.current !== run) return;
        release();
        void transcribe(new Blob(parts, { type: recorder.mimeType }));
      };
      recorder.start();
      if (!fast && !worker.current) warmUp();
      time(0);
      set("record");
      timeout.current = window.setTimeout(stop, 20000);
    } catch (e: any) {
      if (run === serial.current) fail(e.name);
    }
  }
  const recording = mode === "record";
  return (
    <>
      {mode !== "idle" && (
        <div className={"voice-panel " + mode}>
          <div role="status">
            {recording ? (
              <>
                <AudioLines size={20} /> Listening · 0:
                {String(elapsed).padStart(2, "0")} / 0:20{" "}
                <small>
                  {fast ? "Fast · Groq" : "On device"} ·{" "}
                  {language === "hindi" ? "हिन्दी" : "English"}
                </small>
              </>
            ) : (
              message
            )}
          </div>
          {recording && (
            <button type="button" className="voice-stop" onClick={stop}>
              Done
            </button>
          )}
          {mode === "error" && (
            <div className="voice-options">
              <button type="button" className="link" onClick={listen}>
                Retry
              </button>
              <button
                type="button"
                className="link"
                onClick={() => file.current?.click()}
              >
                <Upload size={14} />
                Audio file
              </button>
              {navigator.userAgent.includes("Windows") && (
                <button type="button" className="link" onClick={focus}>
                  Dictate with Win + H
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            aria-label="Dismiss voice input"
            className="dismiss"
            onClick={() => {
              clear();
              set("idle");
              focus();
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <input
        type="file"
        hidden
        ref={file}
        accept="audio/*"
        onChange={(e) => {
          const blob = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (blob) void transcribe(blob);
        }}
      />
      <button
        type="button"
        title={recording ? "Stop and transcribe" : "Speak your order"}
        aria-label={recording ? "Stop and transcribe" : "Voice input"}
        className={"plain voice-trigger " + mode}
        disabled={disabled || mode === "transcribe" || mode === "request"}
        onClick={listen}
      >
        {recording ? (
          <Square fill="currentColor" />
        ) : mode === "transcribe" ? (
          <LoaderCircle className="animate-spin" />
        ) : (
          <Mic />
        )}
      </button>
    </>
  );
}
