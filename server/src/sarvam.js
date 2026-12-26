// All Sarvam AI logic lives here so the Express routes stay small.
// Docs checked 26 Dec 2026:
//   https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
// Endpoint: POST https://api.sarvam.ai/text-to-speech
// Auth header: api-subscription-key
// Response: { request_id, audios: [base64 WAV, ...] }

const SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech";
const TTS_TIMEOUT_MS = 30_000;

export const TTS_MODEL = "bulbul:v4-flash";
export const TTS_LANGUAGE = "mr-IN"; // Marathi
export const MAX_TEXT_LENGTH = 2500; // REST limit for bulbul:v4-flash

// Marathi persona IDs available on bulbul:v4-flash (verified in Sarvam's docs).
// Keep this list in sync with the buttons in client/src/App.jsx.
export const MARATHI_VOICES = [
  { id: "nilesh_mr_conversation" },
  { id: "mukul_mr_stories" },
  { id: "ishita_mr_conversational" },
  { id: "neha_mr_narration" },
];

export const DEFAULT_VOICE = MARATHI_VOICES[0].id;

/**
 * An error we deliberately show to the user.
 * `message` is short and human-friendly; `hint` explains what to do next.
 */
export class TtsError extends Error {
  constructor({ code, message, hint = null, status = 502, upstreamStatus = null, requestId = null }) {
    super(message);
    this.name = "TtsError";
    this.code = code;
    this.hint = hint;
    this.status = status;
    this.upstreamStatus = upstreamStatus;
    this.requestId = requestId;
  }
}

/**
 * Calls Sarvam's Text-to-Speech REST API and returns the decoded WAV audio.
 * @param {{ text: string, speaker: string, apiKey?: string }} options
 * @returns {Promise<{ audio: Buffer, requestId: string | null }>}
 */
export async function generateSpeech({ text, speaker = DEFAULT_VOICE, apiKey }) {
  if (!apiKey) {
    throw new TtsError({
      code: "TTS_NOT_CONFIGURED",
      status: 500,
      message: "The Sarvam API key is missing on the server.",
      hint: "Open server/.env, paste your key after SARVAM_API_KEY=, then restart the server.",
    });
  }

  const startedAt = Date.now();
  let response;

  try {
    response = await fetch(SARVAM_TTS_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text,
        language_code: TTS_LANGUAGE,
        model: TTS_MODEL,
        speaker,
        speech_sample_rate: 24000,
        output_audio_codec: "wav",
        enable_preprocessing: true,
      }),
      signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new TtsError({
      code: timedOut ? "TTS_TIMEOUT" : "TTS_UNREACHABLE",
      status: timedOut ? 504 : 502,
      message: timedOut
        ? "Sarvam took too long to reply."
        : "Could not reach Sarvam AI from the server.",
      hint: timedOut
        ? "Please try again. If it keeps timing out, try a shorter sentence."
        : "Check the server's internet connection and try again.",
    });
  }

  // Read as text first: Sarvam (or a proxy) may return HTML or plain text on failure.
  const rawBody = await response.text();
  let data = null;
  try {
    data = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    // Not JSON — handled below.
  }

  if (!response.ok) {
    const upstream = data?.error ?? data ?? {};
    const upstreamStatus = response.status;
    const requestId = upstream?.request_id ?? data?.request_id ?? null;
    const upstreamMessage = typeof upstream?.message === "string" ? upstream.message : "";

    console.error(
      `[TTS] Sarvam error ${upstreamStatus}${requestId ? ` (request_id ${requestId})` : ""}: ${
        upstreamMessage || rawBody.slice(0, 300) || "(empty body)"
      }`,
    );

    if (upstreamStatus === 401 || upstreamStatus === 403) {
      throw new TtsError({
        code: "TTS_AUTH_FAILED",
        upstreamStatus,
        requestId,
        message: "Sarvam rejected the API key on the server.",
        hint: "Check that SARVAM_API_KEY in server/.env is the full, current key from dashboard.sarvam.ai, then restart the server.",
      });
    }

    if (upstreamStatus === 402) {
      throw new TtsError({
        code: "TTS_NO_CREDITS",
        upstreamStatus,
        requestId,
        message: "The Sarvam account has no credits left.",
        hint: "Check your balance in the Sarvam dashboard.",
      });
    }

    if (upstreamStatus === 429) {
      throw new TtsError({
        code: "TTS_RATE_LIMITED",
        status: 429,
        upstreamStatus,
        requestId,
        message: "Sarvam is rate-limiting requests right now.",
        hint: "Wait a few seconds, then press Generate Voice again.",
      });
    }

    if (upstreamStatus === 400 || upstreamStatus === 422) {
      throw new TtsError({
        code: "TTS_BAD_REQUEST",
        upstreamStatus,
        requestId,
        message: "Sarvam could not turn this request into audio.",
        hint: upstreamMessage ? `Sarvam said: ${upstreamMessage}` : "Check the Marathi text and selected voice, then try again.",
      });
    }

    throw new TtsError({
      code: "TTS_UPSTREAM_ERROR",
      upstreamStatus,
      requestId,
      message: "Sarvam could not generate the voice right now.",
      hint: `Sarvam responded with status ${upstreamStatus}. Please try again in a moment.`,
    });
  }

  const audioBase64 = Array.isArray(data?.audios) ? data.audios[0] : null;
  if (typeof audioBase64 !== "string" || audioBase64.length === 0) {
    throw new TtsError({
      code: "TTS_EMPTY_AUDIO",
      message: "Sarvam replied, but no audio was included.",
      hint: "Please press Generate Voice again.",
    });
  }

  const audio = Buffer.from(audioBase64, "base64");
  if (audio.length === 0) {
    throw new TtsError({
      code: "TTS_EMPTY_AUDIO",
      message: "Sarvam's audio could not be decoded.",
      hint: "Please press Generate Voice again.",
    });
  }

  const requestId = typeof data?.request_id === "string" ? data.request_id : null;
  console.log(`[TTS] 200 · ${Date.now() - startedAt}ms · ${audio.length} bytes · request_id=${requestId ?? "n/a"}`);

  return { audio, requestId };
}

