import { useCallback, useEffect, useRef, useState } from "react";

import { CheckIcon, CloseIcon, LightbulbIcon, MicIcon, RetryIcon, SendIcon } from "./components/Icons.jsx";
import Scorecard from "./components/Scorecard.jsx";
import VoiceNote from "./components/VoiceNote.jsx";
import VoicePanel from "./components/VoicePanel.jsx";
import { useVoiceInput } from "./hooks/useVoiceInput.js";
import { apiError, readJson } from "./lib/api.js";
import {
  copyForScene,
  DEFAULT_SCENE_ID,
  normalizeScene,
  SCENE_CHOICES,
  sceneMetaForId,
  startersForScene,
} from "./lib/scenes.js";

const MAX_CHARS = 500;
const HOLD_MAX_SECONDS = 29; // Sarvam accepts at most 30 seconds per speech-to-text request.

const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const PRICE_WORD_PATTERN = /रुपय|₹|rupee|\brs\.?\b/i;

// Speaker IDs must match server/src/sarvam.js (bulbul:v4-flash Marathi personas).
const VOICES = [
  { id: "nilesh_mr_conversation", name: "Nilesh", style: "conversational" },
  { id: "mukul_mr_stories", name: "Mukul", style: "storyteller" },
  { id: "ishita_mr_conversational", name: "Ishita", style: "conversational" },
  { id: "neha_mr_narration", name: "Neha", style: "narrator" },
];

// Starter lines live in lib/scenes.js (one set per scene). Tapping one fills
// the input so the learner can read the Hindi meaning before sending.

// Turns Devanagari numerals into ASCII and lists the distinct numbers in a
// transcript so the review strip can ask the player to confirm the amount.
function extractAmounts(text) {
  const normalized = text.replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));
  const matches = normalized.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const amounts = [];
  const seen = new Set();
  for (const match of matches) {
    const value = match.replace(",", ".");
    if (seen.has(value)) continue;
    seen.add(value);
    amounts.push(value);
  }
  return amounts;
}

