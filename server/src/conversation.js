// AI shopkeeper conversation engine.
//
// One player turn goes through three separate steps (PRD guardrail):
//   1. The Sarvam chat model only LABELS the player's turn (offer, politeness, reason, walk-away, acceptance, language).
//   2. bargaining.js applies the fixed price rules — never the model.
//   3. The Sarvam chat model WRITES the shopkeeper's short Marathi reply using the code-chosen price.
//
// Each session remembers its scene id (vegetable stall or auto driver). Scene
// words live in scenes.js; all price decisions still go through bargaining.js.
// Conversation history is persisted in PostgreSQL under a random session id.
// Nothing about the API key is stored in a conversation.

import { randomUUID } from "node:crypto";

import { ChatError, createChatCompletion } from "./sarvam.js";
import { SCENE, applyPricePolicy, getScene, resolveScene } from "./bargaining.js";
import { buildHint } from "./hints.js";
import { buildScorecard } from "./scoring.js";
import {
  claimConversationTurn,
  createConversation,
  getConversationSession,
  releaseConversationTurn,
  saveConversationTurn,
} from "./conversationStore.js";

const MAX_MESSAGE_LENGTH = 500;
const LABEL_MAX_TOKENS = 500;
const REPLY_MAX_TOKENS = 900;

/** An error we deliberately show to the player (same shape as TtsError / ChatError). */
export class ConversationError extends Error {
  constructor({ code, message, hint = null, status = 500 }) {
    super(message);
    this.name = "ConversationError";
    this.code = code;
    this.hint = hint;
    this.status = status;
  }
}

