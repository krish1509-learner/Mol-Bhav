import { useEffect, useState } from "react";

const TOUR_STORAGE_KEY = "molbhav_tour_done";

const STEPS = [
  {
    selector: '[aria-label="Choose a scene"]',
    title: "Switch between two scenes",
    body: "Pick Ramu Kaka’s tomato stall (₹40/kg) or Santosh Bhau’s Pune auto ride (₹120).",
  },
  {
    selector: 'a[href="#bargain-theatre"]',
    title: "Start bargaining",
    body: "Click here to scroll right into the live market stage. You get 8 turns to lower the price.",
  },
  {
    selector: '[data-tour="price-meter"]',
    title: "Real code-enforced price",
    body: "Every rupee drop follows fixed code rules — polite Marathi and fair reasons unlock bigger discounts.",
  },
  {
    selector: '[data-tour="mic-button"]',
    title: "Hold to speak Marathi",
    body: "Speak Marathi or Hindi-mix. Always review your words and ₹ amount before pressing Send.",
  },
  {
    selector: '[data-tour="hint-button"]',
    title: "Need a line? Tap Hint",
    body: "Get a ready Marathi sentence with its Hindi meaning anytime — say it aloud for top Marathi points.",
  },
];

/**
 * 5-step interactive Spotlight Guided Tour with smoked SVG cutout mask,
 * pulsing scene-colored rim, and dynamic curved SVG arrow.
 */
export default function GuidedTour({ open, onClose }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);

  const closeTour = () => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "1");
    } catch {
      // ignore
    }
    setStepIndex(0);
    onClose?.();
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") closeTour();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const step = STEPS[stepIndex];
    const el = document.querySelector(step.selector);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });

    const update = () => {
      const target = document.querySelector(step.selector);
      if (!target) {
        setRect(null);
        return;
      }
      const r = target.getBoundingClientRect();
      setRect({
        top: Math.max(8, r.top - 7),
        left: Math.max(8, r.left - 7),
        width: r.width + 14,
        height: r.height + 14,
      });
    };

    const t1 = window.setTimeout(update, 280);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.clearTimeout(t1);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update);
    };
  }, [open, stepIndex]);

  if (!open) return null;

  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;

  const cardWidth = Math.min(312, vw - 28);
  let cardLeft = rect ? rect.left + rect.width / 2 - cardWidth / 2 : (vw - cardWidth) / 2;
  cardLeft = Math.max(14, Math.min(cardLeft, vw - cardWidth - 14));
  const placeAbove = rect ? rect.top + rect.height + 210 > vh : false;
  const cardTop = rect
    ? placeAbove
      ? Math.max(16, rect.top - 188)
      : Math.min(vh - 186, rect.top + rect.height + 28)
    : vh / 2 - 80;

  // Dynamic curved SVG arrow connecting card edge -> spotlight target edge
  let arrowPath = null;
  if (rect) {
    const startX = cardLeft + cardWidth * 0.5;
    const startY = placeAbove ? cardTop + 158 : cardTop;
    const endX = Math.max(rect.left + 12, Math.min(rect.left + rect.width * 0.5, rect.left + rect.width - 12));
    const endY = placeAbove ? rect.top - 2 : rect.top + rect.height + 2;
    const ctrlX = (startX + endX) / 2 + (startX < endX ? -18 : 18);
    const ctrlY = (startY + endY) / 2;
    arrowPath = `M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`;
  }

  return (
    <div role="dialog" aria-label="Guided tour" data-lenis-prevent className="fixed inset-0 z-[90]">
      <svg className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <mask id="tour-spot-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {rect && <rect x={rect.left} y={rect.top} width={rect.width} height={rect.height} rx="16" fill="black" />}
          </mask>
          <marker id="tour-arrow-head" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="var(--accent-highlight)" />
          </marker>
        </defs>
        <rect x="0" y="0" width="100%" height="100%" fill="rgba(8, 4, 4, 0.76)" mask="url(#tour-spot-mask)" />
        {rect && (
          <>
            <rect
              x={rect.left}
              y={rect.top}
              width={rect.width}
              height={rect.height}
              rx="16"
              fill="none"
              stroke="var(--accent-highlight)"
              strokeWidth="1.8"
              strokeDasharray="6 4"
            />
            {/* Director's-Cut corner viewfinder L-brackets */}
            <path
              d={`M ${rect.left - 3} ${rect.top + 14} V ${rect.top - 3} H ${rect.left + 14}
                  M ${rect.left + rect.width - 14} ${rect.top - 3} H ${rect.left + rect.width + 3} V ${rect.top + 14}
                  M ${rect.left - 3} ${rect.top + rect.height - 14} V ${rect.top + rect.height + 3} H ${rect.left + 14}
                  M ${rect.left + rect.width - 14} ${rect.top + rect.height + 3} H ${rect.left + rect.width + 3} V ${rect.top + rect.height - 14}`}
              fill="none"
              stroke="var(--accent-highlight)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </>
        )}
        {arrowPath && (
          <path
            d={arrowPath}
            fill="none"
            stroke="var(--accent-highlight)"
            strokeWidth="2"
            strokeDasharray="4 4"
            markerEnd="url(#tour-arrow-head)"
          />
        )}
      </svg>

      <div className="fixed inset-0" onClick={closeTour} aria-hidden="true" />

      <div
        className="dusk-glass fixed z-10 rounded-2xl p-4"
        style={{ left: cardLeft, top: cardTop, width: cardWidth }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--accent-highlight)]">
            CUE 0{stepIndex + 1} / 0{STEPS.length}
          </span>
          <button
            type="button"
            onClick={closeTour}
            className="text-[11px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            Skip tour
          </button>
        </div>
        <h3 className="mt-1.5 font-serif text-[19px] font-semibold italic text-[var(--ink-primary)]">{step.title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">{step.body}</p>
        <div className="mt-3.5 flex items-center justify-between">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="text-[11px] font-semibold text-[var(--ink-muted)] disabled:opacity-30 hover:text-[var(--ink-primary)]"
          >
            ← Back
          </button>
          <button
            type="button"
            onClick={() => (isLast ? closeTour() : setStepIndex((i) => i + 1))}
            className="rounded-full px-4 py-1.5 text-[11px] font-bold text-[var(--accent-ink-on)]"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            {isLast ? "Start playing!" : "Next →"}
          </button>
        </div>
      </div>
    </div>
  );
}
