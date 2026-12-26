import { useEffect, useRef, useState } from "react";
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
  audio: "I couldn’t read this audio. Try a short WAV, MP3 or WebM recording.",
};
export function VoiceInput({
  language,
  onText,
  focus,
  disabled,
}: {
  language: string;
  onText: (s: string) => void;
  focus: () => void;
  disabled: boolean;
}) {
  const [mode, set] = useState<Mode>("idle"),
    [message, say] = useState(""),
    [elapsed, time] = useState(0);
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
    release();
    worker.current?.terminate();
    worker.current = null;
  }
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
  async function transcribe(blob: Blob) {
    const run = ++serial.current;
    set("transcribe");
    say("Checking audio…");
    try {
      if (!blob.size || blob.size > 8 * 1024 * 1024) return fail("audio");
      const ctx = new OfflineAudioContext(1, 16000, 16000);
      const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
      if (run !== serial.current) return;
      const samples = audio.getChannelData(0).slice(0, 20 * 16000);
      if (samples.length < 4000 || !samples.some((x) => Math.abs(x) > 0.008))
        return fail("silent");
      const engine = (worker.current ??= new Worker("/voice/transcribe.js", {
        type: "module",
      }));
      timeout.current = window.setTimeout(() => fail("model"), 120000);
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
                {String(elapsed).padStart(2, "0")} / 0:20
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