// A problem with the model's output. We retry once, then fall back safely.
class OutputProblem extends Error {
  constructor(message) {
    super(message);
    this.name = "OutputProblem";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Structured-output schemas (JSON Schema, sent as response_format.json_schema)
// ─────────────────────────────────────────────────────────────────────────────

function jsonSchemaFormat(name, schema) {
  return {
    type: "json_schema",
    json_schema: { name, strict: true, schema },
  };
}

const LABEL_FORMAT = jsonSchemaFormat("player_turn_labels", {
  type: "object",
  additionalProperties: false,
  required: ["intent", "offer_inr", "politeness", "has_reason", "is_walk_away", "accepts_ask", "language"],
  properties: {
    intent: {
      type: "string",
      enum: ["bargain", "greeting", "question", "walk_away", "other"],
      description: "What the player is trying to do with this message",
    },
    offer_inr: {
      type: ["integer", "null"],
      description:
        "Price in rupees that the player offers or asks for (per kg for vegetables, total fare per trip for the auto); null if no price is named",
    },
    politeness: {
      type: "string",
      enum: ["polite", "neutral", "rude"],
      description: "How polite the player's message is",
    },
    has_reason: {
      type: "boolean",
      description: "True if the player gives a reason for wanting a lower price",
    },
    is_walk_away: {
      type: "boolean",
      description: "True if the player refuses to buy or says they will leave",
    },
    accepts_ask: {
      type: "boolean",
      description: "True if the player agrees to buy at the shopkeeper's current ask or says the deal is done, without asking for a lower price",
    },
    language: {
      type: "string",
      enum: ["marathi", "hindi", "mixed", "other"],
      description: "The language the player's message is mainly in: marathi, hindi, mixed, or other",
    },
  },
});

const REPLY_FORMAT = jsonSchemaFormat("shopkeeper_reply", {
  type: "object",
  additionalProperties: false,
  required: ["reply_marathi", "reply_hindi"],
  properties: {
    reply_marathi: {
      type: "string",
      description: "The shopkeeper's spoken reply in natural Marathi (Devanagari), 1–2 short sentences",
    },
    reply_hindi: {
      type: "string",
      description: "Natural Hindi translation of reply_marathi",
    },
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Prompts
// ─────────────────────────────────────────────────────────────────────────────

function buildLabelSystemPrompt(scene, askPrice) {
  const lp = scene.labelPrompt;
  const currentAsk = Number.isInteger(askPrice) && askPrice > 0 ? askPrice : scene.startAsk;
  return `You label ONE message written by a Hindi-speaking learner practising Marathi ${lp.setting}.
The shopkeeper's current ask is ₹${currentAsk} ${lp.priceUnit} (already visible to the player). The message may be in Marathi, Hindi, English, romanized or mixed. Understand it and return only the labels.

- intent: "bargain" if they ask for a lower price or make an offer; "greeting" if they only greet; "question" if they ask about ${lp.questionTopic} without bargaining; "walk_away" if they refuse to buy or say they will leave; "other" for anything else.
- offer_inr: ${lp.offerRule}.
- politeness: "polite" if they use respectful words (${lp.politeWords}), "rude" if they insult or threaten, otherwise "neutral".
- has_reason: true if they give a reason for wanting a lower price (${lp.reasonExamples}).
- is_walk_away: true only if they clearly refuse to buy at all, or say they will leave and go elsewhere — not when they merely ask for a lower price or say a price is too high.
- accepts_ask: true when the player accepts the shopkeeper's current ask of ₹${currentAsk} ${lp.priceUnit} or says the deal is done, WITHOUT asking for a lower price or naming a lower price. This includes clear agreements such as "सौदा पक्का", "सौदा झाला", "ठरले", "तुमचे भाव मान्य", "मान्य आहे", "चला, एवढेच द्या", "deal done", "okay, deal", "I accept", "done, I'll take it". If the player asks for a lower price, asks anything less, makes any offer below ₹${currentAsk}, or names any price below ₹${currentAsk}, accepts_ask MUST be false — even if the message also says "deal done" or "सौदा पक्का". Accepting is not walking away: is_walk_away must be false when accepts_ask is true.
- language: which language the player's message is mainly in. Marathi and Hindi both use Devanagari, so judge by grammar and word forms, not the script alone. Many market words (${lp.sharedWords}) are shared by both languages and do NOT by themselves make a sentence mixed.
  * "marathi": the message is grammatical Marathi, even if it includes shared market words. Look for Marathi forms such as आहे, आहेत, मी, तुमचा, तुमचे, तुम्ही, मला, करा, द्या, नको, पाहिजे, झाला, झाले, ठरले, घ्या, चला. Examples: ${lp.marathiExamples}.
  * "hindi": the message is grammatical Hindi. Look for Hindi forms such as है, हैं, हूँ, हूं, मैं, मुझे, आपका, कर दीजिए, करो, दीजिए, चाहिए, नहीं, कम, थोड़ा (with ड़), ठीक है. Examples: ${lp.hindiExamples}.
  * "mixed": the message genuinely mixes substantial Hindi and Marathi grammar/words, or is Hinglish / romanized Hindi-English mixed with Marathi words. Examples: ${lp.mixedExamples}.
  * "other": mainly English or another language, with no substantial Marathi (e.g. "Deal done", "I'll take it", "Please lower the price").`;
}

// Prices (digits only) that may appear in Ramu Kaka's reply for a code decision.
function allowedReplyPrices(decision) {
  const { action, askPrice, dealPrice, offer } = decision;
  if (action === "accept") return [dealPrice];
  const prices = [askPrice];
  if (offer !== null && offer !== askPrice) prices.push(offer);
  return [...new Set(prices)];
}

function buildReplySystemPrompt({ decision, labels, isLastTurn, correction = "", scene: sceneRef }) {
  const scene = resolveScene(sceneRef);
  const rp = scene.replyPrompt;
  const unit = scene.labelPrompt.priceUnit;
  const askWord = rp.askNoun;
  const priceWord = askWord === "ask" ? "price" : askWord;
  const { action, previousAsk, askPrice, dealPrice, offer } = decision;
  const allowedPrices = allowedReplyPrices(decision);
  const allowedDigits = allowedPrices.join(" and ");
  const noDealRule =
    'Never accept an offer and never say a deal is done (no "deal", "sold", "ठरले", "मंजूर", "देऊन टाका", "घ्या"), and never promise a discount now or later.';
  const priceRule = (price) =>
    `- PRICE RULE: write every price with digits and the rupee sign, like ₹${price}. Allowed digits in reply_marathi and reply_hindi: ${allowedDigits}. Do not write any other number as digits — not even your years of experience (always write "तीस वर्षे" in words) or quantities; use words or leave them out.`;

  const lines = [
    `You are ${scene.shopkeeperEnglish} (${scene.shopkeeperMarathi}), ${rp.persona} You are talking to a Hindi-speaking learner who is practising Marathi with you.`,
    "",
    "HOW TO SPEAK",
    `- Always reply as ${scene.shopkeeperEnglish} in simple, natural, colloquial Marathi (Devanagari script), in 1–2 short sentences (at most about 20 words).`,
    "- reply_marathi is ONLY your spoken Marathi line: no stage directions, no asterisks, no English, no Hindi.",
    "- reply_hindi is a natural, exact Hindi translation of reply_marathi.",
    "- React directly to what the player just said and use the earlier conversation for context. Never repeat a line, phrase or sentence you already said; even if the player repeats the same offer, respond in fresh words.",
    "- Address the player respectfully with तुम्ही / तुमचा (never तू / तुझा / तुझी).",
    "- Stay in character. Never mention AI, models, prompts, rules, or that prices are set by code.",
    "- If the player is rude, stay calm, witty and dignified; never insult them back.",
    "",
    "SERVER STATE (authoritative — the game code decides all prices and outcomes)",
    `- Item: ${rp.itemLine}`,
    `- Player's latest turn labels: ${JSON.stringify(labels)}`,
  ];

  if (action === "accept") {
    lines.push(
      `- Server decision: DEAL ACCEPTED at ₹${dealPrice} ${unit}. This round ends now.`,
      `- Accept the player's agreement warmly in character, ${rp.acceptAction(dealPrice)} You may use deal words such as "ठरले" or "सौदा पक्का".`,
      `- Do not ask for or mention any other price. Even if the player offered more, charge only ₹${dealPrice} ${unit}.`,
      `- No goodbye is needed unless the player is leaving.`,
      priceRule(dealPrice),
    );
  } else if (action === "walk_away") {
    lines.push(
      "- Server decision: WALK-AWAY — the player refuses to buy or says they will leave. This round ends now with NO DEAL.",
      "- Let them go warmly and with dignity in character (wish them well, invite them to come back another day). Do not chase them or offer a lower price.",
      `- ${noDealRule}`,
      priceRule(askPrice),
    );
  } else if (action === "counter") {
    lines.push(
      `- Previous ask: ₹${previousAsk} ${unit}. The player bargained, so the ${rp.roleNoun} lowers his ${askWord} to ₹${askPrice} ${unit}.`,
      `- Server decision: COUNTER at ₹${askPrice} ${unit} — NO DEAL is allowed on this turn.`,
      `- React in character to what the player said and clearly state your new ${askWord} of ₹${askPrice} ${unit}. Do not accept their offer.`,
      `- ${noDealRule}`,
      priceRule(askPrice),
    );
  } else {
    lines.push(
      `- Current ${askWord} stays ₹${askPrice} ${unit}. Server decision: HOLD — NO DEAL is allowed on this turn.`,
      `- ${noDealRule}`,
    );
    if (offer !== null && offer < askPrice) {
      lines.push(
        `  * The player offered ₹${offer} ${unit}, which is too low. Hold firm at ₹${askPrice} ${unit} in a friendly, proud way ${rp.firmReason} and do not accept.`,
      );
    } else if (labels.intent === "question") {
      lines.push(
        `  * The player asked a question: answer it in character ${rp.questionHint} and keep your ${priceWord} at ₹${askPrice} ${unit}.`,
      );
    } else if (labels.intent === "greeting") {
      lines.push(
        `  * The player greeted you: greet them back warmly and keep your ${priceWord} at ₹${askPrice} ${unit}.`,
      );
    } else {
      lines.push(
        `  * React in character to what the player said and keep your ${priceWord} at ₹${askPrice} ${unit}.`,
      );
    }
    if (labels.politeness === "rude") {
      lines.push(
        "  * The player was rude: stay calm, witty and dignified, keep your price, and do not insult them back.",
      );
    }
    lines.push(priceRule(askPrice));
  }

  if (isLastTurn && action !== "accept" && action !== "walk_away") {
    lines.push(
      `- LAST TURN: this is the ${scene.maxTurns}th and final turn of this round. After reacting to the player, end with a warm one-line goodbye in character. The price still holds and no deal is made.`,
    );
  }

  if (correction) {
    lines.push(
      "",
      `RETRY NOTE: Your previous draft was rejected because ${correction}. Write a fresh reply that follows every rule above.`,
    );
  }

  return lines.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// Parsing + validation of what the model returns
// ─────────────────────────────────────────────────────────────────────────────

const INTENTS = new Set(["bargain", "greeting", "question", "walk_away", "other"]);
const POLITENESS_LEVELS = new Set(["polite", "neutral", "rude"]);
const TURN_LANGUAGES = new Set(["marathi", "hindi", "mixed", "other"]);

// Phrases that would mean the model closed a deal on its own. Code rules decide deals.
const DEAL_PATTERNS = [
  /मंजूर/i,
  /मंज़ूर/i,
  /सौदा पक्का/i,
  /देऊन टाक/i,
  /विकले/i,
  /\bdeal\b/i,
  /\bsold\b/i,
];

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

function normalizeDigits(text) {
  return text.replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));
}

function extractNumbers(text) {
  return [...normalizeDigits(text).matchAll(/\d+/g)].map((match) => Number(match[0]));
}

function cleanLine(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“”']+|["“”']+$/g, "")
    .trim();
}

function parseJsonObject(rawContent) {
  const cleaned = String(rawContent ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const candidates = [cleaned];
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

async function requestModelJson({ systemPrompt, messages, responseFormat, temperature, maxTokens, apiKey }) {
  const { content, finishReason } = await createChatCompletion({
    messages: [{ role: "system", content: systemPrompt }, ...messages],
    responseFormat,
    temperature,
    maxTokens,
    apiKey,
  });

  if (finishReason === "length") {
    throw new OutputProblem("the reply was cut off before it finished");
  }
  if (finishReason === "content_filter") {
    throw new OutputProblem("the reply was blocked by a content filter");
  }

  const parsed = parseJsonObject(content);
  if (!parsed) {
    throw new OutputProblem("the reply was not a valid JSON object");
  }
  return parsed;
}

function validateLabels(raw) {
  if (typeof raw.intent !== "string" || !INTENTS.has(raw.intent)) {
    throw new OutputProblem("intent was not one of the allowed values");
  }

  const offer = raw.offer_inr;
  if (offer !== null && (!Number.isInteger(offer) || offer <= 0 || offer > 100000)) {
    throw new OutputProblem("offer_inr must be a positive integer or null");
  }

  if (typeof raw.politeness !== "string" || !POLITENESS_LEVELS.has(raw.politeness)) {
    throw new OutputProblem("politeness was not polite, neutral or rude");
  }
  if (typeof raw.has_reason !== "boolean") {
    throw new OutputProblem("has_reason must be true or false");
  }
  if (typeof raw.is_walk_away !== "boolean") {
    throw new OutputProblem("is_walk_away must be true or false");
  }
  if (typeof raw.accepts_ask !== "boolean") {
    throw new OutputProblem("accepts_ask must be true or false");
  }
  if (typeof raw.language !== "string" || !TURN_LANGUAGES.has(raw.language)) {
    throw new OutputProblem("language was not marathi, hindi, mixed or other");
  }

  return {
    intent: raw.intent,
    offer_inr: offer,
    politeness: raw.politeness,
    has_reason: raw.has_reason,
    is_walk_away: raw.is_walk_away,
    accepts_ask: raw.accepts_ask,
    language: raw.language,
  };
}

function validateReply(raw, { allowedPrices, allowDeal = false }) {
  const marathi = cleanLine(raw.reply_marathi);
  const hindi = cleanLine(raw.reply_hindi);

  if (!marathi) throw new OutputProblem("reply_marathi was empty");
  if (!hindi) throw new OutputProblem("reply_hindi was empty");
  if ([...marathi].length > 320) throw new OutputProblem("reply_marathi was too long; keep it to 1–2 short sentences");
  if ([...hindi].length > 380) throw new OutputProblem("reply_hindi was too long; it should be a faithful translation");

  // Guardrail: only the prices chosen by code (plus the player's own offer, if quoted back) may appear.
  const allowed = new Set(allowedPrices);
  for (const [field, value] of [
    ["reply_marathi", marathi],
    ["reply_hindi", hindi],
  ]) {
    const badNumbers = [...new Set(extractNumbers(value).filter((number) => !allowed.has(number)))];
    if (badNumbers.length > 0) {
      throw new OutputProblem(
        `${field} used the number ${badNumbers.join(", ")}, which is not an allowed price (allowed: ${[...allowed].join(", ")})`,
      );
    }
  }

  // Deal language is only allowed when code actually accepted the offer.
  if (!allowDeal) {
    for (const pattern of DEAL_PATTERNS) {
      if (pattern.test(marathi) || pattern.test(hindi)) {
        throw new OutputProblem("it sounded like a deal was accepted, but no deal is allowed on this turn");
      }
    }
  }

  return { marathi, hindi };
}

function fallbackReply(decision, isLastTurn, sceneRef) {
  const scene = resolveScene(sceneRef);
  const fallback = scene.fallbackReplies;
  const { action, askPrice, dealPrice } = decision;

  if (action === "accept") return fallback.accept(dealPrice);
  if (action === "walk_away") return fallback.walkAway();
  if (action === "counter") return fallback.counter(askPrice, isLastTurn);
  if (isLastTurn) return fallback.lastTurn(askPrice);
  return fallback.hold(askPrice);
}

// ─────────────────────────────────────────────────────────────────────────────
// The three model steps
// ─────────────────────────────────────────────────────────────────────────────

/** Step 1: label the player's turn. Retries once, then falls back to neutral labels. */
async function labelPlayerTurn({ text, askPrice, apiKey, scene: sceneRef }) {
  const scene = resolveScene(sceneRef);
  let correction = "";
  const basePrompt = buildLabelSystemPrompt(scene, askPrice);

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const systemPrompt = correction ? `${basePrompt}\n\nRETRY NOTE: ${correction}` : basePrompt;

      const raw = await requestModelJson({
        systemPrompt,
        messages: [{ role: "user", content: text }],
        responseFormat: LABEL_FORMAT,
        temperature: 0.1,
        maxTokens: LABEL_MAX_TOKENS,
        apiKey,
      });
      return validateLabels(raw);
    } catch (error) {
      if (error instanceof ChatError) throw error;
      if (!(error instanceof OutputProblem)) throw error;
      correction = `Your previous output was rejected because ${error.message}. Return a complete, valid JSON object that follows every rule.`;
      console.warn(`[CHAT] Turn-labelling attempt ${attempt} rejected: ${error.message}`);
    }
  }

  console.warn("[CHAT] Turn labelling fell back to neutral labels after two rejected attempts.");
  return {
    intent: "other",
    offer_inr: null,
    politeness: "neutral",
    has_reason: false,
    is_walk_away: false,
    accepts_ask: false,
    language: "other",
  };
}

/** Step 3: write the shopkeeper's reply using the price chosen by code. Retries once, then falls back safely. */
async function writeShopkeeperReply({ decision, labels, history, text, isLastTurn, apiKey, scene: sceneRef }) {
  const scene = resolveScene(sceneRef);
  const allowedPrices = allowedReplyPrices(decision);
  const allowDeal = decision.action === "accept";
  let correction = "";

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const systemPrompt = buildReplySystemPrompt({ decision, labels, isLastTurn, correction, scene });
      const raw = await requestModelJson({
        systemPrompt,
        messages: [...history, { role: "user", content: text }],
        responseFormat: REPLY_FORMAT,
        temperature: 0.6,
        maxTokens: REPLY_MAX_TOKENS,
        apiKey,
      });
      return validateReply(raw, { allowedPrices, allowDeal });
    } catch (error) {
      if (error instanceof ChatError) throw error;
      if (!(error instanceof OutputProblem)) throw error;
      correction = error.message;
      console.warn(`[CHAT] Reply attempt ${attempt} rejected: ${error.message}`);
    }
  }