function formatTimer(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `0:${String(whole).padStart(2, "0")}`;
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
  const [selectedSceneId, setSelectedSceneId] = useState(DEFAULT_SCENE_ID);
  const [conversation, setConversation] = useState(null);
  const [starting, setStarting] = useState(true);
  const [sending, setSending] = useState(false);
  const [pendingText, setPendingText] = useState(null);
  const [text, setText] = useState("");
  const [startError, setStartError] = useState(null);
  const [sendError, setSendError] = useState(null);

  // ——— Hint state (one suggested Marathi line + its Hindi meaning) ———
  const [hint, setHint] = useState(null); // { id, label, marathi, hindi, tip, position, total }
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState(null);

  // ——— Voice state (one HTMLAudioElement plays one clip at a time) ———
  const [speaker, setSpeaker] = useState(VOICES[0].id);
  const [clips, setClips] = useState({}); // messageId -> { status, url?, error? }
  const [activeClipId, setActiveClipId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef(null);
  const textareaRef = useRef(null);
  const micButtonRef = useRef(null);
  const threadRef = useRef(null);

  const clipsRef = useRef({});
  const controllersRef = useRef(new Map()); // messageId -> AbortController for in-flight TTS
  const activeClipIdRef = useRef(null);
  const speakerRef = useRef(VOICES[0].id);
  const roundSeqRef = useRef(0);
  const didInitRef = useRef(false);
  const hintSeqRef = useRef(0);
  const hintAbortRef = useRef(null);
  const hintLastIndexRef = useRef(0);
  const selectedSceneIdRef = useRef(DEFAULT_SCENE_ID);

  // Scene metadata for the active conversation (or the scene being opened).
  // Older mocked rounds omit the new fields, so normalizeScene fills safe defaults.
  const viewScene = normalizeScene(conversation?.scene ?? { id: selectedSceneId });
  const sceneCopy = copyForScene(viewScene);
  const {
    item,
    stallName,
    shopkeeperName: shopkeeper,
    shopkeeperEnglish,
    avatar,
    role,
    sceneLabel,
    title: sceneTitle,
    spot: sceneSpot,
    startAsk,
    footerLabel: sceneFooterLabel,
    number: sceneNumber,
  } = viewScene;
  const starters = startersForScene(viewScene.id);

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

  // ——— Voice input: hold the mic button, speak, let go (Sarvam Saaras v4) ———
  // The hook records the clip and sends it to our /api/stt route. It never sends
  // the line to the shopkeeper; the transcript goes into the text box for review.
  const voiceBlocked = !conversation || conversation.status !== "active" || sending || starting;
  const {
    status: voiceStatus,
    seconds: voiceSeconds,
    result: voiceResult,
    error: voiceError,
    notice: voiceNotice,
    busy: voiceBusy,
    startHold: startVoiceHold,
    endHold: endVoiceHold,
    cancel: cancelVoice,
    dismiss: dismissVoice,
    remind: remindVoice,
  } = useVoiceInput({
    blocked: voiceBlocked,
    maxSeconds: HOLD_MAX_SECONDS,
    maxChars: MAX_CHARS,
    onRecordStart: stopPlayback, // Pause the shopkeeper so the mic hears only the player.
  });

  // ——— Hints: fetch one state-aware line from the server, with its meaning ———
  const cancelHintRequest = useCallback(() => {
    hintSeqRef.current += 1;
    const controller = hintAbortRef.current;
    hintAbortRef.current = null;
    if (controller) controller.abort();
  }, []);

  const resetHint = useCallback(() => {
    cancelHintRequest();
    setHint(null);
    setHintLoading(false);
    setHintError(null);
    hintLastIndexRef.current = 0;
  }, [cancelHintRequest]);

  const requestHint = useCallback(
    async (index = 0) => {
      if (!conversation || conversation.status !== "active" || sending || starting || voiceBusy) return;
      const requestedIndex = Number.isInteger(index) && index >= 0 ? index : 0;
      hintLastIndexRef.current = requestedIndex;

      cancelHintRequest();
      const seq = hintSeqRef.current;
      const controller = new AbortController();
      hintAbortRef.current = controller;
      setHint(null);
      setHintError(null);
      setHintLoading(true);

      try {
        const response = await fetch(`/api/conversation/${conversation.id}/hint?index=${requestedIndex}`, {
          signal: controller.signal,
        });
        const payload = await readJson(response);
        if (seq !== hintSeqRef.current) return;

        if (!response.ok || !payload?.hint) {
          const error = apiError(
            payload,
            `Could not fetch a hint (server responded with ${response.status}).`,
            "Check the server terminal, then try the hint again.",
          );

          // The round may have ended somewhere else: sync it and show the end card.
          if (error.code === "ROUND_OVER" || error.code === "CONVERSATION_NOT_FOUND") {
            if (error.code === "ROUND_OVER") {
              try {
                const res = await fetch(`/api/conversation/${conversation.id}`);
                const data = await readJson(res);
                if (seq !== hintSeqRef.current) return;
                if (res.ok && data?.conversation) {
                  setHintLoading(false);
                  setConversation(data.conversation);
                  return;
                }
              } catch {
                // Fall through to the banner below.
              }
            }
            if (seq !== hintSeqRef.current) return;
            setHintLoading(false);
            setSendError({
              scope: "hint",
              code: error.code,
              message: error.message,
              hint:
                error.code === "CONVERSATION_NOT_FOUND"
                  ? `Press New round in the ${sceneCopy.ledgerTitle.toLowerCase()} to start again.`
                  : error.hint || "Press New round to keep bargaining.",
            });
            return;
          }

          throw error;
        }

        const nextHint = payload.hint;
        if (!nextHint.marathi || !nextHint.hindi) {
          throw new Error("The server sent an incomplete hint.");
        }
        setHint({
          id: String(nextHint.id ?? "hint"),
          label: String(nextHint.label ?? "Hint"),
          marathi: String(nextHint.marathi),
          hindi: String(nextHint.hindi),
          tip: String(nextHint.tip ?? ""),
          position: Number.isInteger(nextHint.position) && nextHint.position >= 0 ? nextHint.position : 0,
          total: Number.isInteger(nextHint.total) && nextHint.total > 0 ? nextHint.total : 1,
        });
        setHintLoading(false);
      } catch (caught) {
        if (seq !== hintSeqRef.current || caught?.name === "AbortError") return;
        const unreachable = caught instanceof TypeError;
        setHintLoading(false);
        setHintError({
          message: unreachable
            ? "Could not reach the Mol-Bhav server."
            : caught?.message || "Could not fetch a hint right now.",
          hint: unreachable
            ? "Make sure the backend is running, then try the hint again."
            : caught?.hint || "Try again in a moment, or type your own line.",
        });
      } finally {
        if (hintAbortRef.current === controller) hintAbortRef.current = null;
      }
    },
    [cancelHintRequest, conversation, sceneCopy.ledgerTitle, sending, starting, voiceBusy],
  );

  // A new round or a changed ask/turn makes an old hint stale.
  useEffect(() => {
    resetHint();
  }, [conversation?.id, conversation?.askPrice, conversation?.turnNumber, conversation?.status, resetHint]);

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
      error: {
        message: "The audio could not be played.",
        hint: `Tap play to record ${shopkeeperEnglish}’s line again.`,
      },
    });

    activeClipIdRef.current = null;
    audio.removeAttribute("src");
    setActiveClipId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [setClipState, shopkeeperEnglish]);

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

  const startNewRound = useCallback(
    async (sceneIdArg) => {
      const requestedSceneId = typeof sceneIdArg === "string" ? sceneIdArg : selectedSceneIdRef.current;
      const requestedScene = sceneMetaForId(requestedSceneId);
      const switchingScene = Boolean(conversation && conversation.scene?.id !== requestedScene.id);

      const seq = roundSeqRef.current + 1;
      roundSeqRef.current = seq;
      selectedSceneIdRef.current = requestedScene.id;
      setSelectedSceneId(requestedScene.id);

      cancelVoice(); // Stop any recording, upload or transcript review from the old round.
      resetHint(); // Drop any hint from the old round.
      setStarting(true);
      setStartError(null);
      setSendError(null);

      // When changing scenes, clear the old conversation straight away so the
      // loading card and header match the newly chosen scene.
      if (switchingScene) {
        cleanupVoice();
        setConversation(null);
      }

      try {
        const response = await fetch("/api/conversation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scene: requestedScene.id }),
        });
        const payload = await readJson(response);
        if (!response.ok || !payload?.conversation) {
          throw apiError(
            payload,
            `Could not open ${requestedScene.shopkeeperEnglish}’s ${requestedScene.spot} (server responded with ${response.status}).`,
            "Check that the backend is running, then try again.",
          );
        }
        if (seq !== roundSeqRef.current) return; // A newer round request replaced this one.

        cleanupVoice();
        setConversation(payload.conversation);
        const returnedSceneId = payload.conversation.scene?.id;
        if (typeof returnedSceneId === "string") {
          const returnedScene = sceneMetaForId(returnedSceneId);
          if (returnedScene.id === returnedSceneId) {
            selectedSceneIdRef.current = returnedScene.id;
            setSelectedSceneId(returnedScene.id);
          }
        }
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
            : caught?.message || `Could not open ${requestedScene.shopkeeperEnglish}’s ${requestedScene.spot}.`,
          hint: unreachable
            ? "Make sure the backend is running (npm run dev in the project folder), then try again."
            : caught?.hint || "Check the server terminal, then try again.",
        });
      }
    },
    [cancelVoice, cleanupVoice, conversation, resetHint],
  );

  function handleSceneSelect(sceneId) {
    if (starting || sending || voiceBusy) return;
    if (sceneId === selectedSceneIdRef.current && conversation) return;
    startNewRound(sceneId);
  }

  async function submitLine(rawText) {
    const cleanText = rawText.replace(/\s+/g, " ").trim();
    if (!cleanText || !conversation || conversation.status !== "active" || sending || starting || voiceBusy) return;

    resetHint(); // The ask may change after this line, so the old hint is stale.
    setSending(true);
    setPendingText(cleanText);
    setSendError(null);
    setStartError(null);
    setText("");
    dismissVoice(); // The line is on its way; any "we heard this" note has done its job.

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
          `${shopkeeperEnglish} could not answer (server responded with ${response.status}).`,
          "Wait a moment, then try sending your line again.",
        );
      }
      if (!payload?.conversation) {
        throw apiError(null, `${shopkeeperEnglish}’s reply came back empty.`, "Try sending your line again.");
      }

      setConversation(payload.conversation);
      setPendingText(null);
      setSending(false);

      // Auto-record and auto-play the shopkeeper's new reply.
      if (payload.reply) playClip(payload.reply, { autoplay: true });
    } catch (caught) {
      const unreachable = caught instanceof TypeError;
      const code = unreachable ? "SERVER_UNREACHABLE" : caught?.code || "REQUEST_FAILED";

      setPendingText(null);
      setSending(false);
      setSendError({
        scope: "send",
        code,
        message: unreachable
          ? "Could not reach the Mol-Bhav server."
          : caught?.message || `${shopkeeperEnglish} could not answer.`,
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
    if (sending || starting || voiceBusy) return;
    resetHint();
    dismissVoice();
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

  function handleUseHint() {
    if (!hint || sending || starting || voiceBusy) return;
    const line = hint.marathi;
    resetHint();
    dismissVoice();
    setText(line);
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

  function handleAnotherHint() {
    if (!hint || hint.total <= 1) return;
    requestHint((hint.position + 1) % hint.total);
  }

  function handleRetryHint() {
    requestHint(hintLastIndexRef.current);
  }

  // ——— Hold-to-talk mic button handlers ———
  function clearMicPointer(event) {
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Pointer capture is best-effort.
    }
  }

  function handleMicPointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (voiceBlocked || voiceBusy) return;
    event.preventDefault(); // Stop text selection / long-press menus while holding.
    try {
      event.currentTarget.focus({ preventScroll: true });
    } catch {
      // Focus is best-effort.
    }
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture is best-effort; pointerup on the button still works.
    }
    startVoiceHold();
  }

  function handleMicPointerUp(event) {
    clearMicPointer(event);
    endVoiceHold();
  }

  function handleMicPointerCancel(event) {
    clearMicPointer(event);
    endVoiceHold();
  }

  function handleMicKeyDown(event) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault(); // Stop Space from scrolling and Enter from firing a click.
    if (event.repeat || voiceBlocked || voiceBusy) return;
    startVoiceHold();
  }

  function handleMicKeyUp(event) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    endVoiceHold();
  }

  // Screen-reader / assistive-tech activation arrives as a click with detail 0
  // (mouse and touch use pointerdown/pointerup above). It toggles recording.
  function handleMicClick(event) {
    if (event.detail !== 0 || voiceBlocked) return;
    if (voiceBusy) {
      if (voiceStatus === "recording" || voiceStatus === "requesting") endVoiceHold();
      return;
    }
    startVoiceHold();
  }

  function handleRetryVoice() {
    const transcript = voiceResult?.transcript ?? "";
    remindVoice();
    if (transcript) setText((current) => (current === transcript ? "" : current));
    requestAnimationFrame(() => micButtonRef.current?.focus());
  }

  const holdHandlers = {
    onPointerDown: handleMicPointerDown,
    onPointerUp: handleMicPointerUp,
    onPointerCancel: handleMicPointerCancel,
    onKeyDown: handleMicKeyDown,
    onKeyUp: handleMicKeyUp,
    onClick: handleMicClick,
    onBlur: () => {
      if (voiceStatus === "requesting" || voiceStatus === "recording") endVoiceHold();
    },
    onContextMenu: (event) => event.preventDefault(),
  };

  // Put each fresh transcript into the text box so it can be checked and edited.
  useEffect(() => {
    if (!voiceResult) return;
    resetHint();
    setText(voiceResult.transcript);
    setSendError(null);
  }, [voiceResult, resetHint]);

  // Starting or failing a voice take replaces any old send error (one error at a time).
  useEffect(() => {
    if (voiceStatus === "requesting" || voiceStatus === "error") setSendError(null);
  }, [voiceStatus]);

  // Alt-tabbing or a notification stealing focus should still finish the take.
  useEffect(() => {
    if (voiceStatus !== "requesting" && voiceStatus !== "recording") return undefined;
    const stopHold = () => endVoiceHold();
    window.addEventListener("blur", stopHold);
    return () => window.removeEventListener("blur", stopHold);
  }, [voiceStatus, endVoiceHold]);

  // Open Ramu Kaka's stall once on mount (the ref guard survives React StrictMode).
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    startNewRound();
  }, [startNewRound]);

  // If the page unmounts mid-recording, cancel requests and free blob URLs.
  useEffect(
    () => () => {
      hintSeqRef.current += 1;
      const hintController = hintAbortRef.current;
      hintAbortRef.current = null;
      if (hintController) hintController.abort();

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
  const maxTurns = conversation?.maxTurns ?? viewScene.maxTurns;
  const askPrice = conversation?.askPrice ?? startAsk;
  const dealPrice = conversation?.dealPrice ?? null;
  const endReason = conversation?.endReason ?? null;
  const isFinished = conversation?.status === "finished";
  const isActiveRound = conversation?.status === "active";
  const isDeal = isFinished && endReason === "deal";
  const isWalkAway = isFinished && endReason === "walk_away";
  const hasDealPrice = isDeal && Number.isFinite(dealPrice);
  const savedAmount = hasDealPrice ? Math.max(0, startAsk - dealPrice) : 0;
  const hintOpen = Boolean(hint) || hintLoading || Boolean(hintError);
  const showStarters =
    Boolean(conversation) &&
    isActiveRound &&
    turnNumber === 0 &&
    !sending &&
    !starting &&
    voiceStatus === "idle" &&
    !hintOpen;
  const canSend =
    Boolean(conversation) && isActiveRound && !sending && !starting && !voiceBusy && text.trim().length > 0;
  const canTalk = Boolean(conversation) && isActiveRound && !sending && !starting;
  const canHint = Boolean(conversation) && isActiveRound && !sending && !starting && !voiceBusy;

  const reviewTranscript = voiceResult?.transcript ?? "";
  const reviewAmounts = voiceResult ? extractAmounts(reviewTranscript) : [];
  const reviewAmountsArePrices = voiceResult ? PRICE_WORD_PATTERN.test(reviewTranscript) : false;

  // Mic button label + colours for each voice state.
  let micLabel = "Hold to speak";
  let micClasses =
    "border border-marigold/80 bg-marigold-soft/70 text-forest shadow-[0_12px_24px_-18px_rgba(23,63,43,0.7)] hover:border-forest/25 hover:bg-marigold-soft";
  if (voiceStatus === "requesting") {
    micLabel = "Waiting for mic…";
    micClasses = "border border-marigold/80 bg-marigold-soft/70 text-forest";
  } else if (voiceStatus === "recording") {
    micLabel = `Listening… ${formatTimer(voiceSeconds)}`;
    micClasses = "border border-chili bg-chili text-white shadow-[0_16px_30px_-16px_rgba(200,69,42,0.9)]";
  } else if (voiceStatus === "transcribing") {
    micLabel = "Transcribing…";
    micClasses = "border border-line bg-paper text-ink-soft";
  } else if (voiceStatus === "review" || voiceStatus === "error") {
    micLabel = "Hold to retry";
  }

  // Small status line inside the text box, next to the character count.
  let voiceFooter = (
    <>
      <MicIcon className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">Hold mic to speak</span>
    </>
  );
  if (voiceStatus === "requesting") {
    voiceFooter = <span className="truncate">Waiting for mic…</span>;
  } else if (voiceStatus === "recording") {
    voiceFooter = <span className="truncate text-chili-deep">Listening…</span>;
  } else if (voiceStatus === "transcribing") {
    voiceFooter = <span className="truncate">Transcribing…</span>;
  } else if (voiceStatus === "review") {
    voiceFooter = <span className="truncate">Check it, then Send</span>;
  } else if (voiceStatus === "error") {
    voiceFooter = <span className="truncate">Voice input needs a retry</span>;
  } else if (voiceNotice) {
    voiceFooter = <span className="truncate">Ready — hold the mic</span>;
  }

  const bannerError = startError ?? sendError;
  const needsNewRound = Boolean(
    sendError && !startError && ["ROUND_OVER", "CONVERSATION_NOT_FOUND"].includes(sendError.code),
  );
  const bannerActionLabel = needsNewRound ? "New round" : "Try again";

  let stallLabel = sceneCopy.atPlace;
  let stallDot = "bg-leaf";
  let stallBusy = false;
  if (starting) {
    stallLabel = conversation ? "Opening a new round" : sceneCopy.openingPlace;
    stallDot = "bg-marigold";
    stallBusy = true;
  } else if (sending) {
    stallLabel = `${shopkeeperEnglish} is thinking`;
    stallDot = "bg-marigold";
    stallBusy = true;
  } else if (sendError || startError) {
    stallLabel = sendError ? "Reply needs retry" : "Could not open round";
    stallDot = "bg-chili";
  } else if (voiceStatus === "requesting" || voiceStatus === "recording" || voiceStatus === "transcribing") {
    stallLabel =
      voiceStatus === "recording"
        ? "Listening to you"
        : voiceStatus === "transcribing"
          ? "Writing down your line"
          : "Opening the mic";
    stallDot = "bg-chili";
    stallBusy = true;
  } else if (isFinished) {
    stallLabel = isDeal ? "Deal agreed" : isWalkAway ? "Walked away" : "Round over";
    stallDot = isDeal ? "bg-leaf" : "bg-ink-soft/50";
  } else if (isPlaying) {
    stallLabel = `${shopkeeperEnglish} is speaking`;
    stallDot = "bg-leaf";
    stallBusy = true;
  }

  return (
    <div className="page-backdrop min-h-dvh">
      <a
        href="#player-line"
        className="sr-only z-50 rounded-xl bg-forest px-4 py-3 font-bold text-paper focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      >
        Skip to bargaining
      </a>
      <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col">
        <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 px-5 pb-2 pt-6 sm:flex-nowrap sm:gap-4 sm:px-8">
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

          <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
            <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-card/70 px-3.5 py-1.5 text-xs font-bold text-ink-soft sm:inline-flex">
              हिंदी <span className="text-ink-soft/50">→</span> मराठी
            </span>
            <div
              role="group"
              aria-label="Choose a scene"
              className="grid w-full min-w-0 grid-cols-2 gap-1 rounded-2xl border border-line bg-card/80 p-1 sm:flex sm:w-auto sm:shrink-0 sm:items-center"
            >
              {SCENE_CHOICES.map((choice) => {
                const active = selectedSceneId === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => handleSceneSelect(choice.id)}
                    disabled={starting || sending || voiceBusy}
                    aria-pressed={active}
                    title={`${choice.menuLabel} · ${choice.shortMarathi}`}
                    className={`flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-8 sm:text-xs ${
                      active
                        ? "bg-forest text-paper shadow-[0_8px_16px_-10px_rgba(23,63,43,0.9)]"
                        : "text-ink-soft hover:bg-paper hover:text-forest"
                    }`}
                  >
                    <span
                      className={`shrink-0 text-[10px] tabular-nums ${active ? "text-marigold" : "text-ink-soft/60"}`}
                      aria-hidden="true"
                    >
                      0{choice.number}
                    </span>
                    <span className="min-w-0 truncate">{choice.menuLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <main
          id="game"
          className="grid flex-1 gap-5 px-5 pb-5 pt-4 sm:px-8 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:gap-6 lg:pt-6"
        >
          <section
            aria-label="About Mol-Bhav"
            className="flex flex-col gap-4 rounded-[26px] border border-forest/10 bg-forest px-5 py-5 text-paper shadow-[0_20px_44px_-30px_rgba(23,63,43,0.7)] sm:flex-row sm:items-end sm:justify-between sm:px-7 sm:py-6 lg:col-span-2"
          >
            <div className="max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-marigold">
                Hindi → Marathi · market practice
              </p>
              <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-balance sm:text-[34px]">
                Make a deal. Learn Marathi.
              </h1>
              <p className="mt-2 max-w-[58ch] text-sm leading-relaxed text-paper/80 sm:text-[15px]">
                Pick a scene, say or type your line, then see how your bargaining went.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
              <a
                href="#player-line"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-marigold px-4 py-2 text-sm font-bold text-forest transition hover:-translate-y-0.5 hover:bg-[#f5c45e] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold"
              >
                Start bargaining
              </a>
              <span className="text-xs font-semibold text-paper/70">A short practice round</span>
            </div>
          </section>

          {/* ——— Left: the market conversation stage ——— */}
          <section
            aria-label={`Bargain with ${shopkeeperEnglish}`}
            className="flex scroll-mt-4 animate-fade-up flex-col overflow-hidden rounded-[28px] border border-line/80 bg-card shadow-[0_24px_60px_-32px_rgba(23,63,43,0.35)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line/70 bg-paper/60 px-5 py-5 sm:px-7">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft/85">{sceneLabel}</p>
                <h2 className="mt-1 font-display text-[27px] font-semibold leading-tight tracking-tight text-forest sm:text-[32px]">
                  {sceneTitle}
                </h2>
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
                  <span
                    className={`${sceneCopy.isAuto ? "text-[18px]" : "text-[21px]"} font-extrabold leading-none`}
                  >
                    {avatar}
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <h2 className="font-display text-xl font-semibold leading-tight text-forest">{shopkeeperEnglish}</h2>
                  <span className="text-base font-semibold text-ink-soft">· {shopkeeper}</span>
                </div>
                <p className="mt-0.5 text-sm font-medium text-ink-soft">{role} · {stallName}</p>
                  <p className="mt-1.5 text-xs font-bold tabular-nums text-forest" aria-live="polite">
                    {isDeal ? "Agreed price" : isFinished ? "Final ask" : "Current ask"} · ₹
                    {isDeal && Number.isFinite(dealPrice) ? dealPrice : askPrice} / {item.unitEnglish}
                  </p>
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
                aria-label={`Conversation with ${shopkeeperEnglish}`}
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
                          Opening {shopkeeperEnglish}’s {sceneSpot}…
                        </p>
                        <p className="mt-1 text-sm text-ink-soft">
                          Waking the {sceneCopy.agentWord} and setting today’s ₹{askPrice} {sceneCopy.askWord}.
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
                      <span>आज · {sceneCopy.todayAt}</span>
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
                              {shopkeeper} · {shopkeeperEnglish}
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
                                speakerName={shopkeeperEnglish}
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
                            {shopkeeper} · {shopkeeperEnglish}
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
                              {shopkeeper} विचार करत आहेत…
                              <span className="block text-xs font-medium text-ink-soft/75">
                                {shopkeeperEnglish} is thinking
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

            {/* ——— Composer (or the round-over card once a deal / walk-away / 8th turn ends the round) ——— */}
            {conversation &&
              (isFinished ? (
                <div className="border-t border-line/70 bg-paper/45 px-4 py-4 sm:px-6 sm:py-5">
                  <div className="rounded-2xl border border-forest/15 bg-white px-4 py-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                            isWalkAway ? "bg-marigold text-forest" : "bg-forest text-paper"
                          }`}
                          aria-hidden="true"
                        >
                          {isWalkAway ? <CloseIcon className="h-4 w-4" /> : <CheckIcon className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0">
                          <p className="font-display text-lg font-semibold leading-tight text-forest">
                            {isDeal
                              ? `Deal agreed at ₹${dealPrice}/${sceneCopy.unit}`
                              : isWalkAway
                                ? "You walked away"
                                : "Round complete"}
                          </p>
                          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                            {isDeal
                              ? savedAmount > 0
                                ? `${shopkeeperEnglish} agreed at ₹${dealPrice} per ${sceneCopy.unit} on turn ${turnNumber} — ₹${savedAmount} below his ₹${startAsk} opening ${sceneCopy.askWord}. Start a fresh round to bargain again.`
                                : `${shopkeeperEnglish} agreed at ₹${dealPrice} per ${sceneCopy.unit} on turn ${turnNumber} — the opening ${sceneCopy.askWord}. Start a fresh round and try offering lower.`
                              : isWalkAway
                                ? `You ended the round on turn ${turnNumber} with no deal. ${shopkeeperEnglish}’s last ${sceneCopy.askWord} was ₹${askPrice} per ${sceneCopy.unit}. Start a fresh round to try again.`
                                : `All ${maxTurns} turns are done with no deal, so ${shopkeeperEnglish} has said his goodbye. Start a fresh round to bargain again.`}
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
                    <Scorecard
                      scorecard={conversation.scorecard}
                      scene={viewScene}
                      onReplay={startNewRound}
                      starting={starting}
                    />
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
                              starting || sending || voiceBusy || (!startError && !needsNewRound && !text.trim())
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

                  {hintError ? (
                    <div
                      role="alert"
                      aria-label="Hint error"
                      className="mb-3.5 flex animate-pop items-start gap-3 rounded-2xl border border-chili/25 bg-chili/5 px-3.5 py-3 sm:px-4"
                    >
                      <span
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-chili text-[11px] font-extrabold text-white"
                        aria-hidden="true"
                      >
                        !
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold leading-snug text-chili-deep">{hintError.message}</p>
                        {hintError.hint && (
                          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{hintError.hint}</p>
                        )}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleRetryHint}
                            disabled={!canHint}
                            className="inline-flex items-center gap-1.5 rounded-full bg-forest px-3.5 py-1.5 text-xs font-bold text-paper transition hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <RetryIcon className="h-3.5 w-3.5" />
                            Try again
                          </button>
                          <button
                            type="button"
                            onClick={resetHint}
                            className="rounded-full px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-paper hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                          >
                            Dismiss hint
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : hintLoading ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mb-3.5 flex animate-pop items-center gap-3 rounded-2xl border border-marigold/70 bg-marigold-soft/55 px-3.5 py-3 sm:px-4"
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest text-marigold"
                        aria-hidden="true"
                      >
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-marigold/35 border-t-marigold" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold leading-snug text-forest">Finding a useful line…</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
                          Sarvam is translating its Hindi meaning.
                        </p>
                      </div>
                    </div>
                  ) : hint ? (
                    <section
                      aria-label="Bargaining hint"
                      className="mb-3.5 animate-pop rounded-2xl border border-marigold/70 bg-marigold-soft/35 px-3.5 py-3.5 sm:px-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-forest">
                            <LightbulbIcon className="h-3.5 w-3.5 text-marigold" />
                            Hint {hint.position + 1} of {hint.total}
                          </span>
                          <span className="rounded-full bg-white/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-forest">
                            {hint.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={resetHint}
                          aria-label="Dismiss hint"
                          className="-mr-1 -mt-1 shrink-0 rounded-full p-1.5 text-ink-soft transition hover:bg-white/80 hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                        >
                          <CloseIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p
                        lang="mr"
                        className="mt-2 break-words text-[18px] font-semibold leading-[1.5] text-forest sm:text-[19px]"
                      >
                        {hint.marathi}
                      </p>

                      <p
                        lang="hi"
                        className="mt-2 border-t border-dashed border-marigold/60 pt-2 text-[14px] leading-relaxed text-ink-soft sm:text-[15px]"
                      >
                        <span className="mr-2 inline-block rounded-md bg-white/75 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft">
                          हिंदी
                        </span>
                        {hint.hindi}
                      </p>

                      {hint.tip && (
                        <p className="mt-2.5 flex items-start gap-1.5 text-xs leading-relaxed text-ink-soft">
                          <LightbulbIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-marigold" />
                          <span>{hint.tip}</span>
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleUseHint}
                          disabled={sending || starting || voiceBusy}
                          className="inline-flex items-center gap-1.5 rounded-full bg-forest px-3.5 py-1.5 text-xs font-bold text-paper transition hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <CheckIcon className="h-3.5 w-3.5" />
                          Use this line
                        </button>
                        {hint.total > 1 && (
                          <button
                            type="button"
                            onClick={handleAnotherHint}
                            disabled={sending || starting || voiceBusy}
                            className="inline-flex items-center gap-1.5 rounded-full border border-forest/20 bg-white/80 px-3.5 py-1.5 text-xs font-bold text-forest transition hover:border-forest/40 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <RetryIcon className="h-3.5 w-3.5" />
                            Another hint
                          </button>
                        )}
                      </div>
                    </section>
                  ) : (
                    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                      <p className="text-[11px] font-semibold leading-snug text-ink-soft/75">
                        Not sure what to say? Get one line with its meaning.
                      </p>
                      <button
                        type="button"
                        onClick={() => requestHint(0)}
                        disabled={!canHint}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-marigold/80 bg-marigold-soft/55 px-3 text-xs font-bold text-forest transition hover:border-forest/25 hover:bg-marigold-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <LightbulbIcon className="h-3.5 w-3.5" />
                        Hint
                      </button>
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
                        {starters.map((starter) => (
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

                  <VoicePanel
                    status={voiceStatus}
                    seconds={voiceSeconds}
                    result={voiceResult}
                    error={voiceError}
                    notice={voiceNotice}
                    maxSeconds={HOLD_MAX_SECONDS}
                    amounts={reviewAmounts}
                    amountsArePrices={reviewAmountsArePrices}
                    onRetry={handleRetryVoice}
                    onDismiss={dismissVoice}
                    onCancel={cancelVoice}
                  />

                  <div className="rounded-2xl border border-line bg-paper/50 transition focus-within:border-leaf focus-within:bg-white focus-within:ring-4 focus-within:ring-leaf/10">
                    <textarea
                      ref={textareaRef}
                      id="player-line"
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      onKeyDown={handleTextKeyDown}
                      maxLength={MAX_CHARS}
                      rows={2}
                      disabled={sending || starting || voiceBusy}
                      placeholder="Type in Marathi, Hindi or Hinglish…"
                      aria-label={`Your line for ${shopkeeperEnglish}`}
                      className="block min-h-[52px] w-full resize-none rounded-2xl bg-transparent px-3.5 pt-3 text-[16px] font-semibold leading-relaxed text-ink outline-none placeholder:font-medium placeholder:text-ink-soft/45 disabled:opacity-60 sm:text-[17px]"
                    />
                    <div className="flex items-center justify-between gap-2 px-3.5 pb-2 text-[11px] font-semibold text-ink-soft/75">
                      <span className="inline-flex min-w-0 items-center gap-1.5">{voiceFooter}</span>
                      <span className="shrink-0 tabular-nums">
                        {text.length} / {MAX_CHARS}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-stretch gap-2.5">
                    <button
                      ref={micButtonRef}
                      type="button"
                      {...holdHandlers}
                      disabled={!canTalk}
                      aria-describedby="voice-help"
                      className={`hold-button relative inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-sm font-bold transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-marigold-soft/70 ${micClasses}`}
                    >
                      {voiceStatus === "transcribing" ? (
                        <span
                          className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-ink-soft/30 border-t-ink-soft"
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                          {voiceStatus === "recording" && (
                            <span
                              className="absolute -inset-1.5 animate-halo rounded-full border-2 border-white/70"
                              aria-hidden="true"
                            />
                          )}
                          <MicIcon className="relative h-4 w-4" />
                        </span>
                      )}
                      <span className="truncate">{micLabel}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={!canSend}
                      aria-label={sending ? `${shopkeeperEnglish} is thinking` : "Send your line"}
                      className="inline-flex h-12 min-w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-forest px-4 text-sm font-bold text-paper shadow-[0_14px_28px_-16px_rgba(23,63,43,0.95)] transition duration-200 hover:-translate-y-0.5 hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0"
                    >
                      {sending ? (
                        <span
                          className="h-4 w-4 animate-spin rounded-full border-2 border-paper/35 border-t-paper"
                          aria-hidden="true"
                        />
                      ) : (
                        <>
                          <SendIcon className="h-[18px] w-[18px]" />
                          <span>Send</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p id="voice-help" className="mt-2.5 text-[11px] font-semibold leading-snug text-ink-soft/75">
                    Hold the mic button and speak Marathi, Hindi or Hinglish — let go to see the words. Press Enter
                    to send · Shift + Enter adds a new line.
                  </p>
                </form>
              ))}
          </section>

          {/* ——— Right: the stall ledger ——— */}
          <aside
            aria-label={sceneCopy.ledgerTitle}
            className="flex animate-fade-up flex-col rounded-[28px] border border-line/80 bg-card p-5 shadow-[0_24px_60px_-36px_rgba(23,63,43,0.45)] [animation-delay:80ms] sm:p-7"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft/85">
                {sceneCopy.ledgerTitle}
              </span>
              <span className="rounded-full bg-marigold-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-forest">
                {sceneCopy.liveBadge}
              </span>
            </div>
            <h2 className="mt-2 font-display text-[26px] font-semibold leading-tight tracking-tight text-forest sm:text-[28px]">
              {sceneCopy.bargainTitle}
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
              {shopkeeperEnglish} is live at the {sceneSpot}. You bring Hindi or Marathi; he answers in Marathi, and
              code keeps the {sceneCopy.priceWord} honest.
            </p>

            {/* Item + code-set ask price */}
            <div className="mt-5 rounded-2xl border border-line bg-paper/55 p-4">
              <div className="flex items-center gap-3.5">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-forest/10 bg-marigold pb-1 text-lg font-extrabold text-forest shadow-[inset_0_-3px_0_rgba(23,63,43,0.12)]"
                  aria-hidden="true"
                >
                  {sceneCopy.itemGlyph}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-semibold leading-tight text-forest">
                    <span lang="mr">{item.marathi}</span>
                    <span className="font-sans text-sm font-semibold text-ink-soft"> · {item.hindi}</span>
                  </p>
                  <p className="mt-0.5 text-xs font-semibold leading-snug text-ink-soft">{sceneCopy.itemSubline}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-[30px] font-semibold leading-none tracking-tight text-forest">
                    ₹{askPrice}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft/80">
                    {sceneCopy.perUnit}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line pt-3">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-soft/80">
                  {isDeal
                    ? "Deal agreed"
                    : isWalkAway
                      ? `Last ${sceneCopy.askWord}`
                      : isFinished
                        ? `Final ${sceneCopy.askWord}`
                        : `${shopkeeperEnglish}’s ${sceneCopy.askWord}`}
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
                {isDeal
                  ? `Deal agreed at ₹${dealPrice} per ${sceneCopy.unit} on turn ${turnNumber}. Start a fresh round to bargain again.`
                  : isWalkAway
                    ? `You walked away on turn ${turnNumber} with no deal. Start a fresh round to try again.`
                    : isFinished
                      ? `This round is over after ${maxTurns} turns with no deal. Start a fresh round to keep bargaining.`
                      : isActiveRound
                        ? `Turn ${Math.min(turnNumber + 1, maxTurns)} is yours. A round ends on a deal, a walk-away, or after turn ${maxTurns}.`
                        : `A round ends on a deal, a walk-away, or after turn ${maxTurns}.`}
              </p>
            </div>

            {/* Voice selector */}
            <fieldset className="mt-4 rounded-2xl border border-line bg-paper/55 p-4">
              <legend className="sr-only">{shopkeeperEnglish}’s voice</legend>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-bold text-forest">{shopkeeperEnglish}’s voice</h3>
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
              {starting ? `Opening ${shopkeeperEnglish}’s ${sceneSpot}…` : isFinished ? "Start a new round" : "New round"}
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
                    <strong className="font-bold text-forest">writes</strong> {shopkeeperEnglish}’s reply. The{" "}
                    {sceneCopy.isAuto ? "fare" : "ask price"} and every price decision live in server code (
                    <code className="rounded bg-card/70 px-1 py-0.5 font-mono text-[10px] text-forest">
                      bargaining.js
                    </code>
                    ), so clever prompting can’t talk the {sceneCopy.agentWord} into a different {sceneCopy.priceWord}.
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
            <PipelineStep number="01" title="You speak or type a line">
              Hold the mic button and speak Marathi, Hindi or Hinglish — Sarvam{" "}
              <code className="rounded bg-paper px-1 py-0.5 font-mono text-[10.5px] text-forest">saaras:v4</code> writes
              it down for you to check before sending. Or type instead.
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
              decides what {shopkeeperEnglish} may charge or accept. The model never does.
            </PipelineStep>
            <PipelineStep number="04" title={`${shopkeeperEnglish} answers`}>
              The model writes short Marathi using only the allowed price; Bulbul gives it a voice.
            </PipelineStep>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 px-5 pb-6 pt-1 text-[11px] font-semibold text-ink-soft/70 sm:px-8">
          <span>Mol-Bhav · Learn Indian languages by bargaining.</span>
          <span>Hindi → Marathi · {sceneFooterLabel}</span>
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