// ─────────────────────────────────────────────────────────────────────────────
// Chat Completions — the shopkeeper's brain.
// Docs checked 26 Dec 2026:
//   https://docs.sarvam.ai/api/token-factory/chat-completions
//   https://docs.sarvam.ai/api-reference/chat/chat-completions-v2
// Endpoint: POST https://api.sarvam.ai/v2/chat/completions (OpenAI-compatible)
// Auth header: api-subscription-key
// Model: sarvam-105b-conversations — tuned for real-time dialogue and voice
// agents, 32K context, reasoning stays off, so replies are fast.
// ─────────────────────────────────────────────────────────────────────────────

const SARVAM_CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const CHAT_TIMEOUT_MS = 30_000;

export const CHAT_MODEL = "sarvam-105b-conversations";

/**
 * A chat failure we deliberately show to the user.
 * Same shape as TtsError so routes can handle both the same way.
 */
export class ChatError extends Error {
  constructor({ code, message, hint = null, status = 502, upstreamStatus = null, requestId = null }) {
    super(message);
    this.name = "ChatError";
    this.code = code;
    this.hint = hint;
    this.status = status;
    this.upstreamStatus = upstreamStatus;
    this.requestId = requestId;
  }
}

/**
 * Calls Sarvam's Chat Completions V2 API and returns the raw text content.
 * The caller parses the text (we ask for JSON through `responseFormat`).
 *
 * @param {{
 *   messages: Array<{ role: "system" | "user" | "assistant", content: string }>,
 *   responseFormat?: object | null,
 *   temperature?: number,
 *   maxTokens?: number,
 *   apiKey?: string,
 * }} options
 * @returns {Promise<{ content: string, finishReason: string | null, usage: object | null, requestId: string | null }>}
 */