  console.warn("[CHAT] Reply fell back to a safe code-written line after two rejected attempts.");
  return fallbackReply(decision, isLastTurn, scene);
}

function publicScene(sceneRef) {
  const scene = resolveScene(sceneRef);
  return {
    // Original fields (Milestones 3–7) stay exactly the same.
    id: scene.id,
    stallName: scene.stallMarathi,
    shopkeeperName: scene.shopkeeperMarathi,
    item: { ...scene.item },
    startAsk: scene.startAsk,
    maxTurns: scene.maxTurns,
    // Display fields added in Milestone 8 for the scene picker and scene copy.
    number: scene.number,
    menuLabel: scene.menuLabel,
    footerLabel: scene.footerLabel,
    sceneLabel: scene.sceneLabel,
    title: scene.title,
    spot: scene.spot,
    spotMarathi: scene.spotMarathi,
    shopkeeperHindi: scene.shopkeeperHindi,
    shopkeeperEnglish: scene.shopkeeperEnglish,
    avatar: scene.avatar,
    role: scene.role,
    exampleLine: scene.exampleLine,
  };
}

function publicMessage(message) {
  if (message.role === "player") {
    return {
      id: message.id,
      role: "player",
      text: message.text,
      createdAt: message.createdAt,
    };
  }
  return {
    id: message.id,
    role: "shopkeeper",
    marathi: message.marathi,
    hindi: message.hindi,
    createdAt: message.createdAt,
    autoPlay: Boolean(message.autoPlay),
  };
}

