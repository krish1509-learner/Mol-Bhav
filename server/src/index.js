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
  TTS_MODEL,
  TtsError,
  generateSpeech,
} from "./sarvam.js";
import {
  ConversationError,
  getConversation,
  sendPlayerMessage,
  startConversation,
} from "./conversation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 8787;
const SARVAM_API_KEY = (process.env.SARVAM_API_KEY ?? "").trim();
const VOICE_IDS = new Set(MARATHI_VOICES.map((voice) => voice.id));

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

// Small health check — also tells us whether the server can see the API key.
// It never returns the key itself.
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    ttsConfigured: Boolean(SARVAM_API_KEY),
    chatConfigured: Boolean(SARVAM_API_KEY),
    model: TTS_MODEL, // text-to-speech model
    chatModel: CHAT_MODEL, // shopkeeper chat model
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

// ── Conversation engine (Milestone 3) ────────────────────────────────────────

// Start a fresh bargaining round. The server writes the opening line and keeps history.
app.post("/api/conversation", (_req, res) => {
  try {
    return res.status(201).json({ conversation: startConversation() });
  } catch (error) {
    console.error("[Server] Could not start a conversation:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Could not open Ramu Kaka's stall.",
        hint: "Check the server terminal, then try again.",
      },
    });
  }
});

// Read a round (handy for debugging and for resuming later).
app.get("/api/conversation/:id", (req, res) => {
  const conversation = getConversation(req.params.id);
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
    if (error instanceof ConversationError || error instanceof ChatError) {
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
const clientDist = path.resolve(__dirname, "../../client/dist");
const indexHtml = path.join(clientDist, "index.html");
if (fs.existsSync(indexHtml)) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== "GET") return next();
    return res.sendFile(indexHtml);
  });
}

// Handles bad JSON bodies and anything unexpected that reaches Express.
app.use((error, _req, res, _next) => {
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
    });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({
      error: { code: "BODY_TOO_LARGE", message: "That request is too large." },
    });
  }
  console.error("[Server] Unhandled error:", error);
  return res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong on the server." },
  });
});

app.listen(PORT, () => {
  console.log(`Mol-Bhav server running at http://localhost:${PORT}`);
  console.log(
    SARVAM_API_KEY
      ? "Sarvam API key: loaded"
      : "Sarvam API key: MISSING — add SARVAM_API_KEY to server/.env and restart",
  );
});
