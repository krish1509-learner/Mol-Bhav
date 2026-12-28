import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

import {
  CHAT_MODEL,
  ChatError,
  DEFAULT_VOICE,
  MARATHI_VOICES,
  MAX_TEXT_LENGTH,
  STT_MODEL,
  SttError,
  TRANSLATE_MODEL,
  TTS_MODEL,
  TtsError,
  generateSpeech,
  transcribeAudio,
} from "./sarvam.js";
import { DatabaseError, pingDatabase } from "./db.js";
import {
  ConversationError,
  getConversation,
  getConversationHint,
  sendPlayerMessage,
  startConversation,
} from "./conversation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SARVAM_API_KEY = (process.env.SARVAM_API_KEY ?? "").trim();
const VOICE_IDS = new Set(MARATHI_VOICES.map((voice) => voice.id));

// Audio formats a browser MediaRecorder can produce (plus common upload types).
// Each entry tells Sarvam what MIME type and filename to receive in its multipart form.
const STT_AUDIO_TYPES = new Map([
  ["audio/webm", { mimeType: "audio/webm", extension: "webm" }],
  ["video/webm", { mimeType: "audio/webm", extension: "webm" }],
  ["audio/ogg", { mimeType: "audio/ogg", extension: "ogg" }],
  ["audio/mp4", { mimeType: "audio/mp4", extension: "mp4" }],
  ["video/mp4", { mimeType: "audio/mp4", extension: "mp4" }],
  ["audio/m4a", { mimeType: "audio/mp4", extension: "m4a" }],
  ["audio/x-m4a", { mimeType: "audio/mp4", extension: "m4a" }],
  ["audio/wav", { mimeType: "audio/wav", extension: "wav" }],
  ["audio/x-wav", { mimeType: "audio/wav", extension: "wav" }],
  ["audio/wave", { mimeType: "audio/wav", extension: "wav" }],
  ["audio/mpeg", { mimeType: "audio/mpeg", extension: "mp3" }],
  ["audio/mp3", { mimeType: "audio/mpeg", extension: "mp3" }],
  ["audio/aac", { mimeType: "audio/aac", extension: "aac" }],
  ["audio/flac", { mimeType: "audio/flac", extension: "flac" }],
  ["audio/x-flac", { mimeType: "audio/flac", extension: "flac" }],
]);
// Vercel Functions default to a 4.5 MB request body limit; a 30s browser WebM/Opus clip is typically <500 KB.
const STT_MAX_UPLOAD = process.env.VERCEL ? "4mb" : "8mb";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