export async function createChatCompletion({
  messages,
  responseFormat = null,
  temperature = 0.6,
  maxTokens = 900,
  apiKey,
}) {
  if (!apiKey) {
    throw new ChatError({
      code: "CHAT_NOT_CONFIGURED",
      status: 500,
      message: "The Sarvam API key is missing on the server.",
      hint: "Open server/.env, paste your key after SARVAM_API_KEY=, then restart the server.",
    });
  }

  const startedAt = Date.now();
  let response;

  try {
    response = await fetch(SARVAM_CHAT_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: CHAT_MODEL,
        messages,
        temperature,
        // Always set max_tokens on V2: leaving it out lets generation run to the context limit.
        max_tokens: maxTokens,
        ...(responseFormat ? { response_format: responseFormat } : {}),
      }),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new ChatError({
      code: timedOut ? "CHAT_TIMEOUT" : "CHAT_UNREACHABLE",
      status: timedOut ? 504 : 502,
      message: timedOut
        ? "Sarvam took too long to answer."
        : "Could not reach Sarvam AI from the server.",
      hint: timedOut
        ? "Send your line again. If it keeps timing out, check your internet connection."
        : "Check the server's internet connection and try again.",
    });
  }

  // Read as text first: an error response may be HTML or plain text from a proxy.
  const rawBody = await response.text();
  let data = null;
  try {
    data = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    // Not JSON — handled below.
  }

  if (!response.ok) {
    const upstream = data?.error ?? data ?? {};
    const upstreamStatus = response.status;
    const requestId = upstream?.request_id ?? data?.request_id ?? null;
    const upstreamMessage = typeof upstream?.message === "string" ? upstream.message : "";

    console.error(
      `[CHAT] Sarvam error ${upstreamStatus}${requestId ? ` (request_id ${requestId})` : ""}: ${
        upstreamMessage || rawBody.slice(0, 300) || "(empty body)"
      }`,
    );

    if (upstreamStatus === 401 || upstreamStatus === 403) {
      throw new ChatError({
        code: "CHAT_AUTH_FAILED",
        upstreamStatus,
        requestId,
        message: "Sarvam rejected the API key on the server.",
        hint: "Check that SARVAM_API_KEY in server/.env is the full, current key from dashboard.sarvam.ai, then restart the server.",
      });
    }

    if (upstreamStatus === 402) {
      throw new ChatError({
        code: "CHAT_NO_CREDITS",
        upstreamStatus,
        requestId,
        message: "The Sarvam account has no credits left.",
        hint: "Check your balance in the Sarvam dashboard.",
      });
    }

    if (upstreamStatus === 429) {
      throw new ChatError({
        code: "CHAT_RATE_LIMITED",
        status: 429,
        upstreamStatus,
        requestId,
        message: "Sarvam is rate-limiting requests right now.",
        hint: "Wait a few seconds, then send your line again.",
      });
    }

    if (upstreamStatus === 404) {
      throw new ChatError({
        code: "CHAT_MODEL_NOT_FOUND",
        upstreamStatus,
        requestId,
        message: "Sarvam could not find the chat model.",
        hint: `Check the model ID (${CHAT_MODEL}) in server/src/sarvam.js against Sarvam's current models list, then restart the server.`,
      });
    }

    if (upstreamStatus === 502 || upstreamStatus === 503) {
      throw new ChatError({
        code: "CHAT_OVERLOADED",
        status: 503,
        upstreamStatus,
        requestId,
        message: "Sarvam's chat model is busy right now.",
        hint: "Wait a moment, then send your line again.",
      });
    }

    if (upstreamStatus === 400 || upstreamStatus === 422) {
      throw new ChatError({
        code: "CHAT_BAD_REQUEST",
        upstreamStatus,
        requestId,
        message: "Sarvam could not understand the chat request.",
        hint: upstreamMessage ? `Sarvam said: ${upstreamMessage}` : "Check the server terminal for details, then try again.",
      });
    }

    throw new ChatError({
      code: "CHAT_UPSTREAM_ERROR",
      upstreamStatus,
      requestId,
      message: "Sarvam could not write a reply right now.",
      hint: `Sarvam responded with status ${upstreamStatus}. Please try again in a moment.`,
    });
  }

  const choice = Array.isArray(data?.choices) ? data.choices[0] : null;
  const content = choice?.message?.content;
  const requestId =
    (typeof data?.id === "string" && data.id) ||
    response.headers.get("x-sarvam-request-id") ||
    response.headers.get("x-request-id") ||
    null;

  if (typeof content !== "string" || content.trim().length === 0) {
    console.error(
      `[CHAT] Sarvam returned no text${requestId ? ` (request_id ${requestId})` : ""}: ${
        rawBody.slice(0, 300) || "(empty body)"
      }`,
    );
    throw new ChatError({
      code: "CHAT_EMPTY_RESPONSE",
      requestId,
      message: "Sarvam replied without any text.",
      hint: "Please send your line again.",
    });
  }

  // Log only metadata — never conversation text or the API key.
  console.log(
    `[CHAT] 200 · ${Date.now() - startedAt}ms · ${data?.usage?.completion_tokens ?? "?"} tokens · finish=${
      choice?.finish_reason ?? "?"
    } · request_id=${requestId ?? "n/a"}`,
  );

  return {
    content,
    finishReason: choice?.finish_reason ?? null,
    usage: data?.usage ?? null,
    requestId,
  };
}
