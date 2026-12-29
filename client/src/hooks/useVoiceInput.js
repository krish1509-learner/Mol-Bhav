import { useCallback, useEffect, useRef, useState } from "react";

import { apiError, readJson } from "../lib/api.js";

// Prefer Opus in WebM (Chrome, Edge, Firefox), then MP4/AAC (Safari).
// Sarvam's speech-to-text REST API accepts all of these formats.
const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
  "audio/mp4;codecs=mp4a.40.2",
];

const MIN_RECORDING_SECONDS = 0.35;
const TICK_MS = 200;
const SILENCE_RMS_THRESHOLD = 0.0008; // ~-62 dBFS: only reject pure dead silence, never quiet mics
const MIN_LEVEL_READINGS = 3; // trust the silence check only after ~0.6 s of samples
const BUSY_STATUSES = new Set(["requesting", "recording", "transcribing"]);

function pickRecorderMimeType() {
  if (typeof window === "undefined" || typeof window.MediaRecorder === "undefined") return "";
  const isSupported = window.MediaRecorder.isTypeSupported?.bind(window.MediaRecorder);
  if (!isSupported) return "";
  return RECORDER_MIME_CANDIDATES.find((type) => isSupported(type)) ?? "";
}

/**
 * Hold-to-talk voice input.
 *
 * Flow: hold -> ask for microphone permission -> record with MediaRecorder ->
 * release -> POST raw audio bytes to /api/stt -> Sarvam transcript returned.
 * The hook never sends the player's line to the conversation; the screen puts
 * the transcript in the text box so the player can check it, edit it or send it.
 *
 * status: "idle" | "requesting" | "recording" | "transcribing" | "review" | "error"
 */