// Small readiness check — it reports configuration state but never returns secrets.
app.get("/api/health", async (_req, res) => {
  try {
    await pingDatabase();
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    console.error("[Server] Database health check failed:", error.cause?.code ?? error.code);
    return res.status(error.status).json({
      ok: false,
      databaseConfigured: Boolean(process.env.DATABASE_URL?.trim()),
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  return res.json({
    ok: true,
    databaseConfigured: true,
    ttsConfigured: Boolean(SARVAM_API_KEY),
    chatConfigured: Boolean(SARVAM_API_KEY),
    sttConfigured: Boolean(SARVAM_API_KEY),
    translateConfigured: Boolean(SARVAM_API_KEY),
    model: TTS_MODEL, // text-to-speech model
    chatModel: CHAT_MODEL, // shopkeeper chat model
    sttModel: STT_MODEL, // speech-to-text model
    translateModel: TRANSLATE_MODEL, // Marathi → Hindi hint meanings
  });
});

// Sends any of our friendly error objects as JSON: { error: { code, message, hint? } }.
function sendApiError(res, error) {
  return res.status(error.status || 500).json({
    error: {
      code: error.code || "INTERNAL_ERROR",
      message: error.message || "Something went wrong on the Mol-Bhav server.",
      ...(error.hint ? { hint: error.hint } : {}),
    },
  });
}

// Turn Marathi text into real spoken audio using Sarvam Bulbul v4 Flash.
app.post("/api/tts", async (req, res) => {
  const { text, speaker } = req.body ?? {};

  if (typeof text !== "string" || text.trim().length === 0) {
    return res.status(400).json({
      error: { code: "INVALID_TEXT", message: "Type a Marathi sentence first." },
    });
  }

  const cleanText = text.trim();
  if (cleanText.length > MAX_TEXT_LENGTH) {
    return res.status(400).json({
      error: {
        code: "TEXT_TOO_LONG",
        message: `Sarvam accepts up to ${MAX_TEXT_LENGTH} characters per request.`,
        hint: "Shorten the sentence and try again.",
      },
    });
  }

  const chosenSpeaker = speaker ?? DEFAULT_VOICE;
  if (!VOICE_IDS.has(chosenSpeaker)) {
    return res.status(400).json({
      error: {
        code: "INVALID_SPEAKER",
        message: "That voice is not available for Marathi.",
        hint: "Pick one of the voices shown on screen.",
      },
    });
  }

  try {
    const { audio, requestId } = await generateSpeech({
      text: cleanText,
      speaker: chosenSpeaker,
      apiKey: SARVAM_API_KEY,
    });

    res.set({
      "Content-Type": "audio/wav",
      "Content-Length": String(audio.length),
      "Cache-Control": "no-store",
    });
    if (requestId) res.set("X-Sarvam-Request-Id", requestId);

    return res.status(200).send(audio);
  } catch (error) {
    if (error instanceof TtsError) {
      return res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          ...(error.hint ? { hint: error.hint } : {}),
        },
      });
    }

    console.error("[Server] Unexpected error in /api/tts:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Something went wrong on the Mol-Bhav server.",
        hint: "Check the server terminal for the error, then try again.",
      },
    });
  }
});

// Hear the player: raw audio bytes in, Marathi/Hindi transcript out.
// The browser records a short clip with MediaRecorder and POSTs the bytes here;
// we forward them to Sarvam Saaras v4 and return text for the player to check.
app.post(
  "/api/stt",
  express.raw({ type: ["audio/*", "video/webm", "video/mp4"], limit: STT_MAX_UPLOAD }),
  async (req, res) => {
    const contentType = String(req.headers["content-type"] ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const format = STT_AUDIO_TYPES.get(contentType);

    if (!format) {
      return res.status(415).json({
        error: {
          code: "UNSUPPORTED_AUDIO",
          message: "That audio format is not supported.",
          hint: "Record again in Chrome, Safari, Edge or Firefox, or type your line instead.",
        },
      });
    }

    const audio = req.body;
    if (!Buffer.isBuffer(audio) || audio.length === 0) {
      return res.status(400).json({
        error: {
          code: "EMPTY_AUDIO",
          message: "No recording reached the server.",
          hint: "Hold the mic button, speak your line, then release to transcribe.",
        },
      });
    }

    try {
      const result = await transcribeAudio({
        audio,
        mimeType: format.mimeType,
        filename: `recording.${format.extension}`,
        apiKey: SARVAM_API_KEY,
      });

      if (result.requestId) res.set("X-Sarvam-Request-Id", result.requestId);

      return res.status(200).json({
        transcript: result.transcript,
        languageCode: result.languageCode,
        languageProbability: result.languageProbability,
      });
    } catch (error) {
      if (error instanceof SttError) return sendApiError(res, error);

      console.error("[Server] Unexpected error in /api/stt:", error);
      return res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Something went wrong on the Mol-Bhav server.",
          hint: "Check the server terminal for the error, then try again.",
        },
      });
    }
  },
);

// ── Conversation engine (Milestone 3) ────────────────────────────────────────

