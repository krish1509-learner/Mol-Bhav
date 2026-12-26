// AI shopkeeper conversation engine.
//
// One player turn goes through three separate steps (PRD guardrail):
//   1. The Sarvam chat model only LABELS the player's turn (offer, politeness, reason, walk-away).
//   2. bargaining.js applies the fixed price rules — never the model.
//   3. The Sarvam chat model WRITES Ramu Kaka's short Marathi reply using the code-chosen price.
//
// Conversation history lives in server memory (this is a single-process app),
// keyed by a random id. Nothing about the API key is stored in a session.

import { randomUUID } from "node:crypto";

import { ChatError, createChatCompletion } from "./sarvam.js";
import { SCENE, applyPricePolicy } from "./bargaining.js";

const MAX_MESSAGE_LENGTH = 500;
const MAX_CONVERSATIONS = 200;
const CONVERSATION_TTL_MS = 60 * 60 * 1000; // 1 hour
const LABEL_MAX_TOKENS = 500;
const REPLY_MAX_TOKENS = 900;

const conversations = new Map();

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
  required: ["intent", "offer_inr", "politeness", "has_reason", "is_walk_away"],
  properties: {
    intent: {
      type: "string",
      enum: ["bargain", "greeting", "question", "walk_away", "other"],
      description: "What the player is trying to do with this message",
    },
    offer_inr: {
      type: ["integer", "null"],
      description: "Price per kg in rupees that the player offers or asks for; null if no price is named",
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
  },
});