export function useVoiceInput({ blocked = false, maxSeconds = 29, maxChars = 500, onRecordStart } = {}) {
  const [status, setStatus] = useState("idle");
  const [seconds, setSeconds] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const statusRef = useRef("idle");
  const blockedRef = useRef(blocked);
  const maxSecondsRef = useRef(maxSeconds);
  const maxCharsRef = useRef(maxChars);
  const onRecordStartRef = useRef(onRecordStart);

  const holdRef = useRef(false);
  const handsFreeRef = useRef(false);
  const attemptRef = useRef(0);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const tickRef = useRef(null);
  const startedAtRef = useRef(0);
  const elapsedRef = useRef(0);
  const abortRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const samplesRef = useRef(null);
  const maxLevelRef = useRef(0);
  const levelReadingsRef = useRef(0);

  useEffect(() => {
    blockedRef.current = blocked;
  }, [blocked]);

  useEffect(() => {
    maxSecondsRef.current = maxSeconds;
  }, [maxSeconds]);

  useEffect(() => {
    maxCharsRef.current = maxChars;
  }, [maxChars]);

  useEffect(() => {
    onRecordStartRef.current = onRecordStart;
  }, [onRecordStart]);

  const setVoiceStatus = useCallback((next) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const clearTick = useCallback(() => {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  const closeAudioAnalysis = useCallback(() => {
    const context = audioContextRef.current;
    audioContextRef.current = null;
    analyserRef.current = null;
    samplesRef.current = null;
    if (context) {
      try {
        void context.close();
      } catch {
        // Already closed.
      }
    }
  }, []);

  const stopStream = useCallback(() => {
    closeAudioAnalysis();
    const stream = streamRef.current;
    streamRef.current = null;
    if (!stream) return;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Already stopped.
      }
    }
  }, [closeAudioAnalysis]);

  const abortRequest = useCallback(() => {
    const controller = abortRef.current;
    abortRef.current = null;
    if (controller) controller.abort();
  }, []);

  // Called by MediaRecorder.onstop. Sends the completed clip to our server.
  const finishRecording = useCallback(
    async (attempt, recorder) => {
      clearTick();
      holdRef.current = false;
      handsFreeRef.current = false;
      // Close the loudness analyser context, but keep the mic stream alive so
      // subsequent holds/taps start instantaneously in 0 ms without re-prompting.
      closeAudioAnalysis();
      if (recorderRef.current === recorder) recorderRef.current = null;

      const chunks = chunksRef.current;
      chunksRef.current = [];
      if (attempt !== attemptRef.current) return; // Cancelled or replaced.

      const elapsed = Math.min(
        elapsedRef.current || (Date.now() - startedAtRef.current) / 1000,
        maxSecondsRef.current,
      );
      const mimeType = (recorder.mimeType || "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";
      const blob = new Blob(chunks, { type: mimeType });

      if (elapsed < MIN_RECORDING_SECONDS || blob.size === 0) {
        setSeconds(0);
        setError({
          code: "RECORDING_TOO_SHORT",
          message: "That was too quick to catch.",
          hint: "Hold the mic button while you say your line, then let go.",
        });
        setVoiceStatus("error");
        return;
      }

      // Silence check: if the analyser ran and every frame was effectively zero,
      // don't send it to Sarvam (which can invent words for pure silence).
      const heardSpeech =
        levelReadingsRef.current < MIN_LEVEL_READINGS || maxLevelRef.current >= SILENCE_RMS_THRESHOLD;
      if (!heardSpeech) {
        setSeconds(elapsed);
        setError({
          code: "NO_SPEECH",
          message: "We didn’t hear anything in that recording.",
          hint: "Check that your microphone isn’t muted, then hold the mic button and speak a little louder.",
        });
        setVoiceStatus("error");
        return;
      }

      setSeconds(elapsed);
      setError(null);
      setVoiceStatus("transcribing");

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/stt", {
          method: "POST",
          headers: { "Content-Type": mimeType },
          body: blob,
          signal: controller.signal,
        });
        const payload = await readJson(response);
        if (attempt !== attemptRef.current) return;

        if (!response.ok) {
          throw apiError(
            payload,
            `Could not transcribe that recording (server responded with ${response.status}).`,
            "Hold the mic and try again.",
          );
        }

        const raw = typeof payload?.transcript === "string" ? payload.transcript.replace(/\s+/g, " ").trim() : "";
        if (!raw) {
          const emptyError = new Error("We couldn’t catch any words in that recording.");
          emptyError.code = "EMPTY_TRANSCRIPT";
          emptyError.hint = "Hold the mic, speak clearly, then let go. A quieter spot helps.";
          throw emptyError;
        }

        const characters = Array.from(raw);
        const trimmed = characters.length > maxCharsRef.current;
        const transcript = (trimmed ? characters.slice(0, maxCharsRef.current).join("").trimEnd() : raw).trim();

        setError(null);
        setNotice(null);
        setResult({
          transcript,
          languageCode: typeof payload?.languageCode === "string" ? payload.languageCode : null,
          languageProbability:
            typeof payload?.languageProbability === "number" && Number.isFinite(payload.languageProbability)
              ? payload.languageProbability
              : null,
          seconds: elapsed,
          trimmed,
        });
        setVoiceStatus("review");
      } catch (caught) {
        if (attempt !== attemptRef.current || caught?.name === "AbortError") return;

        const unreachable = caught instanceof TypeError; // fetch() itself failed
        setError({
          code: unreachable ? "SERVER_UNREACHABLE" : caught?.code || "TRANSCRIBE_FAILED",
          message: unreachable
            ? "Could not reach the Mol-Bhav server."
            : caught?.message || "Could not transcribe that recording.",
          hint: unreachable
            ? "Make sure the backend is running, then hold the mic and try again."
            : caught?.hint || "Hold the mic and try again.",
        });
        setVoiceStatus("error");
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [clearTick, closeAudioAnalysis, setVoiceStatus],
  );

  const beginRecording = useCallback(
    async (attempt) => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof window.MediaRecorder === "undefined"
      ) {
        if (attempt !== attemptRef.current) return;
        holdRef.current = false;
        setError({
          code: "VOICE_UNSUPPORTED",
          message: "Voice input isn’t available in this browser.",
          hint: "Open Mol-Bhav on localhost or HTTPS in a recent browser, or type your line below.",
        });
        setVoiceStatus("error");
        return;
      }

      // Reuse an already-granted live stream so recording starts instantaneously (0 ms).
      let stream = streamRef.current;
      const streamAlive =
        stream && stream.getAudioTracks().some((track) => track.readyState === "live" && !track.muted);

      if (!streamAlive) {
        if (stream) stopStream();
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (caught) {
          if (attempt !== attemptRef.current) return;
          holdRef.current = false;
          handsFreeRef.current = false;
          const name = caught?.name || "";
          let message = "Could not start the microphone.";
          let hint = "Check your microphone, then try again.";
          if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
            message = "Microphone permission was blocked.";
            hint = "Allow microphone access for this site in your browser’s address bar, then try again.";
          } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
            message = "No microphone was found.";
            hint = "Connect a microphone (or check your system input), then try again.";
          } else if (name === "NotReadableError" || name === "TrackStartError") {
            message = "Your microphone is busy in another app.";
            hint = "Close the other app using the mic, then try again.";
          }
          setError({ code: `MIC_${name || "ERROR"}`, message, hint });
          setVoiceStatus("error");
          return;
        }
        // If this attempt was explicitly cancelled while permission was open, stop the new stream cleanly.
        if (attempt !== attemptRef.current) {
          for (const track of stream.getTracks()) {
            try {
              track.stop();
            } catch {
              // Already stopped.
            }
          }
          return;
        }
        streamRef.current = stream;
      }

      if (attempt !== attemptRef.current) {
        return;
      }

      // If the user lifted/moved their finger while clicking "Allow", keep going in
      // hands-free mode so recording starts IMMEDIATELY instead of dropping their speech!
      if (!holdRef.current) {
        handsFreeRef.current = true;
      }

      chunksRef.current = [];

      let recorder;
      try {
        const preferred = pickRecorderMimeType();
        try {
          recorder = preferred
            ? new window.MediaRecorder(stream, { mimeType: preferred })
            : new window.MediaRecorder(stream);
        } catch {
          recorder = new window.MediaRecorder(stream);
        }
      } catch {
        stopStream();
        holdRef.current = false;
        if (attempt !== attemptRef.current) return;
        setError({
          code: "RECORDER_UNSUPPORTED",
          message: "This browser could not start a recording.",
          hint: "Try Chrome, Safari, Edge or Firefox — or type your line below.",
        });
        setVoiceStatus("error");
        return;
      }

      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = (event) => {
        if (attempt !== attemptRef.current) return;
        attemptRef.current += 1; // Makes any following onstop a no-op.
        clearTick();
        holdRef.current = false;
        stopStream();
        chunksRef.current = [];
        if (recorderRef.current === recorder) recorderRef.current = null;
        setError({
          code: "RECORDING_FAILED",
          message: "The recording stopped unexpectedly.",
          hint:
            event?.error?.name === "NotAllowedError"
              ? "Microphone permission was blocked. Allow it in your browser, then hold the mic and try again."
              : "Check that no other app is using your microphone, then hold the mic and try again.",
        });
        setVoiceStatus("error");
      };
      recorder.onstop = () => {
        finishRecording(attempt, recorder);
      };

      try {
        // Flush chunks every 250ms so quick releases and Safari always have audio bytes.
        recorder.start(250);
      } catch {
        stopStream();
        recorderRef.current = null;
        holdRef.current = false;
        handsFreeRef.current = false;
        if (attempt !== attemptRef.current) return;
        setError({
          code: "RECORDING_FAILED",
          message: "The recording could not start.",
          hint: "Check your microphone, then hold or tap the mic button and try again.",
        });
        setVoiceStatus("error");
        return;
      }

      startedAtRef.current = Date.now();
      elapsedRef.current = 0;
      maxLevelRef.current = 0;
      levelReadingsRef.current = 0;
      setSeconds(0);
      setError(null);
      setResult(null);
      setVoiceStatus("recording");
      onRecordStartRef.current?.(); // Pause Ramu Kaka so the mic hears only the player.

      // Optional loudness meter for the silence check. Not connected to the
      // speakers, so it never echoes the microphone. If Web Audio is blocked or
      // suspended, the recording still works and the silence check is skipped.
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const context = new AudioCtx();
          const analyser = context.createAnalyser();
          analyser.fftSize = 2048;
          const source = context.createMediaStreamSource(stream);
          source.connect(analyser);
          if (context.state === "suspended") context.resume().catch(() => {});
          audioContextRef.current = context;
          analyserRef.current = analyser;
          samplesRef.current = new Float32Array(analyser.fftSize);
        }
      } catch {
        // Loudness meter is best-effort only.
      }

      clearTick();
      tickRef.current = window.setInterval(() => {
        if (attempt !== attemptRef.current) return;
        const elapsed = (Date.now() - startedAtRef.current) / 1000;
        elapsedRef.current = Math.min(elapsed, maxSecondsRef.current);
        setSeconds(elapsedRef.current);

        const context = audioContextRef.current;
        const analyser = analyserRef.current;
        const samples = samplesRef.current;
        if (context && context.state === "running" && analyser && samples) {
          try {
            analyser.getFloatTimeDomainData(samples);
            let sum = 0;
            for (let index = 0; index < samples.length; index += 1) {
              const value = samples[index];
              sum += value * value;
            }
            const rms = Math.sqrt(sum / samples.length);
            levelReadingsRef.current += 1;
            if (rms > maxLevelRef.current) maxLevelRef.current = rms;
          } catch {
            // Level analysis is optional.
          }
        }

        if (elapsed >= maxSecondsRef.current) {
          // Sarvam accepts up to 30 seconds per clip, so stop a little early.
          clearTick();
          holdRef.current = false;
          try {
            if (recorder.state === "recording") recorder.stop();
          } catch {
            // onstop/onerror already handled cleanup.
          }
        }
      }, TICK_MS);
    },
    [clearTick, finishRecording, setVoiceStatus, stopStream],
  );

  const startHold = useCallback(() => {
    if (blockedRef.current) return;

    // If currently recording in hands-free mode (e.g. after permission popup or quick tap),
    // pressing the button again cleanly stops and transcribes!
    if (statusRef.current === "recording") {
      handsFreeRef.current = false;
      holdRef.current = false;
      const recorder = recorderRef.current;
      if (recorder && recorder.state === "recording") {
        try {
          recorder.stop();
        } catch {
          // onstop/onerror already handled cleanup.
        }
      }
      return;
    }

    if (BUSY_STATUSES.has(statusRef.current)) return;
    holdRef.current = true;
    handsFreeRef.current = false;
    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;
    elapsedRef.current = 0;
    maxLevelRef.current = 0;
    levelReadingsRef.current = 0;
    setSeconds(0);
    setError(null);
    setNotice(null);
    setResult(null);
    setVoiceStatus("requesting");
    void beginRecording(attempt);
  }, [beginRecording, setVoiceStatus]);

  const endHold = useCallback(() => {
    holdRef.current = false;
    if (statusRef.current === "requesting") {
      // Finger lifted while waiting for the browser mic prompt: DO NOT cancel!
      // Switch to hands-free so recording starts automatically the instant "Allow" is clicked.
      handsFreeRef.current = true;
      return;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state === "recording") {
      const elapsed = (Date.now() - startedAtRef.current) / 1000;
      if (handsFreeRef.current) return; // Wait for explicit Stop tap.
      if (elapsed < MIN_RECORDING_SECONDS) {
        // Quick tap! Keep recording hands-free so user can speak naturally and tap to stop.
        handsFreeRef.current = true;
        return;
      }
      try {
        recorder.stop();
      } catch {
        // onstop/onerror already handled cleanup.
      }
    }
  }, []);

  // Stops everything and goes back to idle. Safe to call in any state.
  const cancel = useCallback(() => {
    attemptRef.current += 1;
    holdRef.current = false;
    clearTick();

    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // Already stopped.
      }
    }

    chunksRef.current = [];
    stopStream();
    abortRequest();
    elapsedRef.current = 0;
    setSeconds(0);
    setResult(null);
    setError(null);
    setNotice(null);
    setVoiceStatus("idle");
  }, [abortRequest, clearTick, setVoiceStatus, stopStream]);

  // Clears a finished transcript note or error without touching an active recording.
  const dismiss = useCallback(() => {
    if (BUSY_STATUSES.has(statusRef.current)) return;
    setResult(null);
    setError(null);
    setNotice(null);
    setSeconds(0);
    setVoiceStatus("idle");
  }, [setVoiceStatus]);

  // Clears a review/error and shows a short "hold the mic" reminder instead.
  const remind = useCallback(() => {
    if (BUSY_STATUSES.has(statusRef.current)) return;
    setResult(null);
    setError(null);
    setSeconds(0);
    setNotice({
      code: "MIC_READY",
      message: "Ready when you are.",
      hint: "Hold the mic button while you say your line, then let go.",
    });
    setVoiceStatus("idle");
  }, [setVoiceStatus]);

  // Leaving the page mid-recording stops the mic and aborts any upload.
  useEffect(
    () => () => {
      attemptRef.current += 1;
      holdRef.current = false;
      if (tickRef.current !== null) window.clearInterval(tickRef.current);
      tickRef.current = null;

      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          // Already stopped.
        }
      }

      const controller = abortRef.current;
      abortRef.current = null;
      if (controller) controller.abort();

      closeAudioAnalysis();

      const stream = streamRef.current;
      streamRef.current = null;
      if (stream) {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // Already stopped.
          }
        }
      }
    },
    [closeAudioAnalysis],
  );

  return {
    status,
    seconds,
    result,
    error,
    notice,
    busy: BUSY_STATUSES.has(status),
    startHold,
    endHold,
    cancel,
    dismiss,
    remind,
  };
}
