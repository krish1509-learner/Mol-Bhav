// The bargaining rules live here (the scene words live in scenes.js).
//
// PRD guardrail: the AI never decides prices. This file is the ONLY place that
// sets or changes a price. The chat model only labels the player's turn and
// writes the shopkeeper's reply using the price this file allows.
//
// Milestone 5: full rule engine — price drops, hidden floor, deal and walk-away.
// Milestone 8: the same rules run for each scene (vegetable stall or auto driver)
// using that scene's opening price, hidden floor and concession sizes.

import { SCENE, resolveScene } from "./scenes.js";

export { SCENE, SCENES, SCENE_IDS, DEFAULT_SCENE_ID, getScene, resolveScene } from "./scenes.js";

// How much the shopkeeper lowers the ask in one bargaining turn in the default
// scene. A plain, neutral bargain earns ₹2 off; polite words or a reason add ₹1
// each; rudeness earns nothing. The floor price is the hard limit.
export const MAX_CONCESSION = SCENE.maxConcession;

/** The price drop for one turn, based only on the player's labels. */
export function concessionFor(labels = {}, sceneRef = SCENE) {
  const scene = resolveScene(sceneRef);
  if (labels.politeness === "rude") return 0;
  let step = scene.baseConcession;
  if (labels.politeness === "polite") step += scene.politenessConcession;
  if (labels.has_reason) step += scene.reasonConcession;
  return Math.min(step, scene.maxConcession);
}

/**
 * Applies the game's fixed price rules for one player turn.
 *
 * Rules (all decided here, never by the model):
 *   1. Walking away ends the round with no deal.
 *   2. An offer at or above the current ask is accepted — at the ask, never more.
 *   3. Accepting the current ask ("deal done", "सौदा पक्का") with no lower price
 *      named is accepted at the current ask.
 *   4. Greetings, questions (without an offer) and other non-bargaining turns
 *      hold the ask unchanged.
 *   5. Any other bargaining turn lowers the ask by a concession (see
 *      concessionFor), never below the hidden floor price.
 *   6. If the player's offer meets that new ask, the shopkeeper accepts at the
 *      player's offer; otherwise he counters at the new ask.
 *
 * @param {{ askPrice: number, scene?: string | { id: string } }} state
 * @param {{ intent: string, offer_inr: number | null, politeness: string, has_reason: boolean, is_walk_away: boolean, accepts_ask?: boolean }} labels
 * @returns {{
 *   action: "accept" | "counter" | "hold" | "walk_away",
 *   askPrice: number,
 *   previousAsk: number,
 *   dealPrice: number | null,
 *   offer: number | null,
 *   concession: number,
 * }}
 */
export function applyPricePolicy(state, labels = {}) {
  const scene = resolveScene(state?.scene);
  const previousAsk =
    Number.isFinite(state?.askPrice) && state.askPrice >= scene.floorPrice ? state.askPrice : scene.startAsk;
  const floorPrice = scene.floorPrice;
  const offer = Number.isInteger(labels.offer_inr) && labels.offer_inr > 0 ? labels.offer_inr : null;
  const base = { previousAsk, offer, concession: 0, dealPrice: null };

  // 1. Walking away always ends the round with no deal.
  if (labels.is_walk_away || labels.intent === "walk_away") {
    return { ...base, action: "walk_away", askPrice: previousAsk };
  }

  // 2. Meeting the current ask closes the deal at the ask (never charge more).
  if (offer !== null && offer >= previousAsk) {
    return { ...base, action: "accept", askPrice: previousAsk, dealPrice: previousAsk };
  }

  // 3. Saying "deal done" / accepting the current ask with no lower price named
  //    closes the deal at the current ask. A lower offer still negotiates below.
  if (labels.accepts_ask && offer === null) {
    return { ...base, action: "accept", askPrice: previousAsk, dealPrice: previousAsk };
  }

  // 4. Only bargaining turns move the price.
  const isBargaining = labels.intent === "bargain" || offer !== null;
  if (!isBargaining) {
    return { ...base, action: "hold", askPrice: previousAsk };
  }

  // 5. Compute the new ask, clamped to the hidden floor.
  const concession = concessionFor(labels, scene);
  const nextAsk = Math.max(floorPrice, previousAsk - concession);

  // 6. Does the player's offer meet the new ask? Then code accepts at their offer.
  if (offer !== null && offer >= nextAsk) {
    return { ...base, action: "accept", askPrice: offer, dealPrice: offer, concession };
  }

  // 7. Otherwise the shopkeeper counters at the new ask, or holds firm if unchanged.
  if (nextAsk < previousAsk) {
    return { ...base, action: "counter", askPrice: nextAsk, concession };
  }
  return { ...base, action: "hold", askPrice: previousAsk, concession };
}
