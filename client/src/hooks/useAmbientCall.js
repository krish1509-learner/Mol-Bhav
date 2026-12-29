import { useCallback, useEffect, useRef, useState } from "react";

export const STREET_CALLS = {
  "vegetable-stall": {
    marathi: "टोमॅटो घ्या हो! ताजे टोमॅटो, चाळीस रुपये किलो!",
    english: "Buy tomatoes! Fresh tomatoes, ₹40/kg!",
    speaker: "nilesh_mr_conversation",
  },
  "auto-driver": {
    marathi: "डेक्कन चला हो! डेक्कनची सवारी, एकशे वीस रुपये!",
    english: "Ride to Deccan! ₹120!",
    speaker: "mukul_mr_stories",
  },
};

/**
 * Separate live background Marathi street calls via POST /api/tts.
 *
 * Strict guarantees:
 * - NEVER appended to chat history, turns, STT, or scorecard.
 * - Memory-cached Map<sceneId, blobUrl> — max 1 TTS call per scene per session.
 * - Cancels cleanly on mute, scene switch, Start bargaining, mic hold, or VoiceNote play.
 * - Zero uncaught NotAllowedError console spam.
 */
export function useAmbientCall({ muted = false }) {
  const [caption, setCaption] = useState(null); // { sceneId, marathi, english } | null
  const [playing, setPlaying] = useState(false);
  const [blockedScene, setBlockedScene] = useState(null);

  const audioRef = useRef(null);
  const cacheRef = useRef(new Map());
  const abortRef = useRef(null);
  const fadeTimerRef = useRef(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const stop = useCallback(() => {
    if (fadeTimerRef.current) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
    setPlaying(false);
    setCaption(null);
  }, []);

  useEffect(() => {
    if (muted) stop();
  }, [muted, stop]);

  const playCall = useCallback(
    async (sceneId) => {
      if (mutedRef.current) return;
      const call = STREET_CALLS[sceneId];
      if (!call) return;

      stop();
      setBlockedScene(null);

      let url = cacheRef.current.get(sceneId);
      if (!url) {
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: call.marathi, speaker: call.speaker }),
            signal: controller.signal,
          });
          if (!res.ok) return;
          const blob = await res.blob();
          if (!blob.size || controller.signal.aborted) return;
          url = URL.createObjectURL(blob);
          cacheRef.current.set(sceneId, url);
        } catch {
          return;
        } finally {
          if (abortRef.current === controller) abortRef.current = null;
        }
      }

      if (mutedRef.current || !url) return;

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;
      audio.src = url;
      audio.volume = 0.85;

      audio.onended = () => {
        setPlaying(false);
        fadeTimerRef.current = window.setTimeout(() => setCaption(null), 1600);
      };
      audio.onerror = () => {
        setPlaying(false);
        setCaption(null);
      };

      setCaption({ sceneId, marathi: call.marathi, english: call.english });
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        // Browser blocked autoplay before user gesture — expose quiet tappable chip.
        setPlaying(false);
        setBlockedScene(sceneId);
      }
    },
    [stop],
  );

  // Clean up blob URLs only on final unmount.
  useEffect(
    () => () => {
      stop();
      for (const u of cacheRef.current.values()) {
        URL.revokeObjectURL(u);
      }
      cacheRef.current.clear();
    },
    [stop],
  );

  return { caption, playing, blockedScene, playCall, stop };
}
