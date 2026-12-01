"use client";

import type { DictationAdapter } from "@assistant-ui/react";
import { correctMedicalTerms } from "@/lib/medicalTermsCorrection";

/**
 * Voice input for the ask boxes, through assistant-ui's dictation API
 * (ComposerPrimitive.Dictate in thread.tsx; StandaloneAskInput elsewhere).
 * Whisper only: the clip is recorded, then transcribed and run through the
 * medical-term corrections.
 */

/**
 * What the microphone is doing right now, for the waveform in the ask box
 * (VoiceWaveform in AskInput.tsx). One recording at a time, app-wide.
 */
export type MicState =
  | { phase: "recording"; analyser: AnalyserNode | null; startedAt: number }
  | { phase: "transcribing" }
  | null;
let micState: MicState = null;
const micListeners = new Set<() => void>();
export const micStore = {
  get: (): MicState => micState,
  subscribe: (listener: () => void) => {
    micListeners.add(listener);
    return () => micListeners.delete(listener);
  },
};
function setMicState(next: MicState) {
  micState = next;
  micListeners.forEach((l) => l());
}

/** Window event the composer listens to for a short, user-facing dictation error. */
export const VOICE_INPUT_ERROR_EVENT = "voice-input-error";
const MIN_RECORDING_MS = 600;
const reportError = (message: string) => window.dispatchEvent(new CustomEvent(VOICE_INPUT_ERROR_EVENT, { detail: message }));

function micErrorMessage(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Microphone access is blocked. Allow it in your browser's site settings and try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found.";
  if (name === "NotReadableError") return "Your microphone is in use by another app.";
  return "Couldn't start the microphone. Please try again.";
}

/** Safari can't record WebM; pick the first container this browser's MediaRecorder supports. */
function pickRecordingType(): { mimeType?: string; ext: string } {
  const candidates: [string, string][] = [
    ["audio/webm;codecs=opus", "webm"],
    ["audio/webm", "webm"],
    ["audio/mp4", "mp4"],
    ["audio/ogg;codecs=opus", "ogg"],
  ];
  for (const [mimeType, ext] of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mimeType)) return { mimeType, ext };
  }
  return { ext: "webm" };
}

/**
 * Custom DictationAdapter backed by the existing /api/whisper endpoint
 * (OpenAI Whisper). Records audio via MediaRecorder while the session is
 * active, then transcribes the full clip once stopped — there is no interim
 * preview, so input stays disabled until the final text lands. Every
 * failure ends the session (the runtime polls `status`) and is reported
 * via VOICE_INPUT_ERROR_EVENT instead of failing silently.
 */
export class WhisperDictationAdapter implements DictationAdapter {
  disableInputDuringDictation = true;

  listen(): DictationAdapter.Session {
    const startCallbacks = new Set<() => void>();
    const endCallbacks = new Set<(result: DictationAdapter.Result) => void>();
    const speechCallbacks = new Set<(result: DictationAdapter.Result) => void>();

    const chunks: BlobPart[] = [];
    let mediaRecorder: MediaRecorder | null = null;
    let stream: MediaStream | null = null;
    let cancelled = false;
    // Stop pressed while the permission prompt is still open: don't start recording afterwards.
    let stopRequested = false;
    let startedAt = 0;
    // Created inside the tap that started recording: iOS only lets audio start from a user gesture.
    let audioCtx: AudioContext | null = null;
    try {
      audioCtx = new AudioContext();
      void audioCtx.resume();
    } catch {
      audioCtx = null;
    }
    // Only this session clears what it published.
    let owns = false;
    const publish = (next: MicState) => {
      owns = next !== null;
      setMicState(next);
    };
    const unpublish = () => {
      if (owns) publish(null);
    };
    const releaseMic = () => {
      stream?.getTracks().forEach((t) => t.stop());
      if (audioCtx && audioCtx.state !== "closed") void audioCtx.close();
    };

    const session: DictationAdapter.Session = {
      status: { type: "starting" },

      stop: async () => {
        if (!mediaRecorder) {
          stopRequested = true;
          session.status = { type: "ended", reason: "stopped" };
          return;
        }
        if (mediaRecorder.state === "inactive") return;
        mediaRecorder.stop();
        await new Promise<void>((resolve) => {
          const check = () => {
            if (session.status.type === "ended") resolve();
            else setTimeout(check, 50);
          };
          check();
        });
      },

      cancel: () => {
        cancelled = true;
        if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
        releaseMic();
        unpublish();
        session.status = { type: "ended", reason: "cancelled" };
      },

      onSpeechStart: (callback) => {
        startCallbacks.add(callback);
        return () => startCallbacks.delete(callback);
      },
      onSpeechEnd: (callback) => {
        endCallbacks.add(callback);
        return () => endCallbacks.delete(callback);
      },
      onSpeech: (callback) => {
        speechCallbacks.add(callback);
        return () => speechCallbacks.delete(callback);
      },
    };

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      releaseMic();
      reportError("Voice input isn't supported in this browser.");
      session.status = { type: "ended", reason: "error" };
      return session;
    }

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((mediaStream) => {
        stream = mediaStream;
        if (cancelled || stopRequested) {
          releaseMic();
          return;
        }
        const { mimeType, ext } = pickRecordingType();
        mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);

        mediaRecorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };

        mediaRecorder.onstop = async () => {
          releaseMic();
          if (cancelled) return;
          publish({ phase: "transcribing" });

          try {
            const audioBlob = new Blob(chunks, { type: mediaRecorder?.mimeType || mimeType || "audio/webm" });
            // Whisper invents text for near-silent sub-second clips ("you", "20"…) — don't send those.
            if (!audioBlob.size || performance.now() - startedAt < MIN_RECORDING_MS) {
              reportError("Didn't catch that. Tap the mic, speak, then tap stop.");
              return;
            }
            const formData = new FormData();
            formData.append("audio", audioBlob, `recording.${ext}`);
            const response = await fetch("/api/whisper", { method: "POST", body: formData });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data?.success) {
              reportError("Couldn't transcribe your recording. Please try again.");
              return;
            }
            const text: string = data.text ? correctMedicalTerms(data.text).trim() : "";
            // Non-speech comes back as symbols only (e.g. "🎶" for music or a hum).
            if (!/[\p{L}\p{N}]/u.test(text)) {
              reportError("Didn't catch that. Please try again.");
              return;
            }
            const result: DictationAdapter.Result = { transcript: text, isFinal: true };
            speechCallbacks.forEach((cb) => cb(result));
            endCallbacks.forEach((cb) => cb(result));
          } catch (err) {
            console.error("[WhisperDictationAdapter] transcription failed:", err);
            reportError("Couldn't transcribe your recording. Check your connection and try again.");
          } finally {
            unpublish();
            session.status = { type: "ended", reason: "stopped" };
          }
        };

        let analyser: AnalyserNode | null = null;
        if (audioCtx) {
          analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          audioCtx.createMediaStreamSource(mediaStream).connect(analyser);
        }
        mediaRecorder.start();
        startedAt = performance.now();
        publish({ phase: "recording", analyser, startedAt });
        session.status = { type: "running" };
        startCallbacks.forEach((cb) => cb());
      })
      .catch((err) => {
        console.error("[WhisperDictationAdapter] microphone access failed:", err);
        releaseMic();
        unpublish();
        if (!cancelled && !stopRequested) reportError(micErrorMessage(err));
        session.status = { type: "ended", reason: "error" };
      });

    return session;
  }
}
