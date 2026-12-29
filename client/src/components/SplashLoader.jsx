import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { playShutterFoley } from "../lib/foley.js";

const SLAT_COUNT = 20;
const DUST_MOTES = [
  { left: "14%", delay: "0s", size: 3 },
  { left: "26%", delay: "0.9s", size: 2 },
  { left: "38%", delay: "1.6s", size: 3 },
  { left: "51%", delay: "0.4s", size: 2 },
  { left: "63%", delay: "1.9s", size: 3 },
  { left: "74%", delay: "1.1s", size: 2 },
  { left: "86%", delay: "0.2s", size: 3 },
];

/**
 * Heavy, photorealistic Pune Market Corrugated Rolling Shutter (दुकानाचं शटर).
 *
 * - Plays on EVERY page load/reload (no sessionStorage auto-skip gate!).
 * - Keeps `Skip intro` pill + `prefers-reduced-motion` instant accessibility bypass.
 * - GPU-composited transform roll-up with subtle hood bounce settle.
 * - Interactive pull handle supports both click/tap AND vertical drag/swipe upward.
 */
export default function SplashLoader({ onComplete, muted = false }) {
  const shutterRef = useRef(null);
  const openingRef = useRef(false);
  const dragStartYRef = useRef(null);
  const [dragOffset, setDragOffset] = useState(0);

  const openShutter = (instant = false) => {
    if (openingRef.current) return;
    openingRef.current = true;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (instant || reduced || !shutterRef.current) {
      onComplete?.();
      return;
    }

    playShutterFoley(muted);

    gsap
      .timeline({ onComplete: () => onComplete?.() })
      .to(shutterRef.current, {
        yPercent: -96,
        duration: 0.78,
        ease: "power3.inOut",
      })
      .to(shutterRef.current, {
        yPercent: -101.5,
        duration: 0.16,
        ease: "back.out(2.2)",
      });
  };

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      onComplete?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePointerDown = (e) => {
    if (openingRef.current) return;
    dragStartYRef.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // best-effort
    }
  };

  const handlePointerMove = (e) => {
    if (dragStartYRef.current === null || openingRef.current) return;
    const dy = e.clientY - dragStartYRef.current;
    if (dy < 0) {
      setDragOffset(Math.max(dy, -220));
      if (dy < -80) {
        dragStartYRef.current = null;
        setDragOffset(0);
        openShutter(false);
      }
    }
  };

  const handlePointerUp = () => {
    if (dragStartYRef.current === null) return;
    const pulled = Math.abs(dragOffset);
    dragStartYRef.current = null;
    setDragOffset(0);
    if (pulled > 32 || pulled < 8) openShutter(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Mol-Bhav market shutter entrance"
      className="fixed inset-0 z-[100] select-none overflow-hidden"
    >
      {/* Overhead corrugated steel roller-drum casing hood with bolted end caps */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-8 items-center justify-between border-b border-[#F2B866]/30 px-4 shadow-[0_14px_30px_rgba(0,0,0,0.9)] sm:h-10 sm:px-6"
        style={{
          background:
            "linear-gradient(180deg, #161110 0%, #2C2320 42%, #1C1513 78%, #0E0908 100%)",
        }}
      >
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-black/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]" />
          <span className="h-2 w-2 rounded-full bg-black/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]" />
        </div>
        <span className="hidden text-[9px] font-bold uppercase tracking-[0.34em] text-[#D3BBB2]/55 sm:inline">
          श्रीमंत पुणे भाजी मंडई · EST. 1996
        </span>
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-black/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]" />
          <span className="h-2 w-2 rounded-full bg-black/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]" />
        </div>
      </div>

      {/* Heavy vertical steel side U-track guide channels with bolts */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-20 flex w-3.5 flex-col justify-around border-r border-black/80 py-14 shadow-[inset_-4px_0_10px_rgba(0,0,0,0.75)] sm:w-5"
        style={{ background: "linear-gradient(90deg, #0E0A09 0%, #2A2320 55%, #171210 100%)" }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="mx-auto h-1.5 w-1.5 rounded-full bg-[#090706] shadow-[0_1px_0_rgba(255,255,255,0.16)]" />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-20 flex w-3.5 flex-col justify-around border-l border-black/80 py-14 shadow-[inset_4px_0_10px_rgba(0,0,0,0.75)] sm:w-5"
        style={{ background: "linear-gradient(270deg, #0E0A09 0%, #2A2320 55%, #171210 100%)" }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="mx-auto h-1.5 w-1.5 rounded-full bg-[#090706] shadow-[0_1px_0_rgba(255,255,255,0.16)]" />
        ))}
      </div>

      {/* Skip intro pill */}
      <button
        type="button"
        onClick={() => openShutter(true)}
        className="absolute right-6 top-11 z-40 rounded-full border border-[#F2B866]/35 bg-[#1B0C0B]/92 px-3.5 py-1.5 text-[11px] font-semibold tracking-wide text-[#FAF2EC] transition hover:border-[#F2B866] sm:right-8 sm:top-13"
      >
        Skip intro
      </button>

      {/* Rolling opaque corrugated galvanized steel door */}
      <div
        ref={shutterRef}
        className="relative z-10 flex h-full w-full flex-col justify-between bg-[#1B1412] will-change-transform"
        style={{
          transform: dragOffset ? `translate3d(0, ${dragOffset}px, 0)` : "translate3d(0, 0, 0)",
          transition: dragOffset ? "none" : "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* 20 sharply defined curved steel slats + painted accent stripe + bottom dust weathering */}
        <div className="pointer-events-none absolute inset-0 flex flex-col pt-8 sm:pt-10" aria-hidden="true">
          {Array.from({ length: SLAT_COUNT }, (_, i) => {
            const isStripe = i === 12;
            const isDusty = i >= SLAT_COUNT - 4;
            const bg = isStripe
              ? "linear-gradient(180deg, #5C1A16 0%, #8C231D 32%, #6E1813 68%, #2E0A08 100%)"
              : isDusty
                ? "linear-gradient(180deg, #241C18 0%, #382E28 24%, #2C231E 54%, #1A1310 86%, #0D0908 100%)"
                : "linear-gradient(180deg, #1E1816 0%, #38302C 22%, #2B2421 56%, #191412 88%, #0B0807 100%)";
            return (
              <div
                key={i}
                className="relative flex-1 border-b border-black/80"
                style={{
                  background: bg,
                  boxShadow: "inset 0 1px 0 rgba(255, 240, 214, 0.14), inset 0 -1px 2px rgba(0, 0, 0, 0.5)",
                }}
              >
                {/* Brushed steel horizontal sheen line */}
                <span
                  className="pointer-events-none absolute inset-x-4 top-[22%] h-px opacity-25 sm:inset-x-6"
                  style={{
                    background: isStripe
                      ? "linear-gradient(90deg, transparent, #F2B866, transparent)"
                      : "linear-gradient(90deg, transparent, #FAF2EC, transparent)",
                  }}
                />
                {/* Rivets near left/right tracks */}
                <span className="absolute left-6 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#0C0908] shadow-[0_1px_0_rgba(255,255,255,0.2)] sm:left-8" />
                <span className="absolute right-6 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#0C0908] shadow-[0_1px_0_rgba(255,255,255,0.2)] sm:right-8" />
              </div>
            );
          })}
        </div>

        {/* Spacer under hood */}
        <div className="h-14 sm:h-16" />

        {/* Hand-stenciled MOL-BHAV storefront lockup across the slats */}
        <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center px-6 text-center sm:px-10">
          <div className="mb-4 flex h-[74px] w-[74px] items-center justify-center rounded-[22px] border border-[#F2B866]/55 bg-[#1B0A09] p-2 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,244,214,0.26)]">
            <svg viewBox="0 0 64 64" fill="none" className="h-full w-full" aria-hidden="true">
              <defs>
                <linearGradient id="sh-grad" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#F2B866" />
                  <stop offset="52%" stopColor="#E03126" />
                  <stop offset="100%" stopColor="#B81D18" />
                </linearGradient>
              </defs>
              <path
                d="M19 15h26c4.6 0 8.2 3.6 8.2 8.2v12.2c0 4.6-3.6 8.2-8.2 8.2H30.5l-9.2 7.4c-.8.65-2.1.08-2.1-.96V43.6C14.6 43.6 11 40 11 35.4V23.2C11 18.6 14.6 15 19 15Z"
                fill="url(#sh-grad)"
                fillOpacity="0.22"
                stroke="url(#sh-grad)"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path
                d="M24.5 22.8h14M24.5 28h14M28.2 22.8c3.6 0 5.8 1.9 5.8 5.2 0 3.4-2.3 5.4-6 5.4h-2.3l7.3 7.1"
                stroke="#FAF2EC"
                strokeWidth="2.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="47.5" cy="14.5" r="3" fill="#4C9A52" />
            </svg>
          </div>

          <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#F2B866] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
            Mol-Bhav · <span lang="hi">मोल-भाव</span>
          </p>

          <h1 className="mt-3 font-serif text-[32px] font-semibold italic leading-[1.06] text-[#FAF2EC] drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] sm:text-[50px]">
            Speak Marathi like a local. Haggle for real.
          </h1>

          <p className="mt-3.5 max-w-[50ch] rounded-xl bg-black/35 px-4 py-2 text-xs leading-relaxed text-[#E6D6CE] sm:text-sm">
            A voice bargaining game for Hindi speakers — practise at Ramu Kaka’s tomato stall (₹40/kg) and Santosh
            Bhau’s Pune auto stand (₹120).
          </p>
        </div>

        {/* Heavy bottom bar: twin lifting handles, central padlock hasp, glowing dusk leak + dust motes */}
        <div className="relative z-10 flex flex-col items-center pb-3 pt-4">
          {/* Dramatic crimson-amber market light spill under the shutter */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
            style={{
              background:
                "linear-gradient(0deg, rgba(224,49,38,0.52) 0%, rgba(242,184,102,0.22) 38%, transparent 100%)",
            }}
          />

          {/* Rising dust motes in the light spill */}
          <div className="pointer-events-none absolute inset-x-0 bottom-2 h-14 overflow-hidden" aria-hidden="true">
            {DUST_MOTES.map((m, i) => (
              <span
                key={i}
                className="shutter-mote absolute bottom-0 rounded-full bg-[#F7C982]"
                style={{
                  left: m.left,
                  width: m.size,
                  height: m.size,
                  animationDelay: m.delay,
                }}
              />
            ))}
          </div>

          <button
            type="button"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="group relative flex touch-none flex-col items-center gap-2 rounded-2xl px-6 py-2 transition-transform hover:-translate-y-0.5 active:translate-y-0"
          >
            <span className="rounded-full border border-[#F2B866]/35 bg-black/55 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-[#FAF2EC]">
              ↑ Pull shutter up · Enter market
            </span>

            {/* Physical twin forged brass handles + central padlock hasp plate */}
            <div className="mt-1 flex items-center gap-6 sm:gap-10">
              <span className="h-3 w-16 rounded-full border border-[#F2B866]/65 bg-gradient-to-b from-[#F2C97D] to-[#9E6B20] shadow-[0_6px_14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,250,235,0.7)] transition-transform group-hover:scale-105 sm:w-24" />
              <span
                aria-hidden="true"
                className="flex h-6 w-8 items-center justify-center rounded border border-[#D3BBB2]/35 bg-gradient-to-b from-[#3A302B] to-[#1A1412] shadow-[0_4px_10px_rgba(0,0,0,0.85)]"
              >
                <span className="h-2.5 w-2.5 rounded-full border-2 border-[#F2B866]/75 bg-black" />
              </span>
              <span className="h-3 w-16 rounded-full border border-[#F2B866]/65 bg-gradient-to-b from-[#F2C97D] to-[#9E6B20] shadow-[0_6px_14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,250,235,0.7)] transition-transform group-hover:scale-105 sm:w-24" />
            </div>
          </button>

          {/* Heavy black rubber bottom weather-seal lip */}
          <div
            aria-hidden="true"
            className="mt-2 h-3 w-full border-t border-[#F2B866]/20 bg-[#070404] shadow-[0_6px_20px_rgba(224,49,38,0.55)]"
          />
        </div>
      </div>
    </div>
  );
}