function publicConversation(session) {
  const scene = resolveScene(session.scene);
  return {
    id: session.id,
    scene: publicScene(scene),
    askPrice: session.askPrice,
    dealPrice: session.dealPrice,
    turnNumber: session.turnNumber,
    maxTurns: scene.maxTurns,
    status: session.status,
    endReason: session.endReason,
    messages: session.messages.map(publicMessage),
    // The scorecard is generated by code only once a round has finished.
    scorecard: session.status === "finished" ? buildScorecard({ ...session, scene }) : null,
  };
}

/**
 * Starts a fresh round in the chosen scene.
 * With no scene id (older clients/tests), the vegetable stall is used.
 */
export async function startConversation(sceneId) {
  const scene = sceneId === undefined || sceneId === null || sceneId === "" ? SCENE : getScene(sceneId);
  if (!scene) {
    throw new ConversationError({
      code: "INVALID_SCENE",
      status: 400,
      message: "That bargaining scene is not available.",
      hint: "Choose the vegetable stall or the auto driver and try again.",
    });
  }

  const now = Date.now();
  const session = {
    id: randomUUID(),
    scene,
    createdAt: now,
    updatedAt: now,
    busy: false,
    askPrice: scene.startAsk,
    dealPrice: null,
    turnNumber: 0,
    status: "active",
    endReason: null,
    nextMessageNumber: 2, // m1 is the opening line
    messages: [
      {
        id: "m1",
        role: "shopkeeper",
        marathi: scene.opening.marathi,
        hindi: scene.opening.hindi,
        createdAt: now,
        autoPlay: false,
      },
    ],
    // Model-facing history: only the Marathi text and role. Hindi is a UI gloss.
    history: [{ role: "assistant", content: scene.opening.marathi }],
    // Internal record of labels + rule decisions (used by later milestones, e.g. scoring).
    turns: [],
  };

  await createConversation(session);
  return publicConversation(session);
}

