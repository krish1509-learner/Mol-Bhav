import { useCallback, useEffect, useRef, useState } from "react";

import { CheckIcon, MicIcon, RetryIcon, SendIcon } from "./components/Icons.jsx";
import VoiceNote from "./components/VoiceNote.jsx";

const MAX_CHARS = 500;

// Speaker IDs must match server/src/sarvam.js (bulbul:v4-flash Marathi personas).
const VOICES = [
  { id: "nilesh_mr_conversation", name: "Nilesh", style: "conversational" },
  { id: "mukul_mr_stories", name: "Mukul", style: "storyteller" },
  { id: "ishita_mr_conversational", name: "Ishita", style: "conversational" },
  { id: "neha_mr_narration", name: "Neha", style: "narrator" },
];

// Starter lines for the very first turn. Tapping one fills the input so the
// learner can read the Hindi meaning before sending.
const STARTERS = [
  {
    id: "greet",
    marathi: "नमस्कार काका! टोमॅटो किती रुपये किलो?",
    hindi: "नमस्ते काका! टमाटर कितने रुपये किलो?",
  },
  {
    id: "bargain",
    marathi: "भाव थोडा कमी करा, काका.",
    hindi: "भाव थोड़ा कम कर दीजिए, काका।",
  },
  {
    id: "offer",
    marathi: "तीस रुपये किलोला द्याल का?",
    hindi: "तीस रुपये किलो में देंगे क्या?",
  },
];

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

// Turns the server's { error: { code, message, hint } } shape into a real Error.
function apiError(payload, fallbackMessage, fallbackHint) {
  const error = new Error(payload?.error?.message || fallbackMessage);
  error.code = payload?.error?.code || null;
  error.hint = payload?.error?.hint || fallbackHint;
  return error;
}

function PipelineStep({ number, title, children }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-forest/15 bg-paper font-display text-xs font-semibold text-forest">
        {number}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-bold leading-tight text-forest">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-soft">{children}</p>
      </div>
    </div>
  );
}

