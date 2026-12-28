// Scorecard for a finished bargaining round (Milestone 7, scene-aware in M8).
//
// Scoring is deterministic server code, never the model:
//   - 60% price  (how far below the opening ask the agreed deal price is)
//   - 20% politeness (polite / neutral / rude labels across the player's turns)
//   - 20% target-language turns (turns labelled as mainly Marathi)
//
// A round without a deal earns 0 for price. The three better phrases are
// curated in scene content so they can never invent a price or reveal the
// hidden floor; the closing phrase only repeats a price the player already saw
// (the agreed deal price, or the shopkeeper's final ask).

import { resolveScene } from "./bargaining.js";

export const SCORE_WEIGHTS = {
  price: 60,
  politeness: 20,
  language: 20,
};

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

function toDevanagari(value) {
  return String(value).replace(/\d/g, (digit) => DEVANAGARI_DIGITS[Number(digit)]);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Builds the deterministic scorecard for a finished round.
 *
 * @param {{
 *   turns?: Array<{ labels?: { politeness?: string, language?: string } }>,
 *   dealPrice?: number | null,
 *   endReason?: string | null,
 *   askPrice?: number,
 *   scene?: string | { id: string },
 * }} session
 */
const POLITENESS_LEVELS = new Set(["polite", "neutral", "rude"]);
const TURN_LANGUAGES = new Set(["marathi", "hindi", "mixed", "other"]);

export function buildScorecard({ turns = [], dealPrice = null, endReason = null, askPrice, scene: sceneRef } = {}) {
  const scene = resolveScene(sceneRef);
  const copy = scene.scorecard;

  // Ignore malformed entries so a broken log can never produce NaN scores.
  const safeTurns = (Array.isArray(turns) ? turns : []).filter(
    (turn) =>
      turn &&
      typeof turn === "object" &&
      turn.labels &&
      typeof turn.labels === "object" &&
      (POLITENESS_LEVELS.has(turn.labels.politeness) || TURN_LANGUAGES.has(turn.labels.language)),
  );
  const totalTurns = safeTurns.length;
  const finalAsk = Number.isInteger(askPrice) && askPrice > 0 ? askPrice : scene.startAsk;
  const hasDeal = endReason === "deal" && Number.isFinite(dealPrice);
  const finalDeal = hasDeal ? dealPrice : null;
  const saved = hasDeal ? Math.max(0, scene.startAsk - finalDeal) : 0;

  // 60% — price. A deal at the opening ask earns 0, at the hidden floor earns 60.
  const priceRange = scene.startAsk - scene.floorPrice;
  const priceScore = hasDeal
    ? clamp(Math.round((SCORE_WEIGHTS.price * saved) / priceRange), 0, SCORE_WEIGHTS.price)
    : 0;

  // 20% — politeness. polite = full credit, neutral = half, rude = none.
  let polite = 0;
  let neutral = 0;
  let rude = 0;
  for (const turn of safeTurns) {
    const level = turn?.labels?.politeness;
    if (level === "polite") polite += 1;
    else if (level === "rude") rude += 1;
    else neutral += 1;
  }
  const politenessPoints = polite + neutral * 0.5;
  const politenessScore = totalTurns
    ? Math.round((SCORE_WEIGHTS.politeness * politenessPoints) / totalTurns)
    : 0;

  // 20% — turns primarily in Marathi (the target language).
  const marathiTurns = safeTurns.filter((turn) => turn?.labels?.language === "marathi").length;
  const languageScore = totalTurns
    ? Math.round((SCORE_WEIGHTS.language * marathiTurns) / totalTurns)
    : 0;

  const total = priceScore + politenessScore + languageScore;

  const closePrice = hasDeal ? finalDeal : finalAsk;
  const closePriceDigits = toDevanagari(closePrice);

  const betterPhrases = [
    {
      id: "polite-ask",
      label: "Ask lower politely",
      marathi: copy.politeAsk.marathi,
      hindi: copy.politeAsk.hindi,
      tip: copy.politeAsk.tip,
    },
    {
      id: "give-reason",
      label: "Give a reason",
      marathi: copy.giveReason.marathi,
      hindi: copy.giveReason.hindi,
      tip: copy.giveReason.tip,
    },
    {
      id: "close-deal",
      label: hasDeal ? "Lock in the agreed price" : "Close the deal clearly",
      marathi: hasDeal
        ? copy.closeDeal.marathiDeal(closePriceDigits)
        : copy.closeDeal.marathiNoDeal(closePriceDigits),
      hindi: hasDeal
        ? copy.closeDeal.hindiDeal(closePriceDigits)
        : copy.closeDeal.hindiNoDeal(closePriceDigits),
      tip: hasDeal ? copy.closeDeal.tipDeal : copy.closeDeal.tipNoDeal(closePrice),
    },
  ];

  let summaryHindi;
  if (hasDeal && saved > 0) {
    summaryHindi = copy.summarySaved(finalDeal, saved);
  } else if (hasDeal) {
    summaryHindi = copy.summaryOpening(finalDeal);
  } else if (endReason === "walk_away") {
    summaryHindi = copy.summaryWalkAway(finalAsk);
  } else {
    summaryHindi = copy.summaryTurnLimit(finalAsk);
  }

  return {
    total,
    maxTotal: SCORE_WEIGHTS.price + SCORE_WEIGHTS.politeness + SCORE_WEIGHTS.language,
    price: {
      score: priceScore,
      max: SCORE_WEIGHTS.price,
      dealPrice: finalDeal,
      askPrice: finalAsk,
      startAsk: scene.startAsk,
      saved,
    },
    politeness: {
      score: politenessScore,
      max: SCORE_WEIGHTS.politeness,
      polite,
      neutral,
      rude,
      turns: totalTurns,
    },
    language: {
      score: languageScore,
      max: SCORE_WEIGHTS.language,
      marathiTurns,
      turns: totalTurns,
    },
    summaryHindi,
    betterPhrases,
  };
}