export async function getConversation(id) {
  const session = await getConversationSession(id);
  return session ? publicConversation(session) : null;
}

/**
 * Returns one Marathi hint line for the current bargaining state, with its
 * Hindi meaning (Sarvam Translate, fallback in code). Hints never reveal the
 * hidden floor price and never change the round.
 *
 * @param {{ conversationId: string, index?: number, apiKey?: string }} options
 */
export async function getConversationHint({ conversationId, index = 0, apiKey }) {
  const session = await getConversationSession(conversationId);

  if (!session) {
    throw new ConversationError({
      code: "CONVERSATION_NOT_FOUND",
      status: 404,
      message: "That round has expired or does not exist.",
      hint: "Start a new round to keep bargaining with Ramu Kaka.",
    });
  }

  const scene = resolveScene(session.scene);

  if (session.status !== "active") {
    throw new ConversationError({
      code: "ROUND_OVER",
      status: 409,
      message: "This round is already over.",
      hint: `Start a new round to keep bargaining with ${scene.shopkeeperEnglish}.`,
    });
  }

  if (session.busy) {
    throw new ConversationError({
      code: "CONVERSATION_BUSY",
      status: 409,
      message: `${scene.shopkeeperEnglish} is still answering your last line.`,
      hint: "Wait for his reply, then ask for a hint.",
    });
  }

  const hint = await buildHint({
    askPrice: session.askPrice,
    turnNumber: session.turnNumber,
    index,
    apiKey,
    scene,
  });
  return { hint };
}

