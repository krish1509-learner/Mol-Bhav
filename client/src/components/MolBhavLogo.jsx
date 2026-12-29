import { useEffect, useRef } from "react";
import gsap from "gsap";

/**
 * Mol-Bhav Brand Mark (speech-bubble ₹ emblem).
 * Styled in refined obsidian-espresso and muted antique brass with subtle scene-morph micro-accents.
 */
export default function MolBhavLogo({ sceneId = "vegetable-stall", compact = false, className = "" }) {
  const isAuto = sceneId === "auto-driver";
  const accentLayerRef = useRef(null);
  const prevSceneRef = useRef(sceneId);
  const gradId = compact ? "mb-emblem-c" : "mb-emblem-f";

  useEffect(() => {
    if (prevSceneRef.current === sceneId) return;
    prevSceneRef.current = sceneId;
    const node = accentLayerRef.current;
    if (!node) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    gsap.fromTo(
      node,
      { scale: 0.78, opacity: 0.2 },
      { scale: 1, opacity: 1, duration: 0.36, ease: "back.out(1.6)" },
    );
  }, [sceneId]);

  const mark = (
    <div className="relative flex shrink-0 items-center justify-center">
      <div
        className={`enamel-sheen relative flex items-center justify-center rounded-[13px] border border-[#D6B480]/38 transition-colors duration-300 ${
          compact ? "h-9 w-9" : "h-9 w-9 sm:h-10 sm:w-10"
        }`}
        style={{
          background: "linear-gradient(155deg, #211914, #110E0C)",
          boxShadow: "0 8px 20px -10px rgba(0,0,0,0.9), inset 0 1px 0 rgba(255,246,228,0.18)",
        }}
      >
        <svg viewBox="0 0 64 64" fill="none" className="h-[88%] w-[88%]" aria-hidden="true">
          <defs>
            <linearGradient id={`${gradId}-stroke`} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E3B266" />
              <stop offset="55%" stopColor="#D69F4E" />
              <stop offset="100%" stopColor="#C46B55" />
            </linearGradient>
            <linearGradient id={`${gradId}-fill`} x1="12" y1="12" x2="52" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#D69F4E" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#1A1512" stopOpacity="0.08" />
            </linearGradient>
          </defs>

          <path
            d="M19 15h26c4.6 0 8.2 3.6 8.2 8.2v12.2c0 4.6-3.6 8.2-8.2 8.2H30.5l-9.2 7.4c-.8.65-2.1.08-2.1-.96V43.6C14.6 43.6 11 40 11 35.4V23.2C11 18.6 14.6 15 19 15Z"
            fill={`url(#${gradId}-fill)`}
            stroke={`url(#${gradId}-stroke)`}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          <path
            d="M24.5 22.8h14M24.5 28h14M28.2 22.8c3.6 0 5.8 1.9 5.8 5.2 0 3.4-2.3 5.4-6 5.4h-2.3l7.3 7.1"
            stroke="#F4ECE2"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <g ref={accentLayerRef}>
            {isAuto ? (
              <>
                <path
                  d="M41.5 34.5c3.2-1.1 5.4-3.7 5.8-7.2"
                  stroke="#E3B266"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeDasharray="2 3"
                />
                <circle cx="47.2" cy="24.2" r="2.5" fill="#C44D3A" />
              </>
            ) : (
              <>
                <path
                  d="M41.2 34.2c1.4-4 4.2-6.2 7.4-6.4-.8 3.6-3.2 6.2-7.4 6.4Z"
                  fill="#5E8F64"
                />
                <circle cx="47.5" cy="14.5" r="2.8" fill="#C44D3A" />
              </>
            )}
          </g>
        </svg>
      </div>
    </div>
  );

  if (compact) return <span className={`inline-flex items-center ${className}`}>{mark}</span>;

  return (
    <div className={`inline-flex min-w-0 items-center gap-2 sm:gap-2.5 ${className}`}>
      {mark}
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5">
          <p className="whitespace-nowrap font-serif text-[18px] font-semibold italic leading-none tracking-[-0.02em] text-[var(--ink-primary)] sm:text-[20px]">
            Mol-Bhav
          </p>
          <span
            lang="hi"
            className="hidden whitespace-nowrap text-[11px] font-semibold text-[var(--ink-muted)] min-[380px]:inline sm:text-[12px]"
          >
            मोल-भाव
          </span>
        </div>
        <p className="mt-0.5 hidden whitespace-nowrap text-[8px] font-bold uppercase tracking-[0.2em] text-[var(--accent-highlight)] sm:block">
          {isAuto ? "Auto Stand · Marathi" : "Bhaji Mandi · Marathi"}
        </p>
      </div>
    </div>
  );
}
