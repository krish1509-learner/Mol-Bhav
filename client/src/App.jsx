import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

import GuidedTour from "./components/GuidedTour.jsx";
import { CheckIcon, CloseIcon, LightbulbIcon, MicIcon, RetryIcon, SendIcon } from "./components/Icons.jsx";
import MolBhavLogo from "./components/MolBhavLogo.jsx";
import Scorecard from "./components/Scorecard.jsx";
import SplashLoader from "./components/SplashLoader.jsx";
import VoiceNote from "./components/VoiceNote.jsx";
import VoicePanel from "./components/VoicePanel.jsx";
import { useAmbientCall } from "./hooks/useAmbientCall.js";
import { useVoiceInput } from "./hooks/useVoiceInput.js";
import { apiError, readJson } from "./lib/api.js";
import { playCoinClink } from "./lib/foley.js";
import {
  copyForScene,
  DEFAULT_SCENE_ID,
  normalizeScene,
  SCENE_CHOICES,
  sceneMetaForId,
  startersForScene,
} from "./lib/scenes.js";

gsap.registerPlugin(ScrollTrigger);

// Lazy-load Three.js stage so initial shutter paints in 0ms while 3D warms up behind it.
const MarketStage3D = lazy(() => import("./components/MarketStage3D.jsx"));

// Optional zero-code Kling AI video backdrop slot (kept false so zero 404 requests fire today).
const ENABLE_VIDEO_BACKDROP = false;

const MAX_CHARS = 500;
const HOLD_MAX_SECONDS = 29;
const TOUR_STORAGE_KEY = "molbhav_tour_done";
const MUTE_STORAGE_KEY = "molbhav_muted";
const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const PRICE_WORD_PATTERN = /रुपय|₹|rupee|\brs\.?\b/i;

const VOICES = [
  { id: "nilesh_mr_conversation", name: "Nilesh", label: "Warm" },
  { id: "mukul_mr_stories", name: "Mukul", label: "Storyteller" },
  { id: "ishita_mr_conversational", name: "Ishita", label: "Clear" },
  { id: "neha_mr_narration", name: "Neha", label: "Calm" },
];