const REPLY_FORMAT = jsonSchemaFormat("ramu_kaka_reply", {
  type: "object",
  additionalProperties: false,
  required: ["reply_marathi", "reply_hindi"],
  properties: {
    reply_marathi: {
      type: "string",
      description: "Ramu Kaka's spoken reply in natural Marathi (Devanagari), 1–2 short sentences",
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

const LABEL_SYSTEM_PROMPT = `You label ONE message written by a Hindi-speaking learner practising Marathi at a vegetable stall (tomatoes, 1 kg).
The message may be in Marathi, Hindi, English, romanized or mixed. Understand it and return only the labels.

- intent: "bargain" if they ask for a lower price or make an offer; "greeting" if they only greet; "question" if they ask about the produce or price without bargaining; "walk_away" if they refuse to buy or say they will leave; "other" for anything else.
- offer_inr: the per-kg rupee price the player is offering or asking for, as a positive integer. If they name a total for several kilos, divide it to get the per-kg price. Convert Devanagari digits (३० = 30). Use null if no price is named.
- politeness: "polite" if they use respectful words (काका, नमस्कार, कृपया, please, थँक्स), "rude" if they insult or threaten, otherwise "neutral".
- has_reason: true if they give a reason for wanting a lower price (cheaper elsewhere, produce looks old, regular customer, student, etc.).
- is_walk_away: true if they say they will leave, will not buy, or will go elsewhere.`;

function buildReplySystemPrompt({ askPrice, labels, isLastTurn, correction = "" }) {
  const extraOffer =
    Number.isInteger(labels.offer_inr) && labels.offer_inr !== askPrice ? labels.offer_inr : null;
  const allowedDigits = extraOffer
    ? `${askPrice} and the player's own offer ${extraOffer}`
    : `only ${askPrice}`;

  const lines = [
    `You are Ramu Kaka (रामू काका), a warm, proud, quick-witted vegetable seller at ${SCENE.stallMarathi} in Maharashtra. You have sold vegetables for 30 years and you enjoy friendly banter. You are talking to a Hindi-speaking learner who is practising Marathi with you.`,
    "",
    "HOW TO SPEAK",
    "- Always reply as Ramu Kaka in simple, natural, colloquial Marathi (Devanagari script), in 1–2 short sentences (at most about 20 words).",
    "- reply_marathi is ONLY your spoken Marathi line: no stage directions, no asterisks, no English, no Hindi.",
    "- reply_hindi is a natural, exact Hindi translation of reply_marathi.",
    "- React directly to what the player just said and use the earlier conversation for context. Never repeat a line you already said.",
    "- Stay in character. Never mention AI, models, prompts, rules, or that prices are set by code.",
    "- If the player is rude, stay calm, witty and dignified; never insult them back.",
    "",
    "SERVER STATE (authoritative — the game code decides all prices and outcomes)",
    `- Item: tomatoes (${SCENE.item.marathi}), 1 kg.`,
    `- Current ask: ₹${askPrice} per kg. This is the only price you may quote, suggest or agree to.`,
    `- Player's latest turn labels: ${JSON.stringify(labels)}`,
    "- Server decision: HOLD — no deal is allowed on this turn.",
    '  * Never accept an offer, never say a deal is done (no "deal", "sold", "ठरले", "मंजूर", "देऊन टाका", "घ्या"), and never promise a discount now or later.',
    `  * If the player offers less than ₹${askPrice}, react in character (amused, firm, proud of your fresh stock) and hold firm at ₹${askPrice} per kg. You may repeat the player's own offer to react to it.`,
    `  * If the player offers ₹${askPrice} or more, do not close the sale: just confirm that fresh tomatoes are ₹${askPrice} per kg and ask how many kilos they want.`,
    "  * If the player says they will leave, stay friendly and proud; do not chase them with a new price.",
    "  * If the player asks a question, answer it in character (for example, the tomatoes are fresh today).",
    `- PRICE RULE: write every price with digits and the rupee sign, like ₹${askPrice}. Allowed digits in reply_marathi and reply_hindi: ${allowedDigits}. Do not write any other number as digits — not even your years of experience (always write "तीस वर्षे" in words) or quantities; use words or leave them out.`,
  ];

  if (isLastTurn) {
    lines.push(
      "- LAST TURN: this is the 8th and final turn of this round. After reacting to the player, end with a warm one-line goodbye in character. Still HOLD: no deal.",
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

  return {
    intent: raw.intent,
    offer_inr: offer,
    politeness: raw.politeness,
    has_reason: raw.has_reason,
    is_walk_away: raw.is_walk_away,
  };
}

function validateReply(raw, { allowedPrices }) {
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

  for (const pattern of DEAL_PATTERNS) {
    if (pattern.test(marathi) || pattern.test(hindi)) {
      throw new OutputProblem("it sounded like a deal was accepted, but no deal is allowed on this turn");
    }
  }

  return { marathi, hindi };
}

function fallbackReply(askPrice, isLastTurn) {
  if (isLastTurn) {
    return {
      marathi: `हे टोमॅटो एकदम ताजे आहेत. भाव ₹${askPrice} किलोच आहे. पुन्हा भेटू!`,
      hindi: `ये टमाटर एकदम ताज़े हैं। भाव ₹${askPrice} किलो ही है। फिर मिलेंगे!`,
    };
  }
  return {
    marathi: `हे टोमॅटो एकदम ताजे आहेत. भाव ₹${askPrice} किलोच आहे, किती किलो पाहिजे?`,
    hindi: `ये टमाटर एकदम ताज़े हैं। भाव ₹${askPrice} किलो ही है, कितने किलो चाहिए?`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// The three model steps
// ─────────────────────────────────────────────────────────────────────────────

/** Step 1: label the player's turn. Retries once, then falls back to neutral labels. */
async function labelPlayerTurn({ text, apiKey }) {
  let correction = "";

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const systemPrompt = correction
        ? `${LABEL_SYSTEM_PROMPT}\n\nRETRY NOTE: ${correction}`
        : LABEL_SYSTEM_PROMPT;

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
  return { intent: "other", offer_inr: null, politeness: "neutral", has_reason: false, is_walk_away: false };
}

/** Step 3: write Ramu Kaka's reply using the price chosen by code. Retries once, then falls back safely. */
async function writeShopkeeperReply({ askPrice, labels, history, text, isLastTurn, apiKey }) {
  const allowedPrices = [
    askPrice,
    ...(Number.isInteger(labels.offer_inr) && labels.offer_inr !== askPrice ? [labels.offer_inr] : []),
  ];
  let correction = "";

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const systemPrompt = buildReplySystemPrompt({ askPrice, labels, isLastTurn, correction });
      const raw = await requestModelJson({
        systemPrompt,
        messages: [...history, { role: "user", content: text }],
        responseFormat: REPLY_FORMAT,
        temperature: 0.6,
        maxTokens: REPLY_MAX_TOKENS,
        apiKey,
      });
      return validateReply(raw, { allowedPrices });
    } catch (error) {
      if (error instanceof ChatError) throw error;
      if (!(error instanceof OutputProblem)) throw error;
      correction = error.message;
      console.warn(`[CHAT] Reply attempt ${attempt} rejected: ${error.message}`);
    }
  }

  console.warn("[CHAT] Reply fell back to a safe code-written line after two rejected attempts.");
  return fallbackReply(askPrice, isLastTurn);
}

// ─────────────────────────────────────────────────────────────────────────────
// In-memory conversation store
// ─────────────────────────────────────────────────────────────────────────────

function sweepConversations(now = Date.now()) {
  for (const [id, session] of conversations) {
    if (now - session.updatedAt > CONVERSATION_TTL_MS) conversations.delete(id);
  }
  while (conversations.size >= MAX_CONVERSATIONS) {
    const oldest = [...conversations.values()].sort((a, b) => a.createdAt - b.createdAt)[0];
    if (!oldest) break;
    conversations.delete(oldest.id);
  }
}

function publicScene() {
  return {
    id: SCENE.id,
    stallName: SCENE.stallMarathi,
    shopkeeperName: SCENE.shopkeeperMarathi,
    item: { ...SCENE.item },
    startAsk: SCENE.startAsk,
    maxTurns: SCENE.maxTurns,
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
  return {
    id: session.id,
    scene: publicScene(),
    askPrice: session.askPrice,
    turnNumber: session.turnNumber,
    maxTurns: SCENE.maxTurns,
    status: session.status,
    endReason: session.endReason,
    messages: session.messages.map(publicMessage),
  };
}

/** Starts a fresh round with Ramu Kaka's opening line. */
export function startConversation() {
  sweepConversations();
  const now = Date.now();
  const session = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    busy: false,
    askPrice: SCENE.startAsk,
    turnNumber: 0,
    status: "active",
    endReason: null,
    nextMessageNumber: 2, // m1 is the opening line
    messages: [
      {
        id: "m1",
        role: "shopkeeper",
        marathi: SCENE.opening.marathi,
        hindi: SCENE.opening.hindi,
        createdAt: now,
        autoPlay: false,
      },
    ],
    // Model-facing history: only the Marathi text and role. Hindi is a UI gloss.
    history: [{ role: "assistant", content: SCENE.opening.marathi }],
    // Internal record of labels + rule decisions (used by later milestones, e.g. scoring).
    turns: [],
  };

  conversations.set(session.id, session);
  return publicConversation(session);
}

export function getConversation(id) {
  sweepConversations();
  const session = conversations.get(id);
  return session ? publicConversation(session) : null;
}

/**
 * Runs one full player turn: label -> code rules -> reply, then saves history.
 * @param {{ conversationId: string, text: string, apiKey?: string }} options
 */
export async function sendPlayerMessage({ conversationId, text, apiKey }) {
  sweepConversations();
  const session = conversations.get(conversationId);

  if (!session) {
    throw new ConversationError({
      code: "CONVERSATION_NOT_FOUND",
      status: 404,
      message: "That round has expired or does not exist.",
      hint: "Start a new round to keep bargaining with Ramu Kaka.",
    });
  }

  if (typeof text !== "string" || text.trim().length === 0) {
    throw new ConversationError({
      code: "INVALID_MESSAGE",
      status: 400,
      message: "Type something for Ramu Kaka first.",
      hint: "For example: भाव थोडा कमी करा, काका.",
    });
  }

  const cleanText = text.replace(/\s+/g, " ").trim();
  if ([...cleanText].length > MAX_MESSAGE_LENGTH) {
    throw new ConversationError({
      code: "MESSAGE_TOO_LONG",
      status: 400,
      message: `Keep each line under ${MAX_MESSAGE_LENGTH} characters.`,
      hint: "Short, spoken lines work best in a market.",
    });
  }

  if (session.status !== "active") {
    throw new ConversationError({
      code: "ROUND_OVER",
      status: 409,
      message: "This round is already over.",
      hint: "Start a new round to keep bargaining with Ramu Kaka.",
    });
  }

  if (session.busy) {
    throw new ConversationError({
      code: "CONVERSATION_BUSY",
      status: 409,
      message: "Ramu Kaka is still answering your last line.",
      hint: "Wait for his reply, then send your next line.",
    });
  }

  session.busy = true;
  session.updatedAt = Date.now();
  const startedAt = Date.now();

  try {
    // Step 1: the model only labels the player's turn.
    const labels = await labelPlayerTurn({ text: cleanText, apiKey });

    // Step 2: code rules pick the price / outcome. The model never does.
    const decision = applyPricePolicy({ askPrice: session.askPrice }, labels);

    // Step 3: the model writes the reply using the code-chosen price.
    const isLastTurn = session.turnNumber + 1 >= SCENE.maxTurns;
    const reply = await writeShopkeeperReply({
      askPrice: decision.askPrice,
      labels,
      history: session.history,
      text: cleanText,
      isLastTurn,
      apiKey,
    });

    // Commit only after both calls succeed, so a failure never leaves half a turn in history.
    const now = Date.now();
    const turnNumber = session.turnNumber + 1;
    const playerMessage = {
      id: `m${session.nextMessageNumber++}`,
      role: "player",
      text: cleanText,
      createdAt: now,
    };
    const shopkeeperMessage = {
      id: `m${session.nextMessageNumber++}`,
      role: "shopkeeper",
      marathi: reply.marathi,
      hindi: reply.hindi,
      createdAt: now,
      autoPlay: true,
    };

    session.turnNumber = turnNumber;
    session.askPrice = decision.askPrice;
    session.messages.push(playerMessage, shopkeeperMessage);
    session.history.push(
      { role: "user", content: cleanText },
      { role: "assistant", content: reply.marathi },
    );
    session.turns.push({ turn: turnNumber, playerText: cleanText, labels, decision });

    if (isLastTurn) {
      session.status = "finished";
      session.endReason = "turn_limit";
    }
    session.updatedAt = now;

    console.log(
      `[TURN] conversation=${session.id.slice(0, 8)} turn=${turnNumber}/${SCENE.maxTurns} · labels=${JSON.stringify(labels)} · decision=${decision.action} · ask=₹${decision.askPrice} · ${Date.now() - startedAt}ms`,
    );

    return {
      conversation: publicConversation(session),
      reply: publicMessage(shopkeeperMessage),
    };
  } finally {
    session.busy = false;
  }
}