export default function App() {
  // ——— Conversation state ———
  const [conversation, setConversation] = useState(null);
  const [starting, setStarting] = useState(true);
  const [sending, setSending] = useState(false);
  const [pendingText, setPendingText] = useState(null);
  const [text, setText] = useState("");
  const [startError, setStartError] = useState(null);
  const [sendError, setSendError] = useState(null);

  // ——— Voice state (one HTMLAudioElement plays one clip at a time) ———
  const [speaker, setSpeaker] = useState(VOICES[0].id);
  const [clips, setClips] = useState({}); // messageId -> { status, url?, error? }
  const [activeClipId, setActiveClipId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef(null);
  const textareaRef = useRef(null);
  const threadRef = useRef(null);

  const clipsRef = useRef({});
  const controllersRef = useRef(new Map()); // messageId -> AbortController for in-flight TTS
  const activeClipIdRef = useRef(null);
  const speakerRef = useRef(VOICES[0].id);
  const roundSeqRef = useRef(0);
  const didInitRef = useRef(false);

  // ───────────────────────────────────────────────────────────────────────────
  // Voice notes: fetch each shopkeeper line from /api/tts once, cache it as a
  // blob URL, and play it through the single <audio> element at the bottom.
  // ───────────────────────────────────────────────────────────────────────────

  const setClipState = useCallback((id, next) => {
    const nextClips = { ...clipsRef.current };
    if (next === null) delete nextClips[id];
    else nextClips[id] = next;
    clipsRef.current = nextClips;
    setClips(nextClips);
  }, []);

  // Stops playback and forgets which clip is loaded. Cached clips stay ready.
  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) audio.pause();
    activeClipIdRef.current = null;
    setActiveClipId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  // Aborts recordings, revokes blob URLs, and stops playback (used for a new round or voice).
  const cleanupVoice = useCallback(() => {
    for (const controller of controllersRef.current.values()) controller.abort();
    controllersRef.current.clear();
    for (const clip of Object.values(clipsRef.current)) {
      if (clip?.url) URL.revokeObjectURL(clip.url);
    }
    clipsRef.current = {};
    setClips({});

    activeClipIdRef.current = null;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    setActiveClipId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const playClipUrl = useCallback(async (clipId, url) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    activeClipIdRef.current = clipId;
    setActiveClipId(clipId);
    setCurrentTime(0);
    setDuration(0);
    audio.src = url;
    try {
      await audio.play();
    } catch {
      // Autoplay blocked or interrupted — the voice bar stays ready with a Play button.
      if (activeClipIdRef.current === clipId) setIsPlaying(false);
    }
  }, []);

  const playClip = useCallback(
    async (message, { autoplay = true } = {}) => {
      const { id, marathi } = message;
      const audio = audioRef.current;
      if (!audio || !id || !marathi) return;

      const existing = clipsRef.current[id];
      if (existing?.status === "loading") return;

      // Only one voice clip at a time: cancel any other in-flight recording.
      for (const [otherId, otherController] of [...controllersRef.current.entries()]) {
        if (otherId === id) continue;
        otherController.abort();
        controllersRef.current.delete(otherId);
        setClipState(otherId, { status: "idle" });
      }

      // Already recorded: toggle (same clip) or switch to it (another clip).
      if (existing?.status === "ready" && existing.url) {
        if (activeClipIdRef.current === id) {
          if (audio.paused) {
            if (audio.ended) audio.currentTime = 0;
            try {
              await audio.play();
            } catch {
              setIsPlaying(false);
            }
          } else {
            audio.pause();
          }
        } else {
          await playClipUrl(id, existing.url);
        }
        return;
      }

      // Not recorded yet (idle or previous error): ask our server for fresh audio.
      stopPlayback();
      controllersRef.current.get(id)?.abort();
      const controller = new AbortController();
      controllersRef.current.set(id, controller);
      setClipState(id, { status: "loading" });

      try {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: marathi, speaker: speakerRef.current }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const payload = await readJson(response);
          throw apiError(
            payload,
            `Voice generation failed (server responded with ${response.status}).`,
            "Check the server terminal for the exact error, then tap play to try again.",
          );
        }

        const blob = await response.blob();
        if (!blob.size) {
          throw apiError(null, "The server returned empty audio.", "Tap play to try again.");
        }

        if (controllersRef.current.get(id) !== controller) return; // Cancelled meanwhile.
        controllersRef.current.delete(id);

        const url = URL.createObjectURL(blob);
        setClipState(id, { status: "ready", url });
        if (autoplay) await playClipUrl(id, url);
      } catch (caught) {
        if (controllersRef.current.get(id) !== controller) return; // Cancelled meanwhile.
        controllersRef.current.delete(id);
        if (caught?.name === "AbortError") return;

        const unreachable = caught instanceof TypeError; // fetch() itself failed
        setClipState(id, {
          status: "error",
          error: {
            message: unreachable
              ? "Could not reach the Mol-Bhav server."
              : caught?.message || "Voice generation failed.",
            hint: unreachable
              ? "Make sure the backend is running, then tap play to try again."
              : caught?.hint || "Check the server terminal, then tap play to try again.",
          },
        });
      }
    },
    [playClipUrl, setClipState, stopPlayback],
  );

  const handleAudioPlay = useCallback(() => setIsPlaying(true), []);
  const handleAudioPause = useCallback(() => setIsPlaying(false), []);

  const handleAudioTimeUpdate = useCallback((event) => {
    setCurrentTime(event.currentTarget.currentTime);
  }, []);

  const handleAudioLoadedMetadata = useCallback((event) => {
    const value = Number(event.currentTarget.duration);
    setDuration(Number.isFinite(value) ? value : 0);
  }, []);

  const handleAudioEnded = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    const audio = audioRef.current;
    if (audio) audio.currentTime = 0;
  }, []);

  const handleAudioError = useCallback(() => {
    const id = activeClipIdRef.current;
    const audio = audioRef.current;
    if (!id || !audio) return; // Ignore cleanup noise.

    const clip = clipsRef.current[id];
    if (clip?.url) URL.revokeObjectURL(clip.url);
    setClipState(id, {
      status: "error",
      error: { message: "The audio could not be played.", hint: "Tap play to record Ramu Kaka’s line again." },
    });

    activeClipIdRef.current = null;
    audio.removeAttribute("src");
    setActiveClipId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [setClipState]);

  function handleSeek(nextTime) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  function handleSpeakerChange(nextSpeaker) {
    if (nextSpeaker === speakerRef.current) return;
    speakerRef.current = nextSpeaker;
    setSpeaker(nextSpeaker);
    cleanupVoice(); // Recorded clips are cleared; press play to hear them in the new voice.
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Conversation: start a round, send a line, keep history on the server.
  // ───────────────────────────────────────────────────────────────────────────

  const startNewRound = useCallback(async () => {
    const seq = roundSeqRef.current + 1;
    roundSeqRef.current = seq;
    setStarting(true);
    setStartError(null);
    setSendError(null);

    try {
      const response = await fetch("/api/conversation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const payload = await readJson(response);
      if (!response.ok || !payload?.conversation) {
        throw apiError(
          payload,
          `Could not open Ramu Kaka’s stall (server responded with ${response.status}).`,
          "Check that the backend is running, then try again.",
        );
      }
      if (seq !== roundSeqRef.current) return; // A newer round request replaced this one.

      cleanupVoice();
      setConversation(payload.conversation);
      setStarting(false);
      setSending(false);
      setPendingText(null);
      setText("");
      setStartError(null);
      setSendError(null);
    } catch (caught) {
      if (seq !== roundSeqRef.current) return;
      const unreachable = caught instanceof TypeError;
      setStarting(false);
      setStartError({
        scope: "start",
        code: unreachable ? "SERVER_UNREACHABLE" : caught?.code || "START_FAILED",
        message: unreachable
          ? "Could not reach the Mol-Bhav server."
          : caught?.message || "Could not open Ramu Kaka’s stall.",
        hint: unreachable
          ? "Make sure the backend is running (npm run dev in the project folder), then try again."
          : caught?.hint || "Check the server terminal, then try again.",
      });
    }
  }, [cleanupVoice]);

  async function submitLine(rawText) {
    const cleanText = rawText.replace(/\s+/g, " ").trim();
    if (!cleanText || !conversation || conversation.status !== "active" || sending || starting) return;

    setSending(true);
    setPendingText(cleanText);
    setSendError(null);
    setStartError(null);
    setText("");

    try {
      const response = await fetch(`/api/conversation/${conversation.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanText }),
      });
      const payload = await readJson(response);

      if (!response.ok) {
        throw apiError(
          payload,
          `Ramu Kaka could not answer (server responded with ${response.status}).`,
          "Wait a moment, then try sending your line again.",
        );
      }
      if (!payload?.conversation) {
        throw apiError(null, "Ramu Kaka’s reply came back empty.", "Try sending your line again.");
      }

      setConversation(payload.conversation);
      setPendingText(null);
      setSending(false);

      // Auto-record and auto-play Ramu Kaka's new reply.
      if (payload.reply) playClip(payload.reply, { autoplay: true });
    } catch (caught) {
      const unreachable = caught instanceof TypeError;
      const code = unreachable ? "SERVER_UNREACHABLE" : caught?.code || "REQUEST_FAILED";

      setPendingText(null);
      setSending(false);
      setSendError({
        scope: "send",
        code,
        message: unreachable ? "Could not reach the Mol-Bhav server." : caught?.message || "Ramu Kaka could not answer.",
        hint: unreachable
          ? "Make sure the backend is running, then press Try again."
          : caught?.hint || "Try sending your line again.",
      });
      setText(cleanText); // Restore the player's line so nothing is lost.

      // If the server says the round is already over, sync our copy of the round.
      if (code === "ROUND_OVER") {
        try {
          const res = await fetch(`/api/conversation/${conversation.id}`);
          if (res.ok) {
            const data = await readJson(res);
            if (data?.conversation) setConversation(data.conversation);
          }
        } catch {
          // Keep the error banner; the New round button still works.
        }
      }

      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    submitLine(text);
  }

  function handleTextKeyDown(event) {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return; // Let IME users finish composing.
    event.preventDefault();
    submitLine(text);
  }

  function handleStarter(starter) {
    if (sending || starting) return;
    setText(starter.marathi);
    setStartError(null);
    setSendError(null);
    requestAnimationFrame(() => {
      const input = textareaRef.current;
      if (!input) return;
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    });
  }

  // Open Ramu Kaka's stall once on mount (the ref guard survives React StrictMode).
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    startNewRound();
  }, [startNewRound]);

  // If the page unmounts mid-recording, cancel requests and free blob URLs.
  useEffect(
    () => () => {
      for (const controller of controllersRef.current.values()) controller.abort();
      controllersRef.current.clear();
      for (const clip of Object.values(clipsRef.current)) {
        if (clip?.url) URL.revokeObjectURL(clip.url);
      }
      clipsRef.current = {};
    },
    [],
  );

  // Keep the newest message / thinking bubble in view inside the thread.
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [conversation?.id, conversation?.messages?.length, pendingText, sending, starting]);

  // ───────────────────────────────────────────────────────────────────────────
  // Derived view values
  // ───────────────────────────────────────────────────────────────────────────

  const messages = conversation?.messages ?? [];
  const turnNumber = conversation?.turnNumber ?? 0;
  const maxTurns = conversation?.maxTurns ?? 8;
  const askPrice = conversation?.askPrice ?? 40;
  const scene = conversation?.scene;
  const item = scene?.item ?? {
    marathi: "टोमॅटो",
    hindi: "टमाटर",
    english: "Tomatoes",
    unitMarathi: "किलो",
    unitHindi: "किलो",
  };
  const stallName = scene?.stallName ?? "श्री राम भाजी मंडई";
  const shopkeeper = scene?.shopkeeperName ?? "रामू काका";
  const isFinished = conversation?.status === "finished";
  const isActiveRound = conversation?.status === "active";
  const showStarters = Boolean(conversation) && isActiveRound && turnNumber === 0 && !sending && !starting;
  const canSend = Boolean(conversation) && isActiveRound && !sending && !starting && text.trim().length > 0;

  const bannerError = startError ?? sendError;
  const needsNewRound = Boolean(
    sendError && !startError && ["ROUND_OVER", "CONVERSATION_NOT_FOUND"].includes(sendError.code),
  );
  const bannerActionLabel = needsNewRound ? "New round" : "Try again";

  let stallLabel = "At the stall";
  let stallDot = "bg-leaf";
  let stallBusy = false;
  if (starting) {
    stallLabel = conversation ? "Opening a new round" : "Opening the stall";
    stallDot = "bg-marigold";
    stallBusy = true;
  } else if (sending) {
    stallLabel = "Ramu Kaka is thinking";
    stallDot = "bg-marigold";
    stallBusy = true;
  } else if (isFinished) {
    stallLabel = "Round over";
    stallDot = "bg-ink-soft/50";
  } else if (isPlaying) {
    stallLabel = "Ramu Kaka is speaking";
    stallDot = "bg-leaf";
    stallBusy = true;
  }

  return (
    <div className="page-backdrop min-h-screen">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col">
        <header className="flex items-center justify-between gap-2 px-5 pb-2 pt-6 sm:gap-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-forest pb-1 text-[19px] font-extrabold leading-none text-marigold shadow-[0_10px_20px_-10px_rgba(23,63,43,0.8)] sm:h-11 sm:w-11 sm:text-[21px]">
              मो
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 sm:gap-2">
                <p className="whitespace-nowrap font-display text-[20px] font-semibold leading-none tracking-tight text-forest sm:text-[22px]">
                  Mol-Bhav
                </p>
                <span className="hidden whitespace-nowrap text-[13px] font-semibold text-ink-soft min-[350px]:inline sm:text-sm">
                  मोल-भाव
                </span>
              </div>
              <p className="mt-1 whitespace-nowrap text-[9px] font-bold uppercase tracking-[0.15em] text-ink-soft/80 sm:text-[10px] sm:tracking-[0.2em]">
                Bargain · Learn · Belong
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-card/70 px-3.5 py-1.5 text-xs font-bold text-ink-soft sm:inline-flex">
              हिंदी <span className="text-ink-soft/50">→</span> मराठी
            </span>
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-forest px-3 py-1.5 text-[11px] font-bold text-paper sm:px-3.5 sm:text-xs">
              Scene 01 / 02
            </span>
          </div>
        </header>

        <main className="grid flex-1 gap-5 px-5 pb-5 pt-4 sm:px-8 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:gap-6 lg:pt-6">
          {/* ——— Left: the market conversation stage ——— */}
          <section
            aria-label="Bargain with Ramu Kaka"
            className="flex animate-fade-up flex-col overflow-hidden rounded-[28px] border border-line/80 bg-card shadow-[0_24px_60px_-32px_rgba(23,63,43,0.35)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line/70 bg-paper/60 px-5 py-5 sm:px-7">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft/85">Scene 01 · भाजी मंडई</p>
                <h1 className="mt-1 font-display text-[27px] font-semibold leading-tight tracking-tight text-forest sm:text-[32px]">
                  The vegetable stall
                </h1>
              </div>
              <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-bold text-ink-soft">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${stallDot} ${stallBusy ? "animate-pulse" : ""}`}
                  aria-hidden="true"
                />
                {stallLabel}
              </span>
            </div>

            <div className="flex items-center gap-4 px-5 pt-5 sm:px-7 sm:pt-6">
              <div className="relative h-16 w-16 shrink-0">
                {isPlaying && (
                  <span
                    className="absolute -inset-1 animate-halo rounded-[22px] border-2 border-marigold"
                    aria-hidden="true"
                  />
                )}
                <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-forest/10 bg-marigold pb-1.5 text-forest shadow-[inset_0_-3px_0_rgba(23,63,43,0.14)]">
                  <span className="text-[21px] font-extrabold leading-none">रामू</span>
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <h2 className="font-display text-xl font-semibold leading-tight text-forest">Ramu Kaka</h2>
                  <span className="text-base font-semibold text-ink-soft">· {shopkeeper}</span>
                </div>
                <p className="mt-0.5 text-sm font-medium text-ink-soft">Vegetable seller · {stallName}</p>
              </div>

              <div className="ml-auto hidden shrink-0 flex-col items-end xl:flex">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-soft/70">
                  Today at the stall
                </span>
                <span className="mt-0.5 text-sm font-bold text-forest">
                  <span lang="mr">{item.marathi}</span> · ₹{askPrice} / किलो
                </span>
              </div>
            </div>

            {/* ——— The conversation thread ——— */}
            <div className="relative mx-4 mb-5 mt-5 flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-3xl border border-line/70 bg-[#fbf5ea] sm:mx-6">
              <div
                className="pointer-events-none absolute inset-0 opacity-60"
                style={{
                  backgroundImage: "radial-gradient(rgba(23, 63, 43, 0.09) 1px, transparent 1px)",
                  backgroundSize: "18px 18px",
                }}
                aria-hidden="true"
              />

              <div
                ref={threadRef}
                role="log"
                aria-live="polite"
                aria-relevant="additions text"
                aria-label="Conversation with Ramu Kaka"
                className="thread-scroll relative max-h-[min(58vh,560px)] min-h-[280px] flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6"
              >
                {!conversation ? (
                  <div className="flex min-h-[220px] flex-col items-center justify-center px-2 text-center">
                    {starting ? (
                      <>
                        <span
                          className="h-8 w-8 animate-spin rounded-full border-[3px] border-forest/20 border-t-forest"
                          aria-hidden="true"
                        />
                        <p className="mt-4 font-display text-lg font-semibold text-forest">
                          Opening Ramu Kaka’s stall…
                        </p>
                        <p className="mt-1 text-sm text-ink-soft">
                          Waking the shopkeeper and setting today’s ₹{askPrice} ask.
                        </p>
                      </>
                    ) : startError ? (
                      <div
                        role="alert"
                        className="max-w-sm animate-pop rounded-2xl border border-chili/25 bg-white/85 px-5 py-5"
                      >
                        <span
                          className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-chili text-base font-extrabold text-white"
                          aria-hidden="true"
                        >
                          !
                        </span>
                        <p className="mt-3 text-base font-bold text-chili-deep">{startError.message}</p>
                        {startError.hint && (
                          <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{startError.hint}</p>
                        )}
                        <button
                          type="button"
                          onClick={startNewRound}
                          disabled={starting}
                          className="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-forest px-4 text-sm font-bold text-paper transition hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-50"
                        >
                          <RetryIcon />
                          Try again
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <div className="mb-4 flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft/65">
                      <span className="h-px flex-1 bg-line/80" aria-hidden="true" />
                      <span>आज · Today at the stall</span>
                      <span className="h-px flex-1 bg-line/80" aria-hidden="true" />
                    </div>

                    <div className="space-y-4">
                      {messages.map((message) => {
                        if (message.role === "player") {
                          return (
                            <div key={message.id} className="flex animate-pop flex-col items-end gap-1">
                              <span className="px-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft/70">
                                You · तुम्ही
                              </span>
                              <div className="max-w-[92%] rounded-3xl rounded-tr-md bg-forest px-4 py-3 text-paper shadow-[0_16px_36px_-22px_rgba(23,63,43,0.9)] sm:max-w-[82%] sm:px-5">
                                <p className="whitespace-pre-wrap break-words text-[16px] font-semibold leading-relaxed sm:text-[17px]">
                                  {message.text}
                                </p>
                              </div>
                            </div>
                          );
                        }

                        const clip = clips[message.id] ?? { status: "idle" };
                        const clipIsActive = activeClipId === message.id;

                        return (
                          <div key={message.id} className="flex animate-pop flex-col items-start gap-1">
                            <span className="px-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft/70">
                              रामू काका · Ramu Kaka
                            </span>
                            <div
                              className={`max-w-[95%] rounded-3xl rounded-tl-md border bg-white px-4 py-3.5 shadow-[0_14px_34px_-24px_rgba(23,63,43,0.45)] transition-colors duration-300 sm:max-w-[88%] sm:px-5 sm:py-4 ${
                                clipIsActive && isPlaying ? "border-marigold" : "border-line/80"
                              }`}
                            >
                              <p
                                lang="mr"
                                className="break-words text-[21px] font-semibold leading-[1.5] text-ink sm:text-[23px]"
                              >
                                {message.marathi}
                              </p>

                              <p
                                lang="hi"
                                className="mt-3 border-t border-dashed border-line pt-2.5 text-[14px] leading-relaxed text-ink-soft sm:text-[15px]"
                              >
                                <span className="mr-2 inline-block rounded-md bg-paper px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft">
                                  हिंदी
                                </span>
                                {message.hindi}
                              </p>

                              <VoiceNote
                                clip={clip}
                                isActive={clipIsActive}
                                isPlaying={clipIsActive && isPlaying}
                                currentTime={clipIsActive ? currentTime : 0}
                                duration={clipIsActive ? duration : 0}
                                onToggle={() => playClip(message, { autoplay: true })}
                                onSeek={handleSeek}
                              />
                            </div>
                          </div>
                        );
                      })}

                      {pendingText && (
                        <div className="flex animate-pop flex-col items-end gap-1">
                          <span className="px-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft/70">
                            You · भेज रहे हैं…
                          </span>
                          <div className="max-w-[92%] rounded-3xl rounded-tr-md bg-forest/90 px-4 py-3 text-paper shadow-[0_16px_36px_-22px_rgba(23,63,43,0.9)] sm:max-w-[82%] sm:px-5">
                            <p className="whitespace-pre-wrap break-words text-[16px] font-semibold leading-relaxed sm:text-[17px]">
                              {pendingText}
                            </p>
                          </div>
                        </div>
                      )}

                      {sending && (
                        <div className="flex animate-pop flex-col items-start gap-1" role="status">
                          <span className="px-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft/70">
                            रामू काका · Ramu Kaka
                          </span>
                          <div className="flex items-center gap-3 rounded-3xl rounded-tl-md border border-line/80 bg-white px-4 py-3.5 shadow-[0_14px_34px_-24px_rgba(23,63,43,0.45)]">
                            <span className="flex items-center gap-1" aria-hidden="true">
                              {[0, 1, 2].map((dot) => (
                                <span
                                  key={dot}
                                  className="h-1.5 w-1.5 animate-dot rounded-full bg-leaf"
                                  style={{ animationDelay: `${dot * 160}ms` }}
                                />
                              ))}
                            </span>
                            <span className="text-sm font-semibold leading-snug text-ink-soft">
                              रामू काका विचार करत आहेत…
                              <span className="block text-xs font-medium text-ink-soft/75">
                                Ramu Kaka is thinking
                              </span>
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* ——— Composer (or the round-over card once 8 turns are done) ——— */}
            {conversation &&
              (isFinished ? (
                <div className="border-t border-line/70 bg-paper/45 px-4 py-4 sm:px-6 sm:py-5">
                  <div className="flex flex-col gap-3 rounded-2xl border border-forest/15 bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest text-paper"
                        aria-hidden="true"
                      >
                        <CheckIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-display text-lg font-semibold leading-tight text-forest">Round complete</p>
                        <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                          All {maxTurns} turns are done, so Ramu Kaka has said his goodbye. Start a fresh round to
                          bargain again.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={startNewRound}
                      disabled={starting}
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-forest px-5 text-sm font-bold text-paper shadow-[0_16px_32px_-18px_rgba(23,63,43,0.95)] transition hover:-translate-y-0.5 hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                    >
                      {starting ? (
                        <span
                          className="h-4 w-4 animate-spin rounded-full border-2 border-paper/35 border-t-paper"
                          aria-hidden="true"
                        />
                      ) : (
                        <RetryIcon className="h-4 w-4" />
                      )}
                      {starting ? "Opening…" : "New round"}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="border-t border-line/70 bg-card px-4 py-4 sm:px-6 sm:py-5">
                  {bannerError && (
                    <div
                      role="alert"
                      className="mb-3.5 flex animate-pop items-start gap-3 rounded-2xl border border-chili/25 bg-chili/5 px-3.5 py-3 sm:px-4"
                    >
                      <span
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-chili text-[11px] font-extrabold text-white"
                        aria-hidden="true"
                      >
                        !
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold leading-snug text-chili-deep">{bannerError.message}</p>
                        {bannerError.hint && (
                          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{bannerError.hint}</p>
                        )}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (startError || needsNewRound) startNewRound();
                              else submitLine(text);
                            }}
                            disabled={
                              starting || sending || (!startError && !needsNewRound && !text.trim())
                            }
                            className="inline-flex items-center gap-1.5 rounded-full bg-forest px-3.5 py-1.5 text-xs font-bold text-paper transition hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {bannerActionLabel === "Try again" && <RetryIcon className="h-3.5 w-3.5" />}
                            {bannerActionLabel}
                          </button>
                          <button
                            type="button"
                            onClick={() => (startError ? setStartError(null) : setSendError(null))}
                            className="rounded-full px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-paper hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {showStarters && !bannerError && (
                    <div className="mb-4">
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-soft/80">
                        Try a starter line{" "}
                        <span className="font-semibold normal-case tracking-normal text-ink-soft/65">
                          · tap to fill, then press Send
                        </span>
                      </p>
                      <div className="mt-2 flex flex-col gap-2">
                        {STARTERS.map((starter) => (
                          <button
                            key={starter.id}
                            type="button"
                            onClick={() => handleStarter(starter)}
                            disabled={sending || starting}
                            className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-paper/50 px-3.5 py-2.5 text-left transition hover:border-leaf/40 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span className="min-w-0">
                              <span lang="mr" className="block text-[15px] font-semibold leading-snug text-forest">
                                {starter.marathi}
                              </span>
                              <span lang="hi" className="mt-0.5 block text-xs font-medium leading-snug text-ink-soft">
                                {starter.hindi}
                              </span>
                            </span>
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-card text-base font-bold leading-none text-leaf transition group-hover:border-leaf group-hover:bg-leaf group-hover:text-paper"
                              aria-hidden="true"
                            >
                              +
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-end gap-2.5">
                    <div className="min-w-0 flex-1 rounded-2xl border border-line bg-paper/50 transition focus-within:border-leaf focus-within:bg-white focus-within:ring-4 focus-within:ring-leaf/10">
                      <textarea
                        ref={textareaRef}
                        id="player-line"
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        onKeyDown={handleTextKeyDown}
                        maxLength={MAX_CHARS}
                        rows={2}
                        disabled={sending || starting}
                        placeholder="Type in Marathi, Hindi or Hinglish…"
                        aria-label="Your line for Ramu Kaka"
                        className="block min-h-[52px] w-full resize-none rounded-2xl bg-transparent px-3.5 pt-3 text-[16px] font-semibold leading-relaxed text-ink outline-none placeholder:font-medium placeholder:text-ink-soft/45 disabled:opacity-60 sm:text-[17px]"
                      />
                      <div className="flex items-center justify-between gap-2 px-3.5 pb-2 text-[11px] font-semibold text-ink-soft/75">
                        <span className="inline-flex items-center gap-1.5">
                          <MicIcon className="h-3.5 w-3.5" />
                          Voice input · Milestone 4
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {text.length} / {MAX_CHARS}
                        </span>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={!canSend}
                      aria-label={sending ? "Ramu Kaka is thinking" : "Send your line"}
                      className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-2xl bg-forest text-paper shadow-[0_14px_28px_-16px_rgba(23,63,43,0.95)] transition duration-200 hover:-translate-y-0.5 hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0"
                    >
                      {sending ? (
                        <span
                          className="h-4 w-4 animate-spin rounded-full border-2 border-paper/35 border-t-paper"
                          aria-hidden="true"
                        />
                      ) : (
                        <SendIcon />
                      )}
                    </button>
                  </div>

                  <p className="mt-2.5 text-[11px] font-semibold leading-snug text-ink-soft/75">
                    Press Enter to send · Shift + Enter adds a new line. Short, spoken lines work best.
                  </p>
                </form>
              ))}
          </section>

          {/* ——— Right: the stall ledger ——— */}
          <aside
            aria-label="Stall ledger"
            className="flex animate-fade-up flex-col rounded-[28px] border border-line/80 bg-card p-5 shadow-[0_24px_60px_-36px_rgba(23,63,43,0.45)] [animation-delay:80ms] sm:p-7"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft/85">Stall ledger</span>
              <span className="rounded-full bg-marigold-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-forest">
                AI shopkeeper live
              </span>
            </div>
            <h2 className="mt-2 font-display text-[26px] font-semibold leading-tight tracking-tight text-forest sm:text-[28px]">
              Today’s bargain
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
              Ramu Kaka is live at the stall. You bring Hindi or Marathi; he answers in Marathi, and code keeps the
              price honest.
            </p>

            {/* Item + code-set ask price */}
            <div className="mt-5 rounded-2xl border border-line bg-paper/55 p-4">
              <div className="flex items-center gap-3.5">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-forest/10 bg-marigold pb-1 text-lg font-extrabold text-forest shadow-[inset_0_-3px_0_rgba(23,63,43,0.12)]"
                  aria-hidden="true"
                >
                  टो
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-semibold leading-tight text-forest">
                    <span lang="mr">{item.marathi}</span>
                    <span className="font-sans text-sm font-semibold text-ink-soft"> · {item.hindi}</span>
                  </p>
                  <p className="mt-0.5 text-xs font-semibold leading-snug text-ink-soft">
                    {item.english} · 1 {item.unitMarathi} (kg)
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-[30px] font-semibold leading-none tracking-tight text-forest">
                    ₹{askPrice}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft/80">per kg</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line pt-3">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-soft/80">
                  Ramu Kaka’s ask
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-forest/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-forest">
                  <CheckIcon className="h-3 w-3" />
                  Set by code · not the AI
                </span>
              </div>
            </div>

            {/* 8-turn round progress */}
            <div className="mt-4 rounded-2xl border border-line bg-paper/55 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-bold text-forest">Round progress</h3>
                <span className="text-xs font-bold tabular-nums text-ink-soft">
                  {turnNumber} / {maxTurns} turns
                </span>
              </div>
              <ol
                className="mt-3 flex items-center justify-between gap-1"
                aria-label={`Turn ${turnNumber} of ${maxTurns} used`}
              >
                {Array.from({ length: maxTurns }, (_, index) => {
                  const step = index + 1;
                  const done = step <= turnNumber;
                  const current = step === turnNumber + 1 && isActiveRound;
                  return (
                    <li
                      key={step}
                      aria-current={current ? "step" : undefined}
                      className="flex flex-1 items-center justify-center"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold tabular-nums transition-colors sm:h-7 sm:w-7 sm:text-[11px] ${
                          done
                            ? "bg-forest text-paper"
                            : current
                              ? "border-2 border-marigold bg-marigold-soft text-forest"
                              : "border border-line bg-card text-ink-soft/55"
                        }`}
                      >
                        {done ? <CheckIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : step}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                {isFinished
                  ? `This round is over after ${maxTurns} turns. Start a fresh round to keep bargaining.`
                  : isActiveRound
                    ? `Turn ${Math.min(turnNumber + 1, maxTurns)} is yours. A round ends on a deal, a walk-away, or after turn ${maxTurns}.`
                    : `A round ends on a deal, a walk-away, or after turn ${maxTurns}.`}
              </p>
            </div>

            {/* Voice selector */}
            <fieldset className="mt-4 rounded-2xl border border-line bg-paper/55 p-4">
              <legend className="sr-only">Ramu Kaka’s voice</legend>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-bold text-forest">Ramu Kaka’s voice</h3>
                <span className="text-[11px] font-semibold text-ink-soft/80">Bulbul v4 Flash</span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {VOICES.map((voice) => {
                  const active = speaker === voice.id;
                  return (
                    <button
                      key={voice.id}
                      type="button"
                      onClick={() => handleSpeakerChange(voice.id)}
                      aria-pressed={active}
                      className={`flex min-w-0 flex-col rounded-2xl border px-3.5 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                        active
                          ? "border-forest bg-forest text-paper shadow-[0_8px_16px_-10px_rgba(23,63,43,0.9)]"
                          : "border-line bg-card text-ink hover:border-forest/25 hover:bg-paper"
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-bold">{voice.name}</span>
                        {active && <CheckIcon className="h-3.5 w-3.5 shrink-0 text-marigold" />}
                      </span>
                      <span
                        className={`mt-0.5 truncate text-[11px] font-semibold ${
                          active ? "text-paper/75" : "text-ink-soft/80"
                        }`}
                      >
                        {voice.style}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2.5 text-[11px] font-semibold leading-snug text-ink-soft/80">
                Changing voice clears recorded replies. Press play on any line to hear it in the new voice.
              </p>
            </fieldset>

            {/* New round */}
            <button
              type="button"
              onClick={startNewRound}
              disabled={starting || sending || !conversation}
              className={`mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 ${
                isFinished
                  ? "bg-forest text-paper shadow-[0_16px_32px_-18px_rgba(23,63,43,0.95)] hover:-translate-y-0.5 hover:bg-forest-deep"
                  : "border border-forest/20 bg-paper/60 text-forest hover:border-forest/40 hover:bg-paper"
              }`}
            >
              {starting ? (
                <span
                  className={`h-4 w-4 animate-spin rounded-full border-2 ${
                    isFinished ? "border-paper/35 border-t-paper" : "border-forest/25 border-t-forest"
                  }`}
                  aria-hidden="true"
                />
              ) : (
                <RetryIcon className="h-4 w-4" />
              )}
              {starting ? "Opening Ramu Kaka’s stall…" : isFinished ? "Start a new round" : "New round"}
            </button>

            {/* Guardrail note */}
            <div className="mt-4 rounded-2xl border border-marigold/50 bg-marigold-soft/55 px-4 py-3.5">
              <div className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-forest font-display text-sm font-semibold text-marigold"
                  aria-hidden="true"
                >
                  ₹
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-snug text-forest">Why the AI can’t change the price</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                    The Sarvam model only <strong className="font-bold text-forest">labels</strong> your line and{" "}
                    <strong className="font-bold text-forest">writes</strong> Ramu Kaka’s reply. The ask price and
                    every price decision live in server code (
                    <code className="rounded bg-card/70 px-1 py-0.5 font-mono text-[10px] text-forest">
                      bargaining.js
                    </code>
                    ), so clever prompting can’t talk the shopkeeper into a different price.
                  </p>
                </div>
              </div>
            </div>
          </aside>

          {/* ——— How each turn travels ——— */}
          <section
            aria-label="How each turn is generated"
            className="grid animate-fade-up gap-4 rounded-3xl border border-line/70 bg-card/60 px-5 py-4 [animation-delay:160ms] sm:grid-cols-2 sm:gap-5 sm:px-7 lg:col-span-2 lg:grid-cols-4"
          >
            <PipelineStep number="01" title="You type a line">
              In Marathi, Hindi, Hinglish or romanized letters. Short, spoken lines work best.
            </PipelineStep>
            <PipelineStep number="02" title="Sarvam labels the turn">
              <span lang="en">
                <code className="rounded bg-paper px-1 py-0.5 font-mono text-[10.5px] text-forest">
                  sarvam-105b-conversations
                </code>{" "}
                reads your intent, offer, politeness and reason — nothing else.
              </span>
            </PipelineStep>
            <PipelineStep number="03" title="Code sets the price">
              <code className="rounded bg-paper px-1 py-0.5 font-mono text-[10.5px] text-forest">bargaining.js</code>{" "}
              decides what Ramu Kaka may charge or accept. The model never does.
            </PipelineStep>
            <PipelineStep number="04" title="Ramu Kaka answers">
              The model writes short Marathi using only the allowed price; Bulbul gives it a voice.
            </PipelineStep>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 px-5 pb-6 pt-1 text-[11px] font-semibold text-ink-soft/70 sm:px-8">
          <span>Mol-Bhav · Learn Indian languages by bargaining.</span>
          <span>Hindi → Marathi · Vegetable stall</span>
        </footer>
      </div>

      {/* Hidden audio engine. One clip plays at a time; the source is set imperatively. */}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={handleAudioLoadedMetadata}
        onTimeUpdate={handleAudioTimeUpdate}
        onPlay={handleAudioPlay}
        onPause={handleAudioPause}
        onEnded={handleAudioEnded}
        onError={handleAudioError}
        className="hidden"
      />
    </div>
  );
}
