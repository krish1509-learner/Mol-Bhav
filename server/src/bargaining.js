// The scene and the bargaining rules live here.
//
// PRD guardrail: the AI never decides prices. This file is the ONLY place that
// sets or changes a price. The chat model only labels the player's turn and
// writes Ramu Kaka's reply using the price this file allows.
//
// Milestone 3: the scene plus a safe "hold" policy — Ramu Kaka's ask stays at
// ₹40/kg and no deal is struck. Milestone 5 replaces applyPricePolicy() with
// the full rule engine (price drops, hidden floor, deal / walk-away).

export const SCENE = {
  id: "vegetable-stall",
  stallMarathi: "श्री राम भाजी मंडई",
  shopkeeperMarathi: "रामू काका",
  item: {
    marathi: "टोमॅटो",
    hindi: "टमाटर",
    english: "Tomatoes",
    unitMarathi: "किलो",
    unitHindi: "किलो",
  },
  opening: {
    marathi: "नमस्कार! आज टोमॅटो एकदम ताजे आहेत. तुम्हाला काय पाहिजे?",
    hindi: "नमस्ते! आज टमाटर एकदम ताज़े हैं। आपको क्या चाहिए?",
  },
  startAsk: 40, // rupees per kg — opening price, decided by code
  floorPrice: 28, // hidden lowest price — reserved for the Milestone 5 rule engine
  maxTurns: 8, // a round always ends by the 8th player turn
};

/**
 * Applies the game's price rules for one player turn.
 *
 * Milestone 3 keeps the "hold" policy:
 *   - the ask price never moves, and
 *   - no offer is accepted, so there is never a deal yet.
 *
 * @param {{ askPrice: number }} state
 * @param {{ intent: string, offer_inr: number | null, politeness: string, has_reason: boolean, is_walk_away: boolean }} labels
 * @returns {{ action: "hold", askPrice: number }}
 */
export function applyPricePolicy(state, labels) {
  // `labels` is already collected for Milestone 5; this milestone deliberately ignores it.
  void labels;

  return {
    action: "hold",
    askPrice: state.askPrice,
  };
}