// Start a fresh bargaining round in the chosen scene (defaults to the vegetable
// stall so older clients keep working). The server writes the opening line.
app.post("/api/conversation", async (req, res) => {
  try {
    const { scene } = req.body ?? {};
    return res.status(201).json({ conversation: await startConversation(scene) });
  } catch (error) {
    if (error instanceof ConversationError || error instanceof DatabaseError) {
      return sendApiError(res, error);
    }
    console.error("[Server] Could not start a conversation:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Could not start a new bargaining round.",
        hint: "Check the server terminal, then try again.",
      },
    });
  }
});

// Read a round (handy for debugging and for resuming later).
app.get("/api/conversation/:id", async (req, res) => {
  const conversation = await getConversation(req.params.id);
  if (!conversation) {
    return res.status(404).json({
      error: {
        code: "CONVERSATION_NOT_FOUND",
        message: "That round has expired or does not exist.",
        hint: "Start a new round to keep bargaining with Ramu Kaka.",
      },
    });
  }
  return res.json({ conversation });
});

// One hint line for the current round state, with its Hindi meaning.
// Never changes the round and never reveals the hidden floor price.
app.get("/api/conversation/:id/hint", async (req, res) => {
  let index = 0;
  if (req.query.index !== undefined && req.query.index !== "") {
    const raw = String(req.query.index);
    if (!/^\d+$/.test(raw) || Number(raw) > 1000) {
      return res.status(400).json({
        error: {
          code: "INVALID_HINT_INDEX",
          message: "Hint number must be a whole number from 0.",
          hint: "Tap the Hint button again.",
        },
      });
    }
    index = Number(raw);
  }

  try {
    const result = await getConversationHint({
      conversationId: req.params.id,
      index,
      apiKey: SARVAM_API_KEY,
    });
    return res.json(result);
  } catch (error) {
    if (error instanceof ConversationError || error instanceof DatabaseError) {
      return sendApiError(res, error);
    }

    console.error("[Server] Unexpected error in /api/conversation/:id/hint:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Could not fetch a hint right now.",
        hint: "Check the server terminal, then try again.",
      },
    });
  }
});

// Send one player line. The server labels it, applies code price rules, and asks
// Sarvam for Ramu Kaka's reply using the allowed price.
app.post("/api/conversation/:id/messages", async (req, res) => {
  try {
    const { text } = req.body ?? {};
    const result = await sendPlayerMessage({
      conversationId: req.params.id,
      text,
      apiKey: SARVAM_API_KEY,
    });
    return res.status(200).json(result);
  } catch (error) {
    if (
      error instanceof ConversationError ||
      error instanceof ChatError ||
      error instanceof DatabaseError
    ) {
      return sendApiError(res, error);
    }

    console.error("[Server] Unexpected error in /api/conversation/:id/messages:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Something went wrong on the Mol-Bhav server.",
        hint: "Check the server terminal for the error, then try again.",
      },
    });
  }
});

// Unknown API routes should return JSON, not the frontend HTML.
app.use("/api", (_req, res) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: "That API route does not exist." },
  });
});

// In production, one server can host both the API and the built React app.
const clientDist = path.resolve(__dirname, "../../public");
const indexHtml = path.join(clientDist, "index.html");
if (fs.existsSync(indexHtml)) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== "GET") return next();
    return res.sendFile(indexHtml);
  });
}

// Handles bad JSON bodies and anything unexpected that reaches Express.
app.use((error, req, res, _next) => {
  if (error instanceof DatabaseError) {
    console.error("[Server] Database request failed:", error.cause?.code ?? error.code);
    return sendApiError(res, error);
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
    });
  }
  if (error?.type === "entity.too.large") {
    if (req.originalUrl?.startsWith("/api/stt")) {
      return res.status(413).json({
        error: {
          code: "AUDIO_TOO_LARGE",
          message: "That recording is too large to upload.",
          hint: "Keep each spoken line under 30 seconds, then hold the mic and try again.",
        },
      });
    }
    return res.status(413).json({
      error: { code: "BODY_TOO_LARGE", message: "That request is too large." },
    });
  }
  console.error("[Server] Unhandled error:", error);
  return res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong on the server." },
  });
});

export default app;
