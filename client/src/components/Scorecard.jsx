import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { RetryIcon } from "./Icons.jsx";
import { playStampThud } from "../lib/foley.js";
import { copyForScene, normalizeScene } from "../lib/scenes.js";

function percentOf(score, max) {
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((score / max) * 100)));
}

function RadialDial({ label, value, max, weight, detail, color, size = 78, strokeWidth = 5.5, hero = false }) {
  const ringRef = useRef(null);
  const percent = percentOf(value, max);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (percent / 100) * circumference;

  useEffect(() => {
    const circle = ringRef.current;
    if (!circle) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      circle.style.strokeDashoffset = String(targetOffset);
      return undefined;
    }
    gsap.fromTo(
      circle,
      { strokeDashoffset: circumference },
      { strokeDashoffset: targetOffset, duration: 0.95, delay: hero ? 0.08 : 0.18, ease: "power3.out" },
    );
    return undefined;
  }, [circumference, hero, targetOffset]);

  return (
    <div className="flex min-w-0 flex-col items-center py-2 text-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,248,236,0.11)" strokeWidth={strokeWidth} />
          <circle
            ref={ringRef}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference}
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className={`font-serif font-semibold leading-none tabular-nums text-[var(--ink-primary)] ${hero ? "text-[26px]" : "text-[19px]"}`}>
            {value}
          </span>
          <span className="mt-0.5 text-[9.5px] font-medium text-[var(--ink-muted)]">/ {max}</span>
        </div>
      </div>
      <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-primary)]">
        {label} {weight != null && <span className="opacity-60">· {weight}%</span>}
      </p>
      {detail && <p className="mt-0.5 text-[10.5px] text-[var(--ink-muted)]">{detail}</p>}
    </div>
  );
}

