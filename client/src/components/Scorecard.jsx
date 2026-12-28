import { RetryIcon } from "./Icons.jsx";
import { copyForScene, normalizeScene } from "../lib/scenes.js";

function percentOf(score, max) {
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((score / max) * 100)));
}

function ScoreBreakdown({ title, weight, score, max, detail, barClass }) {
  const percent = percentOf(score, max);
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-paper/45 px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft/85">{title}</p>
        <span className="shrink-0 text-[10px] font-bold text-ink-soft/65">{weight}%</span>
      </div>
      <p className="mt-1 font-display text-[22px] font-semibold leading-none tracking-tight text-forest">
        {score}
        <span className="font-sans text-xs font-semibold text-ink-soft"> / {max} pts</span>
      </p>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line/70" aria-hidden="true">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 break-words text-[11px] font-semibold leading-snug text-ink-soft">{detail}</p>
    </div>
  );
}

/**
 * End-of-round feedback: the total score, how each part of the 60/20/20 score
 * was earned, the price result, and three better Marathi phrases with Hindi
 * meanings. The scorecard is computed and checked by the server; this component
 * only displays it. It renders nothing for old/mocked rounds without a scorecard.
 */
export default function Scorecard({ scorecard, onReplay, starting = false, scene }) {
  if (!scorecard) return null;

  const viewScene = normalizeScene(scene);
  const copy = copyForScene(viewScene);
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
  const finalAsk = Number.isFinite(price.askPrice) ? price.askPrice : startAsk;

  const turns = Number.isFinite(politeness.turns) ? politeness.turns : 0;
  const polite = Number.isFinite(politeness.polite) ? politeness.polite : 0;
  const neutral = Number.isFinite(politeness.neutral) ? politeness.neutral : 0;
  const rude = Number.isFinite(politeness.rude) ? politeness.rude : 0;
  const marathiTurns = Number.isFinite(language.marathiTurns) ? language.marathiTurns : 0;
  const languageTurns = Number.isFinite(language.turns) ? language.turns : 0;

  const priceDetail = hasDeal
    ? saved > 0
      ? `Agreed at ₹${price.dealPrice}/${unit} — ₹${saved} below his ₹${startAsk} opening ${copy.askWord}.`
      : `Agreed at ₹${price.dealPrice}/${unit} — his ₹${startAsk} opening ${copy.askWord}.`
    : "No agreed deal this round, so the price points are 0.";

  const politenessDetail = turns
    ? `${polite} polite · ${neutral} neutral · ${rude} rude turn${turns === 1 ? "" : "s"}.`
    : "No player turns were recorded.";

  const languageDetail = languageTurns
    ? `${marathiTurns} of ${languageTurns} turn${languageTurns === 1 ? "" : "s"} mainly in Marathi.`
    : "No player turns were recorded.";

  return (
    <section
      aria-label="Round scorecard"
      className="mt-4 overflow-hidden rounded-2xl border border-forest/20 bg-card shadow-[0_18px_40px_-30px_rgba(23,63,43,0.55)]"
    >
      <div className="bg-forest px-4 py-4 text-paper sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-marigold">Scorecard</p>
            <h3 className="mt-1 font-display text-[22px] font-semibold leading-tight tracking-tight sm:text-[24px]">
              Your bargaining score
            </h3>
          </div>
          <div className="flex shrink-0 items-baseline gap-1 rounded-2xl border border-paper/20 bg-paper/10 px-3 py-2">
            <span className="font-display text-[30px] font-semibold leading-none tracking-tight text-marigold">
              {total}
            </span>
            <span className="text-xs font-bold text-paper/70">/ {maxTotal}</span>
          </div>
        </div>
        {scorecard.summaryHindi && (
          <p
            lang="hi"
            className="mt-3 border-t border-paper/15 pt-2.5 text-[13px] font-medium leading-relaxed text-paper/85 sm:text-sm"
          >
            <span className="mr-2 inline-block rounded-md bg-paper/15 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-[0.12em] text-marigold">
              हिंदी
            </span>
            {scorecard.summaryHindi}
          </p>
        )}
      </div>

      <div className="px-4 py-4 sm:px-5">
        {/* The price result, in the player's own words and the code's numbers */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-marigold/60 bg-marigold-soft/45 px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft/85">
              {hasDeal ? "Price you got" : "Price result"}
            </p>
            <p className="mt-1 font-display text-[26px] font-semibold leading-none tracking-tight text-forest">
              {hasDeal ? (
                <>
                  ₹{price.dealPrice}
                  <span className="font-sans text-sm font-bold text-ink-soft"> / {unit}</span>
                </>
              ) : (
                "No deal"
              )}
            </p>
            <p className="mt-1.5 text-xs font-semibold leading-snug text-ink-soft">
              {hasDeal
                ? saved > 0
                  ? `₹${saved} below ${shopkeeper}’s ₹${startAsk} opening ${copy.askWord}.`
                  : `You agreed at his opening ${copy.askWord} — no discount this time.`
                : `${shopkeeper}’s final ${copy.askWord} was ₹${finalAsk}/${unit}.`}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-forest/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-forest">
            {price.score ?? 0} / {price.max ?? 60} price pts
          </span>
        </div>

        {/* 60 / 20 / 20 breakdown */}
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          <ScoreBreakdown
            title="Price"
            weight={60}
            score={price.score ?? 0}
            max={price.max ?? 60}
            detail={priceDetail}
            barClass="bg-marigold"
          />
          <ScoreBreakdown
            title="Politeness"
            weight={20}
            score={politeness.score ?? 0}
            max={politeness.max ?? 20}
            detail={politenessDetail}
            barClass="bg-leaf"
          />
          <ScoreBreakdown
            title="Marathi turns"
            weight={20}
            score={language.score ?? 0}
            max={language.max ?? 20}
            detail={languageDetail}
            barClass="bg-forest"
          />
        </div>

        {/* Three better phrases with Hindi meanings */}
        {phrases.length > 0 && (
          <div className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <h4 className="font-display text-[19px] font-semibold leading-tight text-forest">
                Three better phrases
              </h4>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft/75">
                Marathi + हिंदी meaning
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
              Try these lines next round to bargain more politely and clearly.
            </p>
            <ol className="mt-3 space-y-2.5">
              {phrases.slice(0, 3).map((phrase, index) => (
                <li
                  key={phrase.id ?? index}
                  className="rounded-2xl border border-line bg-paper/40 px-3.5 py-3"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest text-[10px] font-extrabold text-paper"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 break-words text-[11px] font-bold uppercase tracking-[0.12em] text-forest">
                      {phrase.label}
                    </span>
                  </div>
                  <p
                    lang="mr"
                    className="mt-1.5 break-words text-[17px] font-semibold leading-[1.5] text-ink"
                  >
                    {phrase.marathi}
                  </p>
                  <p
                    lang="hi"
                    className="mt-1.5 break-words border-t border-dashed border-line pt-1.5 text-[13px] leading-relaxed text-ink-soft"
                  >
                    <span className="mr-2 inline-block rounded-md bg-card px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-[0.12em] text-ink-soft">
                      हिंदी
                    </span>
                    {phrase.hindi}
                  </p>
                  {phrase.tip && (
                    <p className="mt-1.5 text-[11px] font-medium leading-snug text-ink-soft/85">{phrase.tip}</p>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2.5 border-t border-dashed border-line pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] font-semibold leading-snug text-ink-soft/80">
            {copy.samePlace}, fresh ₹{startAsk} opening {copy.askWord}. Replay to try for a better score.
          </p>
          <button
            type="button"
            onClick={() => onReplay?.()}
            disabled={starting}
            className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-2xl bg-forest px-5 text-sm font-bold text-paper shadow-[0_14px_28px_-18px_rgba(23,63,43,0.95)] transition hover:-translate-y-0.5 hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 sm:w-auto"
          >
            {starting ? (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-paper/35 border-t-paper"
                aria-hidden="true"
              />
            ) : (
              <RetryIcon className="h-4 w-4" />
            )}
            {starting ? "Opening…" : "Replay round"}
          </button>
        </div>
      </div>
    </section>
  );
}