/**
 * Runs one full player turn: label -> code rules -> reply, then saves history.
 * @param {{ conversationId: string, text: string, apiKey?: string }} options
 */
export async function sendPlayerMessage({ conversationId, text, apiKey }) {
  const previousSession = await getConversationSession(conversationId);

  if (!previousSession) {
    throw new ConversationError({
      code: "CONVERSATION_NOT_FOUND",
      status: 404,
      message: "That round has expired or does not exist.",
      hint: "Start a new round to keep bargaining with Ramu Kaka.",
    });
  }

  const scene = resolveScene(previousSession.scene);

  if (typeof text !== "string" || text.trim().length === 0) {
    throw new ConversationError({
      code: "INVALID_MESSAGE",
      status: 400,
      message: `Type something for ${scene.shopkeeperEnglish} first.`,
      hint: `For example: ${scene.exampleLine}`,
    });
  }

  const cleanText = text.replace(/\s+/g, " ").trim();
  if ([...cleanText].length > MAX_MESSAGE_LENGTH) {
    throw new ConversationError({
      code: "MESSAGE_TOO_LONG",
      status: 400,
      message: `Keep each line under ${MAX_MESSAGE_LENGTH} characters.`,
      hint: scene.shortLineHint,
    });
  }

  if (previousSession.status !== "active") {
    throw new ConversationError({
      code: "ROUND_OVER",
      status: 409,
      message: "This round is already over.",
      hint: `Start a new round to keep bargaining with ${scene.shopkeeperEnglish}.`,
    });
  }

  if (previousSession.busy) {
    throw new ConversationError({
      code: "CONVERSATION_BUSY",
      status: 409,
      message: `${scene.shopkeeperEnglish} is still answering your last line.`,
      hint: "Wait for his reply, then send your next line.",
    });
  }

  const lockToken = randomUUID();
  const session = await claimConversationTurn(conversationId, lockToken);
  if (!session) {
    const currentSession = await getConversationSession(conversationId);
    if (!currentSession) {
      throw new ConversationError({
        code: "CONVERSATION_NOT_FOUND",
        status: 404,
        message: "That round has expired or does not exist.",
        hint: "Start a new round to keep bargaining with Ramu Kaka.",
      });
    }
    if (currentSession.status !== "active") {
      throw new ConversationError({
        code: "ROUND_OVER",
        status: 409,
        message: "This round is already over.",
        hint: `Start a new round to keep bargaining with ${scene.shopkeeperEnglish}.`,
      });
    }
    throw new ConversationError({
      code: "CONVERSATION_BUSY",
      status: 409,
      message: `${scene.shopkeeperEnglish} is still answering your last line.`,
      hint: "Wait for his reply, then send your next line.",
    });
  }

  const startedAt = Date.now();

  try {
    // Step 1: the model only labels the player's turn.
    const labels = await labelPlayerTurn({ text: cleanText, askPrice: session.askPrice, apiKey, scene });

    // Step 2: code rules pick the price / outcome. The model never does.
    const decision = applyPricePolicy({ askPrice: session.askPrice, scene }, labels);

    // Step 3: the model writes the reply using the code-chosen price.
    const turnNumber = session.turnNumber + 1;
    const isLastTurn = turnNumber >= scene.maxTurns;
    const reply = await writeShopkeeperReply({
      decision,
      labels,
      history: session.history,
      text: cleanText,
      isLastTurn,
      apiKey,
      scene,
    });

    // Commit only after both calls succeed, so a failure never leaves half a turn in history.
    const now = Date.now();
    const firstMessageNumber = session.nextMessageNumber;
    const playerMessage = {
      id: `m${firstMessageNumber}`,
      role: "player",
      text: cleanText,
      createdAt: now,
    };
    const shopkeeperMessage = {
      id: `m${firstMessageNumber + 1}`,
      role: "shopkeeper",
      marathi: reply.marathi,
      hindi: reply.hindi,
      createdAt: now,
      autoPlay: true,
    };

    session.turnNumber = turnNumber;
    session.askPrice = decision.askPrice;
    session.nextMessageNumber += 2;
    session.messages.push(playerMessage, shopkeeperMessage);
    session.history.push(
      { role: "user", content: cleanText },
      { role: "assistant", content: reply.marathi },
    );
    session.turns.push({ turn: turnNumber, playerText: cleanText, labels, decision });

    if (decision.action === "accept") {
      session.dealPrice = decision.dealPrice;
      session.status = "finished";
      session.endReason = "deal";
    } else if (decision.action === "walk_away") {
      session.status = "finished";
      session.endReason = "walk_away";
    } else if (isLastTurn) {
      session.status = "finished";
      session.endReason = "turn_limit";
    }
    session.updatedAt = now;
    session.busy = false;

    const saved = await saveConversationTurn({
      id: session.id,
      token: lockToken,
      askPrice: session.askPrice,
      dealPrice: session.dealPrice,
      turnNumber: session.turnNumber,
      status: session.status,
      endReason: session.endReason,
      nextMessageNumber: session.nextMessageNumber,
      turns: session.turns,
      messages: [playerMessage, shopkeeperMessage],
      updatedAt: session.updatedAt,
    });
    if (!saved) {
      throw new ConversationError({
        code: "CONVERSATION_BUSY",
        status: 409,
        message: `${scene.shopkeeperEnglish} is still answering your last line.`,
        hint: "Wait for his reply, then send your next line.",
      });
    }

    const decisionLog =
      decision.action === "accept"
        ? `accept · deal=₹${decision.dealPrice}`
        : `${decision.action}${decision.askPrice !== decision.previousAsk ? ` · ask=₹${decision.askPrice} (was ₹${decision.previousAsk})` : ` · ask=₹${decision.askPrice}`}`;
    console.log(
      `[TURN] conversation=${session.id.slice(0, 8)} scene=${scene.id} turn=${turnNumber}/${scene.maxTurns} · labels=${JSON.stringify(labels)} · decision=${decisionLog}${session.endReason ? ` · end=${session.endReason}` : ""} · ${Date.now() - startedAt}ms`,
    );

    return {
      conversation: publicConversation(session),
      reply: publicMessage(shopkeeperMessage),
    };
  } catch (error) {
    try {
      await releaseConversationTurn(conversationId, lockToken);
    } catch (releaseError) {
      console.error(
        `[Server] Could not release conversation lock ${conversationId.slice(0, 8)}:`,
        releaseError?.code ?? releaseError?.message ?? "unknown error",
      );
    }
    throw error;
  }
}