/** Pure Canvas 2D Share Result Card matching the Tomato RED / Auto YELLOW cinema worlds. */
function downloadResultCard({ scene, total, maxTotal, hasDeal, dealPrice, startAsk, saved, unit }) {
  const width = 960;
  const height = 540;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const isAuto = scene.id === "auto-driver";
  const bg = ctx.createLinearGradient(0, 0, width, height);
  if (isAuto) {
    bg.addColorStop(0, "#141106");
    bg.addColorStop(0.55, "#241D08");
    bg.addColorStop(1, "#0D0B05");
  } else {
    bg.addColorStop(0, "#180707");
    bg.addColorStop(0.55, "#2D0C0A");
    bg.addColorStop(1, "#120606");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const accent = isAuto ? "#F5C518" : "#E03126";
  const highlight = isAuto ? "#FFE169" : "#F2B866";
  const ink = isAuto ? "#FAF6E8" : "#FAF2EC";

  const glow = ctx.createRadialGradient(220, 140, 20, 220, 140, 360);
  glow.addColorStop(0, `${accent}44`);
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = `${highlight}55`;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(32, 32, width - 64, height - 64);

  ctx.fillStyle = highlight;
  ctx.font = "italic 600 34px Georgia, serif";
  ctx.fillText("Mol-Bhav", 72, 96);

  ctx.fillStyle = "#D3BBB2";
  ctx.font = "700 14px system-ui, sans-serif";
  ctx.fillText(isAuto ? "PUNE AUTO STAND  ·  HINDI → MARATHI" : "BHAJI MANDI  ·  HINDI → MARATHI", 72, 126);

  ctx.fillStyle = ink;
  ctx.font = "italic 600 74px Georgia, serif";
  ctx.fillText(hasDeal ? `₹${dealPrice} / ${unit}` : "No deal", 72, 274);

  ctx.fillStyle = highlight;
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillText(
    hasDeal
      ? saved > 0
        ? `Saved ₹${saved} off the ₹${startAsk} opening price`
        : `Agreed at the ₹${startAsk} opening price`
      : `Opening price was ₹${startAsk}/${unit}`,
    72,
    318,
  );

  const cx = 748;
  const cy = 268;
  const r = 102;
  ctx.strokeStyle = "rgba(255,248,236,0.12)";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  const frac = Math.max(0, Math.min(1, total / (maxTotal || 100)));
  ctx.strokeStyle = accent;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = ink;
  ctx.font = "600 66px Georgia, serif";
  ctx.fillText(String(total), cx, cy + 16);
  ctx.fillStyle = highlight;
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.fillText(`/ ${maxTotal}`, cx, cy + 50);

  ctx.textAlign = "left";
  ctx.fillStyle = accent;
  ctx.fillRect(72, 434, 48, 2.5);
  ctx.fillStyle = "rgba(250,242,236,0.7)";
  ctx.font = "500 15px system-ui, sans-serif";
  ctx.fillText("Bargain aloud. Learn real Marathi.", 72, 468);

  const link = document.createElement("a");
  link.download = `mol-bhav-${scene.id}-${total}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export default function Scorecard({ scorecard, onReplay, starting = false, scene, endReason = null, muted = false }) {
  const [shared, setShared] = useState(false);

  useEffect(() => {
    if (!scorecard) return undefined;
    const t = window.setTimeout(() => playStampThud(muted), 360);
    return () => window.clearTimeout(t);
  }, [muted, scorecard]);

  if (!scorecard) return null;

  const viewScene = normalizeScene(scene);
  const copy = copyForScene(viewScene);
  const isAuto = viewScene.id === "auto-driver";
  const shopkeeper = viewScene.shopkeeperEnglish;
  const unit = viewScene.item.unitEnglish;
  const total = Number.isFinite(scorecard.total) ? scorecard.total : 0;
  const maxTotal = Number.isFinite(scorecard.maxTotal) ? scorecard.maxTotal : 100;
  const price = scorecard.price ?? {};
  const politeness = scorecard.politeness ?? {};
  const language = scorecard.language ?? {};
  const phrases = Array.isArray(scorecard.betterPhrases) ? scorecard.betterPhrases : [];

  const hasDeal = Number.isFinite(price.dealPrice);
  const saved = Number.isFinite(price.saved) ? price.saved : 0;
  const startAsk = Number.isFinite(price.startAsk) ? price.startAsk : viewScene.startAsk;
  const turns = Number.isFinite(politeness.turns) ? politeness.turns : 0;
  const polite = Number.isFinite(politeness.polite) ? politeness.polite : 0;
  const neutral = Number.isFinite(politeness.neutral) ? politeness.neutral : 0;
  const rude = Number.isFinite(politeness.rude) ? politeness.rude : 0;
  const marathiTurns = Number.isFinite(language.marathiTurns) ? language.marathiTurns : 0;
  const languageTurns = Number.isFinite(language.turns) ? language.turns : 0;

  const dialMain = isAuto ? "#F5C518" : "#E03126";
  const dialHighlight = isAuto ? "#FFE169" : "#F2B866";

  const isDealStamp = endReason === "deal" || hasDeal;
  const isWalkStamp = endReason === "walk_away";
  const stampText = isDealStamp ? "DEAL!" : isWalkStamp ? "WALKED AWAY" : "8 TURNS UP";
  const stampColor = isDealStamp ? "#4C9A52" : isWalkStamp ? "#E03126" : dialHighlight;

  function handleShareCard() {
    downloadResultCard({
      scene: viewScene,
      total,
      maxTotal,
      hasDeal,
      dealPrice: price.dealPrice,
      startAsk,
      saved,
      unit,
    });
    setShared(true);
    window.setTimeout(() => setShared(false), 2600);
  }

  return (
    <section
      aria-label="Round scorecard"
      className="relative mt-5 overflow-hidden rounded-b-2xl border border-[var(--hairline)] bg-[var(--surface-deep)] shadow-[0_24px_56px_-28px_rgba(0,0,0,0.9)]"
    >
      <div className="receipt-perforation h-2.5 w-full" aria-hidden="true" />
      <div className="px-4 pb-5 pt-4 sm:px-7 sm:pb-6">
        <div className="relative flex flex-wrap items-end justify-between gap-3 border-b border-dashed border-[var(--hairline)] pb-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--accent-highlight)]">
              {isAuto ? "Pune Auto Fare Ticket" : "Mandi Receipt · Scorecard"}
            </p>
            <h3 className="mt-1 font-serif text-[25px] font-semibold italic leading-tight text-[var(--ink-primary)] sm:text-[29px]">
              Your bargaining score
            </h3>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <span
              aria-hidden="true"
              className="animate-stamp-slam inline-block rounded border-2 px-2.5 py-0.5 font-serif text-[12px] font-bold uppercase tracking-[0.18em]"
              style={{
                color: stampColor,
                borderColor: stampColor,
                backgroundColor: "rgba(0,0,0,0.35)",
              }}
            >
              {stampText}
            </span>
            <span className="text-xs font-semibold tabular-nums text-[var(--ink-muted)]">
              {hasDeal ? `₹${price.dealPrice} / ${unit}` : `Opening ₹${startAsk}`}
            </span>
          </div>
        </div>

        {scorecard.summaryHindi && (
          <p lang="hi" className="mt-4 text-[14px] leading-relaxed text-[var(--ink-primary)] sm:text-[15px]">
            <span className="mr-2 inline-block rounded border border-[var(--hairline)] px-1.5 py-0.5 align-middle text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--accent-highlight)]">
              हिंदी
            </span>
            {scorecard.summaryHindi}
          </p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 border-y border-dashed border-[var(--hairline)] py-4 sm:grid-cols-4">
          <RadialDial
            label="Total"
            value={total}
            max={maxTotal}
            detail={hasDeal ? (saved > 0 ? `Saved ₹${saved}` : "Agreed") : "No deal"}
            color={dialMain}
            size={88}
            strokeWidth={6.5}
            hero
          />
          <RadialDial
            label="Price"
            weight={60}
            value={price.score ?? 0}
            max={price.max ?? 60}
            detail={hasDeal ? `₹${price.dealPrice}/${unit}` : "0 pts"}
            color={dialHighlight}
          />
          <RadialDial
            label="Politeness"
            weight={20}
            value={politeness.score ?? 0}
            max={politeness.max ?? 20}
            detail={turns ? `${polite}P · ${neutral}N · ${rude}R` : "—"}
            color="#4C9A52"
          />
          <RadialDial
            label="Marathi"
            weight={20}
            value={language.score ?? 0}
            max={language.max ?? 20}
            detail={languageTurns ? `${marathiTurns}/${languageTurns} turns` : "—"}
            color="#FAF2EC"
          />
        </div>

        {phrases.length > 0 && (
          <div className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="font-serif text-[20px] font-semibold italic text-[var(--ink-primary)]">
                Three better phrases
              </h4>
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                Next round with {shopkeeper}
              </span>
            </div>
            <ol className="mt-3 space-y-2.5">
              {phrases.slice(0, 3).map((phrase, index) => (
                <li
                  key={phrase.id ?? index}
                  className="phrase-flashcard rounded-xl border border-[var(--hairline-soft)] bg-black/25 px-4 py-3"
                >
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-highlight)]">
                    <span>0{index + 1}</span>
                    <span className="text-[var(--ink-muted)]">{phrase.label}</span>
                  </div>
                  <p lang="mr" className="mt-1.5 text-[17px] font-semibold leading-[1.55] text-[var(--ink-primary)]">
                    {phrase.marathi}
                  </p>
                  <p lang="hi" className="mt-1 text-[13px] leading-relaxed text-[var(--ink-muted)]">
                    {phrase.hindi}
                  </p>
                  {phrase.tip && <p className="mt-1 text-[11px] italic text-[var(--ink-muted)]/90">{phrase.tip}</p>}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2.5 border-t border-dashed border-[var(--hairline)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-[var(--ink-muted)]">
            {copy.samePlace}, fresh ₹{startAsk} opening {copy.askWord}.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handleShareCard}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-[var(--hairline)] px-4 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent-highlight)]"
            >
              {shared ? "Saved PNG!" : "Share result card"}
            </button>
            <button
              type="button"
              onClick={() => onReplay?.()}
              disabled={starting}
              className="tactile-cta inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-5 text-xs font-bold text-[var(--accent-ink-on)] transition hover:-translate-y-0.5 disabled:opacity-50"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              {starting ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" />
              ) : (
                <RetryIcon className="h-3.5 w-3.5" />
              )}
              {starting ? "Opening…" : "Replay round"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
