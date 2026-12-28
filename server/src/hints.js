// Hint lines for the bargaining practice game (Milestone 6, scene-aware in M8).
//
// The game code picks ONE useful Marathi line for the current state of the
// round (current ask, turns used, scene) and gets its Hindi meaning from
// Sarvam's Translate API (mayura:v1, Marathi → Hindi, formal mode).
//
// Guardrails:
//   - The hidden floor price is used only to choose a sensible offer target.
//     It is never returned to the browser or put into a hint line.
//   - A hint line only ever names prices the player can already see (the current
//     ask, or an offer target derived from it).
//   - The translated Hindi meaning is checked: Devanagari only, short, and every
//     number is one from the Marathi hint line. If Sarvam's translation fails or
//     is rejected, a code-written Hindi meaning of the same line is returned.
//   - A small in-memory cache avoids re-translating the same hint line.

import { resolveScene } from "./bargaining.js";
import { translateText } from "./sarvam.js";

const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const MAX_HINDI_LENGTH = 280;
const MAX_CACHE_ENTRIES = 200;
const translationCache = new Map(); // scene + Marathi hint line -> accepted Hindi meaning

function toDevanagari(value) {
  return String(value).replace(/\d/g, (digit) => DEVANAGARI_DIGITS[Number(digit)]);
}

function normalizeDigits(text) {
  return String(text).replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));
}

function extractNumbers(text) {
  return [...normalizeDigits(text).matchAll(/\d+/g)].map((match) => Number(match[0]));
}

function cleanTranslation(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“”']+|["“”']+$/g, "")
    .trim();
}

/**
 * The hint moves available for a round's current state, in suggestion order.
 * Exported for direct tests. Never includes floorPrice.
 *
 * @param {{ askPrice: number, turnNumber: number, scene?: string | object }} state
 */
export function hintMovesFor({ askPrice, turnNumber = 0, scene: sceneRef } = {}) {
  const scene = resolveScene(sceneRef);
  const ask =
    Number.isInteger(askPrice) && askPrice >= scene.floorPrice && askPrice <= scene.startAsk
      ? askPrice
      : scene.startAsk;
  const turnsUsed = Number.isInteger(turnNumber) && turnNumber >= 0 ? turnNumber : 0;
  const lastChance = turnsUsed >= scene.maxTurns - 1;
  const canDrop = ask > scene.floorPrice;
  const offerTarget = Math.max(scene.floorPrice, ask - scene.maxConcession);
  const askDigits = toDevanagari(ask);
  const targetDigits = toDevanagari(offerTarget);
  const { askLower: askLowerCopy, firmOffer: firmOfferCopy, closeNow: closeNowCopy } = scene.hints;

  const askLower = {
    id: "ask-lower",
    label: "Ask lower politely",
    marathi: askLowerCopy.marathi,
    fallbackHindi: askLowerCopy.fallbackHindi,
    tip: askLowerCopy.tip,
  };

  const firmOffer = {
    id: "firm-offer",
    label: "Make a firm offer",
    marathi: firmOfferCopy.marathi(targetDigits),
    fallbackHindi: firmOfferCopy.fallbackHindi(targetDigits),
    tip: firmOfferCopy.tip,
  };

  const closeNow = {
    id: "close-now",
    label: `Close at his ${scene.replyPrompt.askNoun}`,
    marathi: closeNowCopy.marathi(askDigits),
    fallbackHindi: closeNowCopy.fallbackHindi(askDigits),
    tip: closeNowCopy.tip(ask),
  };

  // On the final turn, only offers can still close a deal — asking for a lower
  // price without an offer would run out the round. At the floor there is
  // nothing left to ask off, so closing at the current ask is the one move.
  if (lastChance) {
    return canDrop ? [closeNow, firmOffer] : [closeNow];
  }
  if (canDrop) {
    return [askLower, firmOffer, closeNow];
  }
  return [closeNow];
}

function checkHindiMeaning(cleaned, move) {
  if (!cleaned) return "the translation was empty";
  if ([...cleaned].length > MAX_HINDI_LENGTH) return "the translation was too long";
  if (/[A-Za-z]/.test(cleaned)) return "the translation contained Latin letters";
  if (!/[\u0900-\u097F]/.test(cleaned)) return "the translation was not in Devanagari";

  const expectedNumbers = [...new Set(extractNumbers(move.marathi))];
  const gotNumbers = extractNumbers(cleaned);
  const unexpected = [...new Set(gotNumbers.filter((number) => !expectedNumbers.includes(number)))];
  if (unexpected.length > 0) return `it introduced the number ${unexpected.join(", ")}`;

  const missing = expectedNumbers.filter((number) => !gotNumbers.includes(number));
  if (missing.length > 0) return `it dropped the price ${missing.join(", ")}`;

  return null;
}

async function hindiMeaningFor(move, apiKey, sceneId) {
  const cacheKey = `${sceneId}:${move.marathi}`;
  const cached = translationCache.get(cacheKey);
  if (cached) return { hindi: cached, source: "sarvam (cached)" };

  try {
    const { translatedText } = await translateText({ input: move.marathi, apiKey });
    const cleaned = cleanTranslation(translatedText);
    const problem = checkHindiMeaning(cleaned, move);
    if (problem) {
      console.warn(`[HINT] Translation rejected for ${move.id}: ${problem} — using curated Hindi meaning.`);
      return { hindi: move.fallbackHindi, source: "fallback" };
    }

    if (translationCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = translationCache.keys().next().value;
      if (oldestKey !== undefined) translationCache.delete(oldestKey);
    }
    translationCache.set(cacheKey, cleaned);
    return { hindi: cleaned, source: "sarvam" };
  } catch (error) {
    console.warn(
      `[HINT] Translation unavailable for ${move.id} (${error?.code || error?.name || "error"}) — using curated Hindi meaning.`,
    );
    return { hindi: move.fallbackHindi, source: "fallback" };
  }
}

/**
 * Builds one hint for the current round state. `index` rotates through the
 * available moves (wrapping around). Never throws for translation problems.
 *
 * @param {{ askPrice: number, turnNumber: number, index?: number, apiKey?: string, scene?: string | object }} options
 */
export async function buildHint({ askPrice, turnNumber = 0, index = 0, apiKey, scene: sceneRef }) {
  const scene = resolveScene(sceneRef);
  const moves = hintMovesFor({ askPrice, turnNumber, scene });
  const safeIndex = Number.isInteger(index) && index >= 0 ? index : 0;
  const position = safeIndex % moves.length;
  const move = moves[position];
  const meaning = await hindiMeaningFor(move, apiKey, scene.id);

  console.log(
    `[HINT] scene=${scene.id} id=${move.id} ask=₹${askPrice} pos=${position + 1}/${moves.length} meaning=${meaning.source}`,
  );

  return {
    id: move.id,
    label: move.label,
    marathi: move.marathi,
    hindi: meaning.hindi,
    tip: move.tip,
    position,
    total: moves.length,
  };
}