// Plays FULL opening shutter on EVERY page load/reload (accessibility bypass only).
function shouldShowShutter() {
  if (typeof window === "undefined") return false;
  try {
    return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

function readInitialMuted() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function extractAmounts(text) {
  const normalized = text.replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));
  const matches = normalized.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const out = [];
  const seen = new Set();
  for (const m of matches) {
    const val = m.replace(",", ".");
    if (!seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

function formatTimer(seconds) {
  return `0:${String(Math.max(0, Math.floor(seconds))).padStart(2, "0")}`;
}

function TurnArcMini({ turnNumber, maxTurns }) {
  const size = 34;
  const stroke = 2.8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = maxTurns > 0 ? Math.min(1, Math.max(0, turnNumber / maxTurns)) : 0;
  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,248,236,0.16)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent-highlight)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 0.5s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <span className="pointer-events-none absolute text-[9.5px] font-bold tabular-nums text-[var(--ink-primary)]">
        {turnNumber}/{maxTurns}
      </span>
    </div>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(shouldShowShutter);
  const [tourOpen, setTourOpen] = useState(false);
  const [muted, setMuted] = useState(readInitialMuted);
  const [scrolled, setScrolled] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [wipeScene, setWipeScene] = useState(null); // "vegetable-stall" | "auto-driver" | null
  const [scrollPct, setScrollPct] = useState(0);
  const [letterboxOpen, setLetterboxOpen] = useState(false);

  // ——— Conversation state ———
  const [selectedSceneId, setSelectedSceneId] = useState(DEFAULT_SCENE_ID);
  const [conversation, setConversation] = useState(null);
  const [starting, setStarting] = useState(true);
  const [sending, setSending] = useState(false);
  const [pendingText, setPendingText] = useState(null);
  const [text, setText] = useState("");
  const [startError, setStartError] = useState(null);
  const [sendError, setSendError] = useState(null);

  // ——— Price odometer, floating delta & 3D reaction pulse ———
  const [pricePulseKey, setPricePulseKey] = useState(0);
  const [priceDropCount, setPriceDropCount] = useState(0);
  const [lastDelta, setLastDelta] = useState(null);
  const [reactionPulse, setReactionPulse] = useState(null);
  const prevAskRef = useRef(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  // ——— Hint state ———
  const [hint, setHint] = useState(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState(null);

  // ——— Voice playback state ———
  const [speaker, setSpeaker] = useState(VOICES[0].id);
  const [clips, setClips] = useState({});
  const [activeClipId, setActiveClipId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const stageRef = useRef(null);
  const heroRef = useRef(null);
  const theatreRef = useRef(null);
  const scrollProgressRef = useRef(0);
  const lenisRef = useRef(null);
  const topBarRef = useRef(null);
  const botBarRef = useRef(null);
  const watermarkRef = useRef(null);
  const audioRef = useRef(null);
  const textareaRef = useRef(null);
  const micButtonRef = useRef(null);
  const threadRef = useRef(null);
  const pickerPillRef = useRef(null);
  const pickerCometRef = useRef(null);
  const pickerBtnRefs = useRef([]);
  const pickerInitializedRef = useRef(false);

  const clipsRef = useRef({});
  const controllersRef = useRef(new Map());
  const activeClipIdRef = useRef(null);
  const speakerRef = useRef(VOICES[0].id);
  const roundSeqRef = useRef(0);
  const didInitRef = useRef(false);
  const hintSeqRef = useRef(0);
  const hintAbortRef = useRef(null);
  const hintLastIndexRef = useRef(0);
  const selectedSceneIdRef = useRef(DEFAULT_SCENE_ID);

  // Separate live ambient Marathi street calls (POST /api/tts)
  const ambient = useAmbientCall({ muted });

  const viewScene = normalizeScene(conversation?.scene ?? { id: selectedSceneId });
  const sceneCopy = copyForScene(viewScene);
  const {
    stallName,
    shopkeeperName: shopkeeper,
    shopkeeperEnglish,
    avatar,
    role,
    sceneLabel,
    startAsk,
    footerLabel: sceneFooterLabel,
  } = viewScene;
  const starters = startersForScene(viewScene.id);
  const currentVoice = VOICES.find((v) => v.id === speaker) ?? VOICES[0];

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      if (next) ambient.stop();
      return next;
    });
  };

  // Sync theme-color meta tag dynamically for mobile browser chrome
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", viewScene.id === "auto-driver" ? "#141106" : "#180707");
  }, [viewScene.id]);

  // Lenis smooth cinema inertia scroll synced to GSAP ticker + ScrollTrigger
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return undefined;

    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      touchMultiplier: 1.4,
    });
    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);

    const raf = (time) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(raf);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Sticky header opaque scrim toggle + filmstrip chapter progress rail
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 10);
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      setScrollPct(Math.max(0, Math.min(1, window.scrollY / max)));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // ScrollTrigger 3D camera choreography + Devanagari parallax watermark drift
  useEffect(() => {
    if (!heroRef.current) return undefined;
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: heroRef.current,
        start: "top top",
        end: "bottom top",
        scrub: true,
        onUpdate: (self) => {
          scrollProgressRef.current = self.progress;
          if (watermarkRef.current) {
            watermarkRef.current.style.transform = `translate3d(0, ${Math.round(self.progress * -90)}px, 0)`;
          }
        },
      });
    });
    return () => ctx.revert();
  }, []);

  // Elastic motion-graphic slider pill + comet light-streak on scene switch
  useLayoutEffect(() => {
    const idx = SCENE_CHOICES.findIndex((c) => c.id === selectedSceneId);
    const btn = pickerBtnRefs.current[idx];
    const pill = pickerPillRef.current;
    const comet = pickerCometRef.current;
    if (!btn || !pill) return;

    const place = (animate = false) => {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const target = { x: btn.offsetLeft, width: btn.offsetWidth };
      if (reduced || !animate) {
        gsap.set(pill, target);
        return;
      }

      gsap.killTweensOf(pill);
      gsap
        .timeline()
        .to(pill, {
          x: target.x,
          width: target.width,
          duration: 0.48,
          ease: "power3.out",
        })
        .to(
          pill,
          { scaleX: 1.16, scaleY: 0.86, duration: 0.14, ease: "power2.out" },
          0,
        )
        .to(
          pill,
          { scaleX: 1, scaleY: 1, duration: 0.42, ease: "elastic.out(1.2, 0.45)" },
          0.14,
        );

      if (comet) {
        gsap.fromTo(
          comet,
          { xPercent: -120, opacity: 0.95 },
          { xPercent: 220, opacity: 0, duration: 0.52, ease: "power2.out" },
        );
      }
    };

    place(pickerInitializedRef.current);
    pickerInitializedRef.current = true;
    const onResize = () => place(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [selectedSceneId]);

  const setClipState = useCallback((id, next) => {
    const nextClips = { ...clipsRef.current };
    if (next === null) delete nextClips[id];
    else nextClips[id] = next;
    clipsRef.current = nextClips;
    setClips(nextClips);
  }, []);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) audio.pause();
    activeClipIdRef.current = null;
    setActiveClipId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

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
    onRecordStart: () => {
      ambient.stop();
      stopPlayback();
    },
  });

  const cancelHintRequest = useCallback(() => {
    hintSeqRef.current += 1;
    const c = hintAbortRef.current;
    hintAbortRef.current = null;
    if (c) c.abort();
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
        const res = await fetch(`/api/conversation/${conversation.id}/hint?index=${requestedIndex}`, {
          signal: controller.signal,
        });
        const payload = await readJson(res);
        if (seq !== hintSeqRef.current) return;
        if (!res.ok || !payload?.hint) throw apiError(payload, `Could not fetch a hint (${res.status}).`);
        const nh = payload.hint;
        setHint({
          id: String(nh.id ?? "hint"),
          label: String(nh.label ?? "Hint"),
          marathi: String(nh.marathi),
          hindi: String(nh.hindi),
          tip: String(nh.tip ?? ""),
          position: Number.isInteger(nh.position) ? nh.position : 0,
          total: Number.isInteger(nh.total) && nh.total > 0 ? nh.total : 1,
        });
        setHintLoading(false);
      } catch (caught) {
        if (seq !== hintSeqRef.current || caught?.name === "AbortError") return;
        setHintLoading(false);
        setHintError({ message: caught?.message || "Could not fetch a hint." });
      } finally {
        if (hintAbortRef.current === controller) hintAbortRef.current = null;
      }
    },
    [cancelHintRequest, conversation, sending, starting, voiceBusy],
  );

  useEffect(() => {
    resetHint();
  }, [conversation?.id, conversation?.askPrice, conversation?.turnNumber, conversation?.status, resetHint]);

  // Price drop foley coin clink + floating delta + 3D reaction pulse
  useEffect(() => {
    const cur = conversation?.askPrice;
    if (!Number.isFinite(cur)) {
      prevAskRef.current = null;
      return undefined;
    }
    if (prevAskRef.current !== null && cur < prevAskRef.current) {
      const diff = prevAskRef.current - cur;
      setLastDelta(diff);
      setPricePulseKey((k) => k + 1);
      setPriceDropCount((c) => c + 1);
      setReactionPulse({ id: Date.now(), mood: "warm" });
      playCoinClink(mutedRef.current);
      const t = window.setTimeout(() => setLastDelta(null), 1750);
      prevAskRef.current = cur;
      return () => window.clearTimeout(t);
    }
    if (prevAskRef.current !== null && cur === prevAskRef.current && (conversation?.turnNumber ?? 0) > 0) {
      setReactionPulse({ id: Date.now(), mood: "firm" });
    }
    prevAskRef.current = cur;
    return undefined;
  }, [conversation?.id, conversation?.askPrice, conversation?.turnNumber]);

  useEffect(() => {
    prevAskRef.current = null;
    setLastDelta(null);
  }, [selectedSceneId]);

  const cleanupVoice = useCallback(() => {
    for (const c of controllersRef.current.values()) c.abort();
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

  const playClipUrl = useCallback(
    async (clipId, url) => {
      ambient.stop();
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
        if (activeClipIdRef.current === clipId) setIsPlaying(false);
      }
    },
    [ambient],
  );

  const playClip = useCallback(
    async (message, { autoplay = true } = {}) => {
      const { id, marathi } = message;
      const audio = audioRef.current;
      if (!audio || !id || !marathi) return;
      const existing = clipsRef.current[id];
      if (existing?.status === "loading") return;

      ambient.stop();

      if (existing?.status === "ready" && existing.url) {
        if (activeClipIdRef.current === id) {
          if (audio.paused) {
            if (audio.ended) audio.currentTime = 0;
            try {
              await audio.play();
            } catch {
              setIsPlaying(false);
            }
          } else audio.pause();
        } else {
          await playClipUrl(id, existing.url);
        }
        return;
      }

      stopPlayback();
      const controller = new AbortController();
      controllersRef.current.set(id, controller);
      setClipState(id, { status: "loading" });

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: marathi, speaker: speakerRef.current }),
          signal: controller.signal,
        });
        if (!res.ok) throw apiError(await readJson(res), `Voice failed (${res.status}).`);
        const blob = await res.blob();
        if (!blob.size) throw apiError(null, "Empty audio.");
        if (controllersRef.current.get(id) !== controller) return;
        controllersRef.current.delete(id);
        const url = URL.createObjectURL(blob);
        setClipState(id, { status: "ready", url });
        if (autoplay) await playClipUrl(id, url);
      } catch (caught) {
        if (controllersRef.current.get(id) !== controller) return;
        controllersRef.current.delete(id);
        if (caught?.name === "AbortError") return;
        setClipState(id, { status: "error", error: { message: caught?.message || "Voice failed." } });
      }
    },
    [ambient, playClipUrl, setClipState, stopPlayback],
  );

  const startNewRound = useCallback(
    async (sceneIdArg, { triggerAmbient = false } = {}) => {
      const requestedId = typeof sceneIdArg === "string" ? sceneIdArg : selectedSceneIdRef.current;
      const requestedScene = sceneMetaForId(requestedId);
      const switching = Boolean(conversation && conversation.scene?.id !== requestedScene.id);

      const seq = roundSeqRef.current + 1;
      roundSeqRef.current = seq;
      selectedSceneIdRef.current = requestedScene.id;
      setSelectedSceneId(requestedScene.id);

      cancelVoice();
      resetHint();
      setStarting(true);
      setStartError(null);
      setSendError(null);
      if (switching) {
        cleanupVoice();
        setConversation(null);
      }

      try {
        const res = await fetch("/api/conversation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scene: requestedScene.id }),
        });
        const payload = await readJson(res);
        if (!res.ok || !payload?.conversation) throw apiError(payload, `Could not open round (${res.status}).`);
        if (seq !== roundSeqRef.current) return;
        cleanupVoice();
        setConversation(payload.conversation);
        setStarting(false);
        setSending(false);
        setPendingText(null);
        setText("");
        if (triggerAmbient) void ambient.playCall(requestedScene.id);
      } catch (caught) {
        if (seq !== roundSeqRef.current) return;
        setStarting(false);
        setStartError({
          scope: "start",
          message: caught instanceof TypeError ? "Could not reach the Mol-Bhav server." : caught?.message || "Error.",
          hint: "Make sure the server is running, then try again.",
        });
      }
    },
    [ambient, cancelVoice, cleanupVoice, conversation, resetHint],
  );

  const handleShutterComplete = () => {
    setShowSplash(false);
    setLetterboxOpen(true);
    // Retract widescreen 2.39:1 cinema letterbox bars cleanly right after shutter opens
    if (topBarRef.current && botBarRef.current) {
      gsap.to([topBarRef.current, botBarRef.current], {
        scaleY: 0,
        duration: 0.72,
        ease: "power3.inOut",
        onComplete: () => setLetterboxOpen(false),
      });
    }
    void ambient.playCall("vegetable-stall");
    try {
      if (!localStorage.getItem(TOUR_STORAGE_KEY)) {
        window.setTimeout(() => setTourOpen(true), 780);
      }
    } catch {
      // ignore
    }
  };

  function handleSceneSelect(sceneId) {
    if (starting || sending || voiceBusy) return;
    if (sceneId === selectedSceneIdRef.current && conversation) return;
    ambient.stop();

    // Cinematic optical wipe (Crimson iris for Tomato / Headlight sweep for Auto)
    setWipeScene(sceneId);
    window.setTimeout(() => setWipeScene(null), 760);

    startNewRound(sceneId, { triggerAmbient: true });
  }

  function handleScrollToTheatre(e) {
    e?.preventDefault?.();
    ambient.stop();
    theatreRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function submitLine(rawText) {
    const cleanText = rawText.replace(/\s+/g, " ").trim();
    if (!cleanText || !conversation || conversation.status !== "active" || sending || starting || voiceBusy) return;
    ambient.stop();
    resetHint();
    setSending(true);
    setPendingText(cleanText);
    setSendError(null);
    setStartError(null);
    setText("");
    dismissVoice();

    try {
      const res = await fetch(`/api/conversation/${conversation.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanText }),
      });
      const payload = await readJson(res);
      if (!res.ok) throw apiError(payload, `${shopkeeperEnglish} could not answer (${res.status}).`);
      setConversation(payload.conversation);
      setPendingText(null);
      setSending(false);
      if (payload.conversation?.endReason === "deal") setReactionPulse({ id: Date.now(), mood: "deal" });
      if (payload.reply) playClip(payload.reply, { autoplay: true });
    } catch (caught) {
      setPendingText(null);
      setSending(false);
      setSendError({
        scope: "send",
        code: caught?.code || "REQUEST_FAILED",
        message: caught instanceof TypeError ? "Could not reach the server." : caught?.message || "Could not send.",
        hint: "Try sending your line again.",
      });
      setText(cleanText);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }

  const clearMicPointer = (e) => {
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  const holdHandlers = {
    onPointerDown: (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (voiceBlocked || voiceBusy) return;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
      startVoiceHold();
    },
    onPointerUp: (e) => {
      clearMicPointer(e);
      endVoiceHold();
    },
    onPointerCancel: (e) => {
      clearMicPointer(e);
      endVoiceHold();
    },
    onKeyDown: (e) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      if (!e.repeat && !voiceBlocked && !voiceBusy) startVoiceHold();
    },
    onKeyUp: (e) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      endVoiceHold();
    },
    onContextMenu: (e) => e.preventDefault(),
  };

  useEffect(() => {
    if (!voiceResult) return;
    resetHint();
    setText(voiceResult.transcript);
    setSendError(null);
  }, [voiceResult, resetHint]);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    startNewRound(DEFAULT_SCENE_ID, { triggerAmbient: false });
  }, [startNewRound]);

  useEffect(() => {
    const t = threadRef.current;
    if (t) t.scrollTop = t.scrollHeight;
  }, [conversation?.id, conversation?.messages?.length, pendingText, sending, starting]);

  // ─── Derived view state ───────────────────────────────────────────────────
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
  const savedAmount = isDeal && Number.isFinite(dealPrice) ? Math.max(0, startAsk - dealPrice) : 0;
  const canSend =
    Boolean(conversation) && isActiveRound && !sending && !starting && !voiceBusy && text.trim().length > 0;
  const canTalk = Boolean(conversation) && isActiveRound && !sending && !starting;
  const canHint = Boolean(conversation) && isActiveRound && !sending && !starting && !voiceBusy;
  const showStarters =
    Boolean(conversation) && isActiveRound && turnNumber === 0 && !sending && !starting && voiceStatus === "idle" && !hint;

  const reviewTranscript = voiceResult?.transcript ?? "";
  const reviewAmounts = voiceResult ? extractAmounts(reviewTranscript) : [];
  const reviewAmountsArePrices = voiceResult ? PRICE_WORD_PATTERN.test(reviewTranscript) : false;

  let stageMode = "idle";
  if (isDeal) stageMode = "deal";
  else if (voiceStatus === "recording" || voiceStatus === "requesting") stageMode = "listening";
  else if (sending || voiceStatus === "transcribing") stageMode = "thinking";
  else if (isPlaying) stageMode = "speaking";

  let moodLabel = "Opening quote";
  if (isDeal) moodLabel = "Deal!";
  else if (isWalkAway) moodLabel = "Goodbye";
  else if (turnNumber >= maxTurns - 1 && isActiveRound) moodLabel = "Last chance";
  else if (askPrice < startAsk) moodLabel = "Warming up";
  else if (turnNumber > 0) moodLabel = "Firm";

  let guideLine = `Speak or type to negotiate — ${maxTurns - turnNumber} turns left.`;
  if (voiceStatus === "recording") guideLine = "Listening… release the mic button when finished.";
  else if (voiceStatus === "review") guideLine = "Review your words and ₹ amount below before sending.";
  else if (turnNumber === maxTurns - 1 && isActiveRound) guideLine = "Final turn — accept the rate or make your best offer.";
  else if (isFinished) guideLine = "Round complete — see your score and 3 better Marathi phrases below.";

  let stallLabel = sceneCopy.atPlace;
  let stallDot = "bg-[#4C9A52]";
  let stallBusy = false;
  if (starting) {
    stallLabel = conversation ? "Opening new round" : sceneCopy.openingPlace;
    stallDot = "bg-[var(--accent-highlight)]";
    stallBusy = true;
  } else if (sending) {
    stallLabel = `${shopkeeperEnglish} is thinking`;
    stallDot = "bg-[var(--accent-highlight)]";
    stallBusy = true;
  } else if (isFinished) {
    stallLabel = isDeal ? "Deal agreed" : isWalkAway ? "Walked away" : "Round over";
    stallDot = isDeal ? "bg-[#4C9A52]" : "bg-[var(--ink-muted)]";
  } else if (isPlaying) {
    stallLabel = `${shopkeeperEnglish} speaking`;
    stallDot = "bg-[#4C9A52]";
    stallBusy = true;
  }

  let micLabel = "Hold to speak";
  if (voiceStatus === "requesting") micLabel = "Allow mic…";
  else if (voiceStatus === "recording") micLabel = `Listening ${formatTimer(voiceSeconds)}`;
  else if (voiceStatus === "transcribing") micLabel = "Transcribing…";
  else if (voiceStatus === "review" || voiceStatus === "error") micLabel = "Hold to retry";

  const bannerError = startError ?? sendError;

  return (
    <div data-scene={viewScene.id} className="cinema-backdrop min-h-dvh text-[var(--ink-primary)]">
      {/* Corrugated steel shutter — plays on EVERY load/reload */}
      {showSplash && <SplashLoader muted={muted} onComplete={handleShutterComplete} />}

      {/* 5-step interactive spotlight tour */}
      <GuidedTour open={tourOpen} onClose={() => setTourOpen(false)} />

      {/* Cinematic optical wipe on scene switch */}
      {wipeScene && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-[80] ${
            wipeScene === "auto-driver" ? "scene-wipe-auto" : "scene-wipe-veg"
          }`}
        />
      )}

      {/* Widescreen 2.39:1 Cinema Letterbox Bars (retract after shutter locks open) */}
      {(showSplash || letterboxOpen) && (
        <div className="pointer-events-none fixed inset-0 z-[70]" aria-hidden="true">
          <div
            ref={topBarRef}
            className="absolute inset-x-0 top-0 h-[8dvh] origin-top bg-black will-change-transform"
          />
          <div
            ref={botBarRef}
            className="absolute inset-x-0 bottom-0 h-[8dvh] origin-bottom bg-black will-change-transform"
          />
        </div>
      )}

      {/* Optional zero-code Kling AI video backdrop slot */}
      {ENABLE_VIDEO_BACKDROP && (
        <video
          aria-hidden="true"
          autoPlay
          loop
          muted
          playsInline
          className="pointer-events-none fixed inset-0 z-0 h-full w-full object-cover opacity-25"
          src={viewScene.id === "auto-driver" ? "/media/auto-loop.mp4" : "/media/tomato-loop.mp4"}
        />
      )}

      {/* Ambient cinema lighting, swaying tungsten bulb pool, Devanagari parallax watermark */}
      <div className="cinema-spotlight" aria-hidden="true" />
      {!sceneCopy.isAuto && (
        <div
          aria-hidden="true"
          className="tungsten-sway pointer-events-none fixed -top-12 right-[12%] z-[1] h-[55dvh] w-[42vw] rounded-full opacity-25"
          style={{ background: "radial-gradient(circle, #F2B866 0%, transparent 68%)" }}
        />
      )}
      <div
        ref={watermarkRef}
        aria-hidden="true"
        lang="mr"
        className="pointer-events-none fixed inset-x-0 top-[24dvh] z-[1] select-none overflow-hidden whitespace-nowrap text-center font-serif text-[22vw] font-bold leading-none text-[var(--ink-primary)] opacity-[0.032] will-change-transform lg:text-[15vw]"
      >
        {sceneCopy.isAuto ? "डेक्कन" : "ताजे टोमॅटो"}
      </div>
      <div className="cinema-vignette" aria-hidden="true" />
      <div className="film-grain" aria-hidden="true" />

      {/* Full-bleed WebGL2 3D World (loads & compiles smoothly while shutter is closed) */}
      <div className="pointer-events-none fixed inset-0 z-[2]">
        <Suspense fallback={null}>
          <MarketStage3D
            ref={stageRef}
            sceneId={viewScene.id}
            mode={stageMode}
            priceDropTrigger={priceDropCount}
            reactionPulse={reactionPulse}
            ambientActive={ambient.playing}
            muted={muted}
            scrollProgressRef={scrollProgressRef}
            onInteract={() => setHasInteracted(true)}
          />
        </Suspense>
      </div>

      {/* Small ambient Marathi street-call caption (tucked clear of mic dock) */}
      {(ambient.caption || ambient.blockedScene) && (
        <div className="fixed left-3 top-[6.6rem] z-30 max-w-[270px] sm:bottom-5 sm:left-auto sm:right-5 sm:top-auto sm:max-w-[300px]">
          {ambient.caption ? (
            <div className="dusk-glass flex items-start gap-2 rounded-2xl px-3 py-2 text-xs">
              <span className="mt-0.5 text-[var(--accent-highlight)]">{ambient.playing ? "🔊" : "📣"}</span>
              <div className="min-w-0">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-[var(--accent-highlight)]">
                  Street call
                </p>
                <p lang="mr" className="mt-0.5 font-semibold leading-snug text-[var(--ink-primary)]">
                  “{ambient.caption.marathi}”
                </p>
                <p className="mt-0.5 text-[10px] italic text-[var(--ink-muted)]">{ambient.caption.english}</p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void ambient.playCall(ambient.blockedScene)}
              className="dusk-glass rounded-full px-3.5 py-1.5 text-[11px] font-semibold text-[var(--ink-primary)]"
            >
              🔊 Hear street call
            </button>
          )}
        </div>
      )}

      {/* Opaque-scrim sticky header + ultra-thin filmstrip chapter rail */}
      <header
        className="safe-top fixed inset-x-0 top-0 z-40 px-3 pb-2 transition-colors duration-300 sm:px-6"
        style={{
          backgroundColor: scrolled ? "var(--header-scrim)" : "transparent",
          borderBottom: scrolled ? "1px solid var(--hairline)" : "1px solid transparent",
        }}
      >
        {/* Ultra-thin scroll progress rail */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] origin-left"
          style={{
            backgroundColor: "var(--accent-highlight)",
            transform: `scaleX(${scrollPct})`,
          }}
        />
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 sm:flex-nowrap">
          <div className="flex min-w-0 items-center gap-2">
            <MolBhavLogo sceneId={viewScene.id} />
            <span className="hidden items-center gap-1 rounded-full border border-[var(--hairline-soft)] bg-black/30 px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--ink-muted)] lg:inline-flex">
              <span lang="hi">हिंदी</span> → <span lang="mr">मराठी</span>
            </span>
          </div>

          <div className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto sm:shrink-0 sm:gap-2">
            {/* Desktop cinema chapter ticks */}
            <nav aria-label="Chapters" className="mr-1 hidden items-center gap-2.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-[var(--ink-muted)] xl:flex">
              <button type="button" onClick={() => setShowSplash(true)} className="hover:text-[var(--accent-highlight)]">
                01 Shutter
              </button>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                className={scrollPct < 0.25 ? "text-[var(--accent-highlight)]" : "hover:text-[var(--ink-primary)]"}
              >
                02 Market
              </button>
              <button
                type="button"
                onClick={handleScrollToTheatre}
                className={scrollPct >= 0.25 && scrollPct < 0.85 ? "text-[var(--accent-highlight)]" : "hover:text-[var(--ink-primary)]"}
              >
                03 Bargain
              </button>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" })}
                className={scrollPct >= 0.85 ? "text-[var(--accent-highlight)]" : "hover:text-[var(--ink-primary)]"}
              >
                04 Bill
              </button>
            </nav>

            {/* Compact controls visible on BOTH mobile & desktop */}
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="shrink-0 rounded-full border border-[var(--hairline-soft)] bg-black/30 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ink-muted)] hover:border-[var(--accent-highlight)] hover:text-[var(--ink-primary)]"
            >
              ? Tour
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Unmute sound" : "Mute sound"}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--hairline-soft)] bg-black/30 text-xs text-[var(--ink-primary)] hover:border-[var(--accent-highlight)]"
            >
              {muted ? "🔇" : "🔊"}
            </button>

            {/* Scene picker (outside <section>) with elastic comet motion graphic */}
            <div
              role="group"
              aria-label="Choose a scene"
              className="relative grid min-w-0 flex-1 grid-cols-2 overflow-hidden rounded-full border border-[var(--hairline)] bg-black/50 p-0.5 shadow-[inset_0_2px_8px_rgba(0,0,0,0.65)] sm:flex sm:flex-none sm:items-center"
            >
              <span
                ref={pickerPillRef}
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0.5 top-0.5 left-0 overflow-hidden rounded-full shadow-[0_0_20px_var(--spotlight-main),inset_0_1px_0_rgba(255,255,255,0.45)]"
                style={{ backgroundColor: "var(--accent-primary)", width: "48%" }}
              >
                <span
                  ref={pickerCometRef}
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/60 to-transparent opacity-0"
                />
              </span>
              {SCENE_CHOICES.map((choice, idx) => {
                const active = selectedSceneId === choice.id;
                const isChoiceAuto = choice.id === "auto-driver";
                return (
                  <button
                    key={choice.id}
                    ref={(el) => {
                      pickerBtnRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => handleSceneSelect(choice.id)}
                    disabled={starting || sending || voiceBusy}
                    aria-pressed={active}
                    title={`${choice.menuLabel} · ${choice.shortMarathi}`}
                    className={`relative z-10 flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold transition-colors disabled:opacity-60 sm:min-h-8 sm:px-3.5 sm:text-xs ${
                      active ? "text-[var(--accent-ink-on)]" : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {/* Animated mini SVG scene emblem inside the slider */}
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 ${
                        active ? "scale-110 rotate-0" : "scale-95 opacity-70"
                      }`}
                    >
                      {isChoiceAuto ? (
                        <>
                          <path
                            d="M4 13V9.5C4 7.5 5.4 6 7.5 6H12.5C14.8 6 16.5 7.7 16.5 10V13H4Z"
                            fill="currentColor"
                            fillOpacity="0.24"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinejoin="round"
                          />
                          <circle cx="6.5" cy="14" r="1.6" fill="currentColor" />
                          <circle cx="14" cy="14" r="1.6" fill="currentColor" />
                          <circle cx="15.8" cy="10.2" r="1" fill="currentColor" />
                        </>
                      ) : (
                        <>
                          <ellipse
                            cx="10"
                            cy="11.2"
                            rx="5.6"
                            ry="4.6"
                            fill="currentColor"
                            fillOpacity="0.24"
                            stroke="currentColor"
                            strokeWidth="1.6"
                          />
                          <path
                            d="M10 6.5C10 5 11 4 12.2 3.8M7.5 6.8L10 7.6L12.5 6.8"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                          />
                        </>
                      )}
                    </svg>
                    <span className="truncate">{choice.menuLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <main id="game" className="relative z-10 mx-auto w-full max-w-[1320px] px-3.5 sm:px-6 lg:px-8">
        {/* ─── Hero Section (Dedicated Phone / Tablet Portrait / Desktop) ──── */}
        <div
          ref={heroRef}
          onClick={() => stageRef.current?.triggerBounce()}
          className={`flex min-h-[92dvh] cursor-pointer flex-col justify-end pb-8 pt-[42dvh] transition-opacity duration-500 sm:min-h-[90dvh] sm:pb-12 sm:pt-[44dvh] lg:min-h-[88dvh] lg:max-w-[50%] lg:justify-center lg:pt-24 ${
            showSplash ? "opacity-0" : "opacity-100"
          }`}
        >
          <p className="text-[10.5px] font-bold uppercase tracking-[0.26em] text-[var(--accent-highlight)] sm:text-[11px]">
            {sceneCopy.isAuto ? "Auto Ride · Pune Stand · ₹120" : "Tomato Stall · Bhaji Mandi · ₹40/kg"}
          </p>

          <h1 className="mt-2.5 font-serif text-[40px] font-semibold leading-[0.98] tracking-[-0.025em] text-[var(--ink-primary)] sm:text-[58px] lg:text-[70px]">
            Bargain aloud.
            <span className="hero-accent-text block italic">Learn real Marathi.</span>
          </h1>

          <p className="mt-3.5 max-w-[44ch] text-[13.5px] leading-relaxed text-[var(--ink-muted)] sm:text-[15.5px]">
            Practise real Pune market and auto-rickshaw haggling aloud. Speak Marathi or mixed Hindi, lower the price
            within 8 turns, and score out of 100.
          </p>

          <p className="mt-3 border-l-2 border-[var(--accent-primary)] pl-3 text-xs leading-relaxed text-[var(--ink-muted)]">
            <strong className="font-semibold text-[var(--ink-primary)]">
              {sceneCopy.isAuto
                ? "Santosh Bhau · Shivaji Nagar → Deccan Auto · ₹120"
                : "Ramu Kaka · Fresh Heirloom Tomatoes · ₹40/kg"}
            </strong>
            <br />
            {sceneCopy.isAuto
              ? "Talk like a daily commuter, stay respectful, and lock a fair fare."
              : "Polite Marathi and a fair reason lower the rate."}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <a
              href="#bargain-theatre"
              onClick={handleScrollToTheatre}
              className="tactile-cta inline-flex min-h-12 items-center justify-center rounded-full px-7 text-sm font-bold text-[var(--accent-ink-on)] transition-transform hover:-translate-y-0.5"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              Start bargaining
            </a>
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="rounded-full border border-[var(--hairline)] bg-black/25 px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-highlight)]"
            >
              Take a 20s tour
            </button>
          </div>

          <p
            className={`mt-5 text-[11px] font-medium tracking-[0.1em] text-[var(--ink-muted)]/80 transition-opacity duration-500 ${
              hasInteracted ? "opacity-0" : "opacity-100"
            }`}
          >
            Move or drag · Tap anywhere to {sceneCopy.isAuto ? "honk & flash" : "bounce"}
          </p>
        </div>

        {/* ─── Conversation Theatre (Thumb-first on mobile, cinematic on desktop) ─ */}
        <div ref={theatreRef} id="bargain-theatre" className="scroll-mt-24 pb-16 pt-2 lg:max-w-[64%]">
          <section aria-label={`Bargain with ${shopkeeperEnglish}`} className="dusk-glass overflow-hidden rounded-[26px]">
            {/* Header row — first child div holds status chip span.rounded-full */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--hairline)] px-4 py-3.5 sm:px-7 sm:py-4">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--accent-highlight)]">
                  {sceneLabel} · {sceneCopy.ledgerTitle}
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                  <h2 className="font-serif text-[22px] font-semibold italic leading-tight text-[var(--ink-primary)] sm:text-[27px]">
                    {shopkeeperEnglish}
                  </h2>
                  <span lang="mr" className="text-sm font-medium text-[var(--ink-muted)]">
                    · {shopkeeper}
                  </span>
                  <span className="rounded-full border border-[var(--hairline-soft)] bg-black/30 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-highlight)]">
                    {moodLabel}
                  </span>
                </div>
              </div>

              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-black/35 px-3 py-1 text-[11px] font-semibold text-[var(--ink-primary)]">
                <span className={`h-1.5 w-1.5 rounded-full ${stallDot} ${stallBusy ? "animate-pulse" : ""}`} />
                {stallLabel}
              </span>
            </div>

            {/* Compact Price Meter + Utility Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--hairline-soft)] bg-black/25 px-4 py-2.5 sm:px-7 sm:py-3">
              <div className="relative flex items-center gap-2.5" data-tour="price-meter">
                {lastDelta !== null && (
                  <span className="animate-delta-float pointer-events-none absolute -top-4 left-3 text-xs font-extrabold text-[#4C9A52]">
                    −₹{lastDelta}
                  </span>
                )}
                <div
                  className={`flex items-center gap-2 border px-3 py-1.5 ${
                    sceneCopy.isAuto ? "rounded-lg pl-3" : "brass-tag-notch pl-4"
                  }`}
                  style={{ backgroundColor: "var(--meter-bg)", borderColor: "var(--meter-border)" }}
                >
                  {sceneCopy.isAuto && (
                    <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#E03126]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E03126]" />
                      HIRED
                    </span>
                  )}
                  <span
                    key={`${viewScene.id}-${askPrice}-${pricePulseKey}`}
                    className="animate-drum-roll font-serif text-[21px] font-semibold leading-none tabular-nums"
                    style={{ color: "var(--price-ink)" }}
                  >
                    ₹{isDeal && Number.isFinite(dealPrice) ? dealPrice : askPrice}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    / {sceneCopy.unit}
                  </span>
                </div>
                <TurnArcMini turnNumber={turnNumber} maxTurns={maxTurns} />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceMenuOpen((v) => !v);
                      setInfoOpen(false);
                    }}
                    className="rounded-full border border-[var(--hairline-soft)] bg-black/30 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-muted)] hover:border-[var(--accent-highlight)] hover:text-[var(--ink-primary)]"
                  >
                    Voice: <span className="text-[var(--ink-primary)]">{currentVoice.name}</span> ▾
                  </button>
                  {voiceMenuOpen && (
                    <div className="dusk-glass pill-blur absolute right-0 top-full z-30 mt-2 w-48 rounded-2xl p-1.5">
                      {VOICES.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          title={v.id}
                          onClick={() => {
                            setVoiceMenuOpen(false);
                            if (v.id !== speakerRef.current) {
                              speakerRef.current = v.id;
                              setSpeaker(v.id);
                              cleanupVoice();
                            }
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs ${
                            v.id === speaker
                              ? "bg-[var(--accent-soft)] font-bold text-[var(--accent-highlight)]"
                              : "text-[var(--ink-primary)] hover:bg-white/5"
                          }`}
                        >
                          <span>
                            {v.name} <span className="opacity-65">· {v.label}</span>
                          </span>
                          {v.id === speaker && <CheckIcon className="h-3 w-3" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setInfoOpen((v) => !v);
                      setVoiceMenuOpen(false);
                    }}
                    className="rounded-full border border-[var(--hairline-soft)] bg-black/30 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-muted)] hover:border-[var(--accent-highlight)] hover:text-[var(--ink-primary)]"
                  >
                    ? Code sets the price
                  </button>
                  {infoOpen && (
                    <div className="dusk-glass pill-blur absolute right-0 top-full z-30 mt-2 w-60 rounded-2xl p-3.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                      <p className="font-semibold text-[var(--ink-primary)]">How pricing & scoring work</p>
                      <p className="mt-1">
                        Every rupee drop is calculated by fixed server rules. Score: 60% price · 20% politeness · 20%
                        Marathi turns.
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => startNewRound()}
                  disabled={starting || sending || !conversation}
                  className="rounded-full border border-[var(--hairline-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-muted)] hover:border-[var(--accent-highlight)] hover:text-[var(--ink-primary)] disabled:opacity-45"
                >
                  New round
                </button>
              </div>
            </div>

            <div className="border-b border-[var(--hairline-soft)] px-4 py-2 text-[11px] text-[var(--ink-muted)] sm:px-7">
              {guideLine}
            </div>

            {/* Open conversation thread (data-lenis-prevent keeps internal scrolling crisp) */}
            <div
              ref={threadRef}
              data-lenis-prevent
              role="log"
              aria-live="polite"
              aria-relevant="additions text"
              aria-label={`Conversation with ${shopkeeperEnglish}`}
              className="thread-scroll max-h-[min(52vh,490px)] min-h-[240px] overflow-y-auto px-4 py-5 sm:px-7"
            >
              {!conversation ? (
                <div className="flex min-h-[200px] flex-col items-center justify-center text-center">
                  {starting ? (
                    <span className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--hairline)] border-t-[var(--accent-highlight)]" />
                  ) : startError ? (
                    <div role="alert">
                      <p className="text-sm font-bold text-[#FAF2EC]">{startError.message}</p>
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">{startError.hint}</p>
                      <button
                        type="button"
                        onClick={() => startNewRound()}
                        className="mt-3 rounded-full px-4 py-1.5 text-xs font-bold text-[var(--accent-ink-on)]"
                        style={{ backgroundColor: "var(--accent-primary)" }}
                      >
                        Try again
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-5">
                  {messages.map((message) => {
                    if (message.role === "player") {
                      return (
                        <div key={message.id} className="flex animate-pop flex-col items-end">
                          <span className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                            You
                          </span>
                          <div
                            className="max-w-[90%] rounded-2xl rounded-br-sm border px-4 py-2.5 text-[15px] leading-relaxed text-[var(--ink-primary)] sm:max-w-[78%] sm:text-[16px]"
                            style={{
                              backgroundColor: "var(--player-bubble-bg)",
                              borderColor: "var(--player-bubble-border)",
                            }}
                          >
                            {message.text}
                          </div>
                        </div>
                      );
                    }
                    const clip = clips[message.id] ?? { status: "idle" };
                    const active = activeClipId === message.id;
                    return (
                      <div key={message.id} className="animate-pop border-l-2 border-[var(--accent-primary)] pl-3.5 sm:pl-5">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-highlight)]">
                            {shopkeeper} · {shopkeeperEnglish}
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)]/70">{avatar}</span>
                        </div>
                        <p lang="mr" className="mt-1.5 text-[19px] font-semibold leading-[1.55] text-[var(--ink-primary)] sm:text-[22px]">
                          {message.marathi}
                        </p>
                        <p lang="hi" className="mt-1 text-[13.5px] leading-relaxed text-[var(--ink-muted)] sm:text-[14.5px]">
                          {message.hindi}
                        </p>
                        <div className="max-w-md">
                          <VoiceNote
                            clip={clip}
                            isActive={active}
                            isPlaying={active && isPlaying}
                            currentTime={active ? currentTime : 0}
                            duration={active ? duration : 0}
                            onToggle={() => playClip(message, { autoplay: true })}
                            onSeek={(t) => {
                              if (audioRef.current) {
                                audioRef.current.currentTime = t;
                                setCurrentTime(t);
                              }
                            }}
                            speakerName={shopkeeperEnglish}
                          />
                        </div>
                      </div>
                    );
                  })}

                  {pendingText && (
                    <div className="flex flex-col items-end opacity-75">
                      <span className="mb-1 text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        Sending…
                      </span>
                      <div
                        className="max-w-[85%] rounded-2xl rounded-br-sm border px-4 py-2.5 text-[15px]"
                        style={{ backgroundColor: "var(--player-bubble-bg)", borderColor: "var(--player-bubble-border)" }}
                      >
                        {pendingText}
                      </div>
                    </div>
                  )}

                  {sending && (
                    <div className="flex items-center gap-2 border-l-2 border-[var(--hairline)] pl-4" role="status">
                      {[0, 1, 2].map((d) => (
                        <span
                          key={d}
                          className="h-1.5 w-1.5 animate-dot rounded-full bg-[var(--accent-highlight)]"
                          style={{ animationDelay: `${d * 160}ms` }}
                        />
                      ))}
                      <span className="text-xs italic text-[var(--ink-muted)]">{shopkeeperEnglish} is thinking…</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Voice Dock / Round Complete (kept as section > div:last-child) */}
            {conversation &&
              (isFinished ? (
                <div className="safe-bottom border-t border-[var(--hairline)] bg-black/30 px-4 py-5 sm:px-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-serif text-[22px] font-semibold italic text-[var(--ink-primary)]">
                        {isDeal
                          ? `Deal agreed at ₹${dealPrice}/${sceneCopy.unit}`
                          : isWalkAway
                            ? "You walked away"
                            : "Round complete"}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {isDeal
                          ? savedAmount > 0
                            ? `Saved ₹${savedAmount} below ₹${startAsk} in ${turnNumber} turns.`
                            : `Agreed at opening ₹${startAsk} in ${turnNumber} turns.`
                          : `${shopkeeperEnglish}’s last ${sceneCopy.askWord} was ₹${askPrice}/${sceneCopy.unit}.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => startNewRound()}
                      className="tactile-cta inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-bold text-[var(--accent-ink-on)]"
                      style={{ backgroundColor: "var(--accent-primary)" }}
                    >
                      <RetryIcon className="h-3.5 w-3.5" />
                      New round
                    </button>
                  </div>
                  <Scorecard
                    scorecard={conversation.scorecard}
                    scene={viewScene}
                    endReason={endReason}
                    muted={muted}
                    onReplay={() => startNewRound()}
                    starting={starting}
                  />
                </div>
              ) : (
                <div className="safe-bottom border-t border-[var(--hairline)] bg-[var(--surface-deep)] px-3.5 pt-3.5 sm:px-7 sm:py-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitLine(text);
                    }}
                  >
                    {bannerError && (
                      <div
                        role="alert"
                        className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#E03126]/55 bg-[#E03126]/[0.14] px-3.5 py-2.5 text-xs"
                      >
                        <p className="font-bold text-[#FAF2EC]">{bannerError.message}</p>
                        <button
                          type="button"
                          onClick={() => (startError ? startNewRound() : submitLine(text))}
                          className="rounded-full bg-[var(--ink-primary)] px-3 py-1 font-bold text-[#180707]"
                        >
                          Try again
                        </button>
                      </div>
                    )}

                    {hint ? (
                      <section
                        aria-label="Bargaining hint"
                        className="mb-3 animate-card-flip rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-elevated)] px-4 py-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-highlight)]">
                            <LightbulbIcon className="h-3.5 w-3.5" />
                            Hint {hint.position + 1} of {hint.total} · {hint.label}
                          </span>
                          <button
                            type="button"
                            onClick={resetHint}
                            aria-label="Dismiss hint"
                            className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                          >
                            <CloseIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p lang="mr" className="mt-1.5 text-[17px] font-semibold text-[var(--ink-primary)]">
                          {hint.marathi}
                        </p>
                        <p lang="hi" className="mt-0.5 text-xs text-[var(--ink-muted)]">
                          {hint.hindi}
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const line = hint.marathi;
                              resetHint();
                              dismissVoice();
                              setText(line);
                              requestAnimationFrame(() => textareaRef.current?.focus());
                            }}
                            className="rounded-full px-3 py-1 text-[11px] font-bold text-[var(--accent-ink-on)]"
                            style={{ backgroundColor: "var(--accent-primary)" }}
                          >
                            Use this line
                          </button>
                          {hint.total > 1 && (
                            <button
                              type="button"
                              onClick={() => requestHint((hint.position + 1) % hint.total)}
                              className="rounded-full border border-[var(--hairline)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-primary)]"
                            >
                              Another hint
                            </button>
                          )}
                        </div>
                      </section>
                    ) : hintLoading ? (
                      <p className="mb-2 text-xs italic text-[var(--accent-highlight)]">Finding a helpful line…</p>
                    ) : hintError ? (
                      <p role="alert" className="mb-2 text-xs text-[#F2B866]">
                        {hintError.message}
                      </p>
                    ) : null}

                    {showStarters && !bannerError && (
                      <div className="mb-3 flex flex-wrap gap-1.5 sm:gap-2">
                        {starters.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              resetHint();
                              dismissVoice();
                              setText(s.marathi);
                              requestAnimationFrame(() => textareaRef.current?.focus());
                            }}
                            className="rounded-full border border-[var(--hairline-soft)] bg-black/30 px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-highlight)]"
                          >
                            <span lang="mr">{s.marathi}</span>
                          </button>
                        ))}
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
                      onRetry={() => {
                        remindVoice();
                        requestAnimationFrame(() => micButtonRef.current?.focus());
                      }}
                      onDismiss={dismissVoice}
                      onCancel={cancelVoice}
                    />

                    {/* Thumb-first mobile / sleek studio desktop voice console */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <div className="flex-1 rounded-2xl border border-[var(--hairline)] bg-black/35 px-3.5 py-2.5 focus-within:border-[var(--accent-highlight)]">
                        <textarea
                          ref={textareaRef}
                          id="player-line"
                          value={text}
                          onChange={(e) => setText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                            e.preventDefault();
                            submitLine(text);
                          }}
                          maxLength={MAX_CHARS}
                          rows={1}
                          disabled={sending || starting || voiceBusy}
                          placeholder="Or type in Marathi, Hindi, or Hinglish…"
                          aria-label={`Your line for ${shopkeeperEnglish}`}
                          className="block w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--ink-primary)] outline-none placeholder:text-[var(--ink-muted)]/60"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-tour="hint-button"
                          onClick={() => requestHint(0)}
                          disabled={!canHint}
                          aria-label="Hint"
                          title="Get a bargaining hint"
                          className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border border-[var(--hairline)] bg-black/30 text-[var(--accent-highlight)] hover:border-[var(--accent-highlight)] disabled:opacity-40 sm:h-11 sm:w-11"
                        >
                          <LightbulbIcon className="h-4 w-4" />
                        </button>

                        <button
                          ref={micButtonRef}
                          type="button"
                          data-tour="mic-button"
                          {...holdHandlers}
                          disabled={!canTalk}
                          className={`hold-button tactile-cta relative inline-flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full border px-4 text-xs font-bold transition disabled:opacity-40 sm:h-11 sm:flex-none ${
                            voiceStatus === "recording"
                              ? "rec-viewfinder border-[#FFE169] bg-[#E03126] text-[#FAF2EC]"
                              : "border-[var(--accent-border)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-highlight)]"
                          }`}
                        >
                          {voiceStatus === "recording" ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold tracking-widest text-[#FFE169]">
                              <span className="h-2 w-2 animate-pulse rounded-full bg-[#FFE169]" />
                              REC
                            </span>
                          ) : (
                            <MicIcon className="h-4 w-4" />
                          )}
                          <span>{micLabel}</span>
                        </button>

                        <button
                          type="submit"
                          disabled={!canSend}
                          aria-label={sending ? `${shopkeeperEnglish} is thinking` : "Send your line"}
                          className="tactile-cta inline-flex h-[52px] shrink-0 items-center justify-center gap-1 rounded-full px-5 text-xs font-bold text-[var(--accent-ink-on)] disabled:opacity-35 sm:h-11 sm:px-4"
                          style={{ backgroundColor: "var(--accent-primary)" }}
                        >
                          <SendIcon className="h-4 w-4" />
                          <span>Send</span>
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              ))}
          </section>

          {/* Clean 3-step Player Journey (zero developer jargon!) */}
          <div className="mt-10 grid gap-5 border-t border-[var(--hairline-soft)] pt-6 text-xs text-[var(--ink-muted)] sm:grid-cols-3">
            <div>
              <p className="font-serif text-base italic text-[var(--accent-highlight)]">01 Listen</p>
              <p className="mt-1">Hear the real opening price in spoken Pune Marathi.</p>
            </div>
            <div>
              <p className="font-serif text-base italic text-[var(--accent-highlight)]">02 Hold &amp; Haggle</p>
              <p className="mt-1">Speak Marathi or mixed Hindi; review your words before sending.</p>
            </div>
            <div>
              <p className="font-serif text-base italic text-[var(--accent-highlight)]">03 Beat the Price</p>
              <p className="mt-1">Score /100 (60% price · 20% politeness · 20% Marathi) + 3 better phrases.</p>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline-soft)] px-4 py-5 text-[11px] text-[var(--ink-muted)] sm:px-6 lg:px-8">
        <span>Mol-Bhav · Powered by Sarvam AI · Fixed code sets the price</span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowSplash(true)}
            className="underline decoration-[var(--hairline)] underline-offset-4 hover:text-[var(--ink-primary)]"
          >
            Replay shutter
          </button>
          <span>
            {sceneFooterLabel} · {stallName} · {role}
          </span>
        </div>
      </footer>

      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (audioRef.current) audioRef.current.currentTime = 0;
        }}
        onError={() => {
          const id = activeClipIdRef.current;
          if (id) setClipState(id, { status: "error", error: { message: "Audio could not be played." } });
          setIsPlaying(false);
        }}
        className="hidden"
      />
    </div>
  );
}
