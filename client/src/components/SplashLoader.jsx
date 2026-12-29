import { useEffect, useRef } from "react";
import gsap from "gsap";

const ORBIT_DOTS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = 128 + (i % 3) * 26;
  return {
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist,
    size: i % 3 === 0 ? 5 : 3.5,
    color: ["#8FB8A8", "#D69F4E", "#C46B55", "#CFC3B4"][i % 4],
  };
});

const RINGS = [
  { color: "rgba(126, 178, 162, 0.55)", size: 220, delay: 0.2 },
  { color: "rgba(214, 159, 78, 0.58)", size: 290, delay: 0.3 },
  { color: "rgba(196, 107, 85, 0.45)", size: 360, delay: 0.4 },
  { color: "rgba(218, 206, 224, 0.36)", size: 430, delay: 0.5 },
];

/**
 * Fluted-glass Round Logo Ripple intro animation (~2.25 s total).
 * - GPU-composited transform/opacity only, instant first paint.
 * - Instant bypass via `Skip →` pill or `prefers-reduced-motion: reduce`.
 */
export default function SplashLoader({ onComplete }) {
  const rootRef = useRef(null);
  const seedRef = useRef(null);
  const ringRefs = useRef([]);
  const outerHaloRef = useRef(null);
  const dotRefs = useRef([]);
  const lockupRef = useRef(null);
  const markWrapRef = useRef(null);
  const auraRef = useRef(null);
  const wordmarkRef = useRef(null);
  const sheenRef = useRef(null);
  const pillRef = useRef(null);
  const doneRef = useRef(false);
  const tlRef = useRef(null);

  const finish = (instant = false) => {
    if (doneRef.current) return;
    doneRef.current = true;
    tlRef.current?.kill();

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (instant || reduced || !rootRef.current) {
      onComplete?.();
      return;
    }

    gsap.to(rootRef.current, {
      opacity: 0,
      scale: 1.03,
      duration: 0.42,
      ease: "power2.inOut",
      onComplete: () => onComplete?.(),
    });
  };

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      finish(true);
      return undefined;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => finish(false),
      });
      tlRef.current = tl;

      // 0.00–0.25 s: Pulsing warm-amber seed dot at center
      tl.fromTo(
        seedRef.current,
        { scale: 0, opacity: 0 },
        { scale: 1.25, opacity: 1, duration: 0.22, ease: "power2.out" },
        0,
      ).to(
        seedRef.current,
        { scale: 0.15, opacity: 0, duration: 0.24, ease: "power2.in" },
        0.78,
      );

      // 0.20–0.90 s: Round Logo Ripple (4 ultra-thin concentric rings)
      RINGS.forEach((r, idx) => {
        const el = ringRefs.current[idx];
        if (!el) return;
        tl.fromTo(
          el,
          { scale: 0.12, opacity: 0.9 },
          { scale: 1.25, opacity: 0, duration: 0.72, ease: "power2.out" },
          r.delay,
        );
      });

      // Lingering soft outer amber halo
      tl.fromTo(
        outerHaloRef.current,
        { scale: 0.55, opacity: 0 },
        { scale: 1, opacity: 0.52, duration: 0.75, ease: "power3.out" },
        0.35,
      ).to(
        outerHaloRef.current,
        { opacity: 0.22, duration: 0.7, ease: "power1.out" },
        1.15,
      );

      // 0.65–1.05 s: Morph: Dots To Mark (12 luminous dots spiral inward)
      ORBIT_DOTS.forEach((d, idx) => {
        const el = dotRefs.current[idx];
        if (!el) return;
        tl.fromTo(
          el,
          { x: d.x, y: d.y, scale: 1, opacity: 0 },
          {
            x: d.x * 0.2,
            y: d.y * 0.2,
            scale: 1.15,
            opacity: 0.95,
            duration: 0.22,
            ease: "power2.out",
          },
          0.62 + idx * 0.012,
        ).to(
          el,
          { x: 0, y: 0, scale: 0, opacity: 0, duration: 0.22, ease: "power3.in" },
          0.84 + idx * 0.01,
        );
      });

      // 0.95–1.30 s: Elastic bounce of MOL-BHAV mark + soft rotating halo
      tl.fromTo(
        markWrapRef.current,
        { scale: 0, opacity: 0, rotation: -8 },
        { scale: 1, opacity: 1, rotation: 0, duration: 0.42, ease: "back.out(1.7)" },
        0.95,
      );
      tl.fromTo(
        auraRef.current,
        { opacity: 0, scale: 0.7, rotation: 0 },
        { opacity: 0.75, scale: 1.12, rotation: 160, duration: 1.05, ease: "power2.out" },
        0.98,
      );

      // 1.25–1.95 s: Logo: Sliding Name + holographic light sweep + compact capsule pill
      tl.to(
        lockupRef.current,
        { x: 0, duration: 0.45, ease: "power3.out" },
        1.25,
      );
      tl.fromTo(
        wordmarkRef.current,
        { x: -18, opacity: 0, clipPath: "inset(0 100% 0 0)" },
        {
          x: 0,
          opacity: 1,
          clipPath: "inset(0 0% 0 0)",
          duration: 0.52,
          ease: "power3.out",
        },
        1.28,
      );
      tl.fromTo(
        sheenRef.current,
        { xPercent: -130, opacity: 0.85 },
        { xPercent: 220, opacity: 0, duration: 0.62, ease: "power2.inOut" },
        1.38,
      );
      tl.fromTo(
        pillRef.current,
        { y: 10, opacity: 0, scale: 0.95 },
        { y: 0, opacity: 1, scale: 1, duration: 0.36, ease: "power2.out" },
        1.5,
      );

      // Hold cleanly until ~2.05 s before soft exit dissolve
      tl.to({}, { duration: 0.28 }, 1.82);
    }, rootRef);

    return () => {
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Mol-Bhav loading animation"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#0A0908] select-none will-change-transform"
    >
      {/* Vertical fluted-glass ribbed curtain backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "repeating-linear-gradient(90deg, rgba(255,244,224,0.032) 0px, rgba(255,244,224,0.032) 1px, rgba(16,14,12,0.55) 2px, rgba(10,9,8,0.88) 12px, rgba(255,244,224,0.022) 15px, rgba(12,10,9,0.72) 18px)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(40rem 30rem at 50% 48%, rgba(214,159,78,0.12), transparent 65%), radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.74) 100%)",
        }}
      />

      {/* Corner Skip → pill */}
      <button
        type="button"
        onClick={() => finish(true)}
        className="absolute right-5 top-5 z-20 rounded-full border border-[#D6B480]/28 bg-[#15110E]/90 px-3.5 py-1.5 text-[11px] font-semibold tracking-wide text-[#F4ECE2] transition hover:border-[#D69F4E] sm:right-7 sm:top-6"
      >
        Skip →
      </button>

      {/* Center animated stage */}
      <div className="relative flex flex-col items-center justify-center">
        {/* Lingering outer amber halo */}
        <div
          ref={outerHaloRef}
          aria-hidden="true"
          className="pointer-events-none absolute h-[340px] w-[340px] rounded-full border border-[#D69F4E]/28 opacity-0 sm:h-[440px] sm:w-[440px]"
        />

        {/* 4 ultra-thin concentric ripple rings */}
        {RINGS.map((r, idx) => (
          <span
            key={idx}
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full opacity-0 will-change-transform"
            style={{
              width: r.size,
              height: r.size,
              border: `1.25px solid ${r.color}`,
            }}
          />
        ))}

        {/* Warm-amber seed dot */}
        <span
          ref={seedRef}
          aria-hidden="true"
          className="pointer-events-none absolute h-3.5 w-3.5 rounded-full bg-[#E3B266] opacity-0 shadow-[0_0_24px_rgba(214,159,78,0.9)] will-change-transform"
        />

        {/* 12 inward-spiraling orbital dots */}
        {ORBIT_DOTS.map((d, idx) => (
          <span
            key={idx}
            ref={(el) => {
              dotRefs.current[idx] = el;
            }}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full opacity-0 will-change-transform"
            style={{
              width: d.size,
              height: d.size,
              backgroundColor: d.color,
              boxShadow: `0 0 12px ${d.color}`,
            }}
          />
        ))}

        {/* Logo mark + sliding wordmark lockup */}
        <div
          ref={lockupRef}
          className="relative flex items-center gap-3.5 sm:gap-4"
        >
          <div ref={markWrapRef} className="relative flex shrink-0 items-center justify-center opacity-0 will-change-transform">
            {/* Soft rotating ambient halo behind the mark */}
            <span
              ref={auraRef}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-3 rounded-[26px] opacity-0 blur-xl"
              style={{
                background:
                  "conic-gradient(from 0deg, rgba(214,159,78,0.5), rgba(196,107,85,0.42), rgba(126,178,162,0.34), rgba(214,159,78,0.5))",
              }}
            />
            <div
              className="relative flex h-16 w-16 items-center justify-center rounded-[20px] border border-[#D69F4E]/55 p-2 shadow-[0_16px_38px_-10px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,244,224,0.24)] sm:h-[72px] sm:w-[72px]"
              style={{ background: "linear-gradient(155deg, #211914 0%, #100D0B 100%)" }}
            >
              <svg viewBox="0 0 64 64" fill="none" className="h-full w-full" aria-hidden="true">
                <defs>
                  <linearGradient id="splash-mb-stroke" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#E3B266" />
                    <stop offset="55%" stopColor="#D69F4E" />
                    <stop offset="100%" stopColor="#C46B55" />
                  </linearGradient>
                </defs>
                <path
                  d="M19 15h26c4.6 0 8.2 3.6 8.2 8.2v12.2c0 4.6-3.6 8.2-8.2 8.2H30.5l-9.2 7.4c-.8.65-2.1.08-2.1-.96V43.6C14.6 43.6 11 40 11 35.4V23.2C11 18.6 14.6 15 19 15Z"
                  fill="rgba(214,159,78,0.14)"
                  stroke="url(#splash-mb-stroke)"
                  strokeWidth="2.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M24.5 22.8h14M24.5 28h14M28.2 22.8c3.6 0 5.8 1.9 5.8 5.2 0 3.4-2.3 5.4-6 5.4h-2.3l7.3 7.1"
                  stroke="#F4ECE2"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="47.5" cy="14.5" r="2.8" fill="#C46B55" />
              </svg>
            </div>
          </div>

          <div
            ref={wordmarkRef}
            className="relative overflow-hidden opacity-0 will-change-transform"
          >
            <p className="font-serif text-[32px] font-semibold italic leading-none tracking-[-0.025em] text-[#F4ECE2] sm:text-[42px]">
              MOL-BHAV
            </p>
            <p lang="hi" className="mt-1 text-[12px] font-semibold tracking-[0.14em] text-[#D69F4E] sm:text-[13px]">
              मोल-भाव · <span className="text-[#B8ABA0]">हिंदी → मराठी</span>
            </p>
            {/* Diagonal holographic light sweep */}
            <span
              ref={sheenRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-[#F4ECE2]/40 to-transparent opacity-0"
            />
          </div>
        </div>

        {/* Compact frosted capsule pill underneath */}
        <div
          ref={pillRef}
          className="mt-5 flex items-center gap-2 rounded-full border border-[#D6B480]/22 bg-[#161210]/85 px-4 py-1.5 text-[11px] font-semibold tracking-wide text-[#B8ABA0] opacity-0 will-change-transform"
        >
          <span className="h-2 w-2 rounded-full bg-[#C44D3A]" aria-hidden="true" />
          <span className="text-[#F4ECE2]">₹40 → ₹120</span>
          <span className="opacity-45">·</span>
          <span>हिंदी → मराठी</span>
        </div>
      </div>
    </div>
  );
}
