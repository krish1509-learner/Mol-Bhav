// All Sarvam AI logic lives here so the Express routes stay small.
// Docs checked 26–27 Dec 2026:
//   TTS:  https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
//         POST https://api.sarvam.ai/text-to-speech
//         Response: { request_id, audios: [base64 WAV, ...] }
//   STT:  https://docs.sarvam.ai/api-reference/speech-to-text/transcribe
//         POST https://api.sarvam.ai/speech-to-text (multipart/form-data)
//         Response: { request_id, transcript, language_code, ... }
//   Chat: https://docs.sarvam.ai/api-reference/chat/chat-completions-v2
//         POST https://api.sarvam.ai/v2/chat/completions
//   Translate: https://docs.sarvam.ai/api-reference/text/translate-text
//         POST https://api.sarvam.ai/translate
//         Response: { request_id, translated_text, source_language_code }
// Every call authenticates with the `api-subscription-key` header.
// The API key never leaves the server.

const SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech";
const TTS_TIMEOUT_MS = 30_000;

export const TTS_MODEL = "bulbul:v4-flash";
export const TTS_LANGUAGE = "mr-IN"; // Marathi
export const MAX_TEXT_LENGTH = 2500; // REST limit for bulbul:v4-flash

// Speech-to-text settings (checked against Sarvam's docs on 26 December 2026).
// Saaras v4 is the current model; v3 is legacy. Auto language detection is
// enabled with "unknown" so learners can mix Hindi, Marathi and Hinglish.
const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
const STT_TIMEOUT_MS = 45_000;

export const STT_MODEL = "saaras:v4";
export const STT_MODE = "transcribe";
export const STT_LANGUAGE = "unknown";
export const STT_MAX_SECONDS = 30; // REST limit per request
// Why no keyterms: saaras:v4 supports a `keyterms` field, but live tests with
// Devanagari market words (टोमॅटो, रुपये, भाव, ऑटो) biased auto-detection toward
// Marathi even for clearly Hindi lines and changed number formatting. Leaving
// keyterms out keeps `language_code: "unknown"` honest for Hindi + Marathi.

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

/**
 * An STT failure we deliberately show to the user.
 * Same shape as TtsError so the route can use one error sender.
 */
export class SttError extends Error {
  constructor({ code, message, hint = null, status = 502, upstreamStatus = null, requestId = null }) {
    super(message);
    this.name = "SttError";
    this.code = code;
    this.hint = hint;
    this.status = status;
    this.upstreamStatus = upstreamStatus;
    this.requestId = requestId;
  }
}

/**
 * Sends one short recording to Sarvam's Speech-to-Text REST API and returns
 * the transcript. The browser sends raw audio bytes to our server; here we wrap
 * them in the multipart form Sarvam expects (file + model + mode + language).
 *
 * @param {{
 *   audio: Buffer,
 *   mimeType: string,
 *   filename: string,
 *   languageCode?: string,
 *   apiKey?: string,
 * }} options
 * @returns {Promise<{ transcript: string, languageCode: string | null, languageProbability: number | null, requestId: string | null }>}
 */
export async function transcribeAudio({
  audio,
  mimeType = "audio/webm",
  filename = "recording.webm",
  languageCode = STT_LANGUAGE,
  apiKey,
}) {
  if (!apiKey) {
    throw new SttError({
      code: "STT_NOT_CONFIGURED",
      status: 500,
      message: "The Sarvam API key is missing on the server.",
      hint: "Open server/.env, paste your key after SARVAM_API_KEY=, then restart the server.",
    });
  }

  const startedAt = Date.now();
  const form = new FormData();
  form.append("file", new Blob([audio], { type: mimeType }), filename);
  form.append("model", STT_MODEL);
  form.append("mode", STT_MODE);
  // "unknown" lets Saaras detect Hindi, Marathi or a mix from the audio itself.
  if (languageCode) form.append("language_code", languageCode);

  let response;
  try {
    response = await fetch(SARVAM_STT_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        // Do not set Content-Type: fetch adds the multipart boundary itself.
      },
      body: form,
      signal: AbortSignal.timeout(STT_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new SttError({
      code: timedOut ? "STT_TIMEOUT" : "STT_UNREACHABLE",
      status: timedOut ? 504 : 502,
      message: timedOut
        ? "Sarvam took too long to transcribe that recording."
        : "Could not reach Sarvam AI from the server.",
      hint: timedOut
        ? "Hold the mic and try a shorter line. If it keeps timing out, check your internet connection."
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
    const requestId =
      upstream?.request_id ??
      data?.request_id ??
      response.headers.get("x-sarvam-request-id") ??
      response.headers.get("x-request-id") ??
      null;
    const upstreamMessage = typeof upstream?.message === "string" ? upstream.message : "";

    console.error(
      `[STT] Sarvam error ${upstreamStatus}${requestId ? ` (request_id ${requestId})` : ""}: ${
        upstreamMessage || rawBody.slice(0, 300) || "(empty body)"
      }`,
    );

    if (upstreamStatus === 401 || upstreamStatus === 403) {
      throw new SttError({
        code: "STT_AUTH_FAILED",
        upstreamStatus,
        requestId,
        message: "Sarvam rejected the API key on the server.",
        hint: "Check that SARVAM_API_KEY in server/.env is the full, current key from dashboard.sarvam.ai, then restart the server.",
      });
    }

    if (upstreamStatus === 402) {
      throw new SttError({
        code: "STT_NO_CREDITS",
        upstreamStatus,
        requestId,
        message: "The Sarvam account has no credits left.",
        hint: "Check your balance in the Sarvam dashboard.",
      });
    }

    if (upstreamStatus === 429) {
      throw new SttError({
        code: "STT_RATE_LIMITED",
        status: 429,
        upstreamStatus,
        requestId,
        message: "Sarvam is rate-limiting speech-to-text right now.",
        hint: "Wait a few seconds, hold the mic and try again.",
      });
    }

    if (upstreamStatus === 404) {
      throw new SttError({
        code: "STT_MODEL_NOT_FOUND",
        upstreamStatus,
        requestId,
        message: "Sarvam could not find the speech-to-text model.",
        hint: `Check the model ID (${STT_MODEL}) in server/src/sarvam.js against Sarvam's current models list, then restart the server.`,
      });
    }

    if (upstreamStatus === 400 || upstreamStatus === 413 || upstreamStatus === 422) {
      throw new SttError({
        code: "STT_BAD_AUDIO",
        status: 400,
        upstreamStatus,
        requestId,
        message: "Sarvam could not read that recording.",
        hint: upstreamMessage
          ? `Sarvam said: ${upstreamMessage}`
          : "Hold the mic, speak a short line, then release and try again.",
      });
    }

    if (upstreamStatus === 502 || upstreamStatus === 503) {
      throw new SttError({
        code: "STT_OVERLOADED",
        status: 503,
        upstreamStatus,
        requestId,
        message: "Sarvam's speech-to-text is busy right now.",
        hint: "Wait a moment, then hold the mic and try again.",
      });
    }

    throw new SttError({
      code: "STT_UPSTREAM_ERROR",
      upstreamStatus,
      requestId,
      message: "Sarvam could not transcribe the recording right now.",
      hint: `Sarvam responded with status ${upstreamStatus}. Please try again in a moment.`,
    });
  }

  const requestId =
    (typeof data?.request_id === "string" && data.request_id) ||
    response.headers.get("x-sarvam-request-id") ||
    response.headers.get("x-request-id") ||
    null;
  const rawTranscript = typeof data?.transcript === "string" ? data.transcript : "";
  const transcript = rawTranscript.replace(/\s+/g, " ").trim();

  if (transcript.length === 0) {
    console.error(
      `[STT] Sarvam returned an empty transcript${requestId ? ` (request_id ${requestId})` : ""}: ${
        rawBody.slice(0, 300) || "(empty body)"
      }`,
    );
    throw new SttError({
      code: "STT_EMPTY_TRANSCRIPT",
      status: 422,
      requestId,
      message: "We couldn't catch any words in that recording.",
      hint: "Hold the mic, speak clearly, then release. A quieter spot helps.",
    });
  }

  const detectedLanguage = typeof data?.language_code === "string" ? data.language_code : null;
  const languageProbability =
    typeof data?.language_probability === "number" && Number.isFinite(data.language_probability)
      ? data.language_probability
      : null;

  // Log only metadata — never the transcript text, audio or API key.
  console.log(
    `[STT] 200 · ${Date.now() - startedAt}ms · ${audio.length} bytes · ${mimeType} · lang=${
      detectedLanguage ?? "?"
    } · request_id=${requestId ?? "n/a"}`,
  );

  return {
    transcript,
    languageCode: detectedLanguage,
    languageProbability,
    requestId,
  };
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

// ─────────────────────────────────────────────────────────────────────────────
// Translation — Hindi meanings for hint lines.
// Docs checked 27 Dec 2026:
//   https://docs.sarvam.ai/api-reference/text/translate-text
// Endpoint: POST https://api.sarvam.ai/translate
// Auth header: api-subscription-key
// Model: mayura:v1 — Marathi (mr-IN) → Hindi (hi-IN), formal mode.
// Verified live: mayura:v1 handled "रामू काका" and Marathi bargaining lines best;
// sarvam-translate:v1 changed the name/gender, and mayura's colloquial modes
// mixed English into Hindi. native numerals keep prices in Devanagari digits.
// ─────────────────────────────────────────────────────────────────────────────

const SARVAM_TRANSLATE_URL = "https://api.sarvam.ai/translate";
const TRANSLATE_TIMEOUT_MS = 15_000;

export const TRANSLATE_MODEL = "mayura:v1";
export const TRANSLATE_SOURCE = "mr-IN";
export const TRANSLATE_TARGET = "hi-IN";
export const TRANSLATE_MODE = "formal";

/**
 * A translation failure we deliberately show to the user.
 * Same shape as TtsError so routes can handle it the same way.
 */
export class TranslationError extends Error {
  constructor({ code, message, hint = null, status = 502, upstreamStatus = null, requestId = null }) {
    super(message);
    this.name = "TranslationError";
    this.code = code;
    this.hint = hint;
    this.status = status;
    this.upstreamStatus = upstreamStatus;
    this.requestId = requestId;
  }
}

/**
 * Translates one short Marathi string into Hindi with Sarvam's Translate API.
 *
 * @param {{
 *   input: string,
 *   sourceLanguage?: string,
 *   targetLanguage?: string,
 *   model?: string,
 *   apiKey?: string,
 * }} options
 * @returns {Promise<{ translatedText: string, sourceLanguageCode: string | null, requestId: string | null }>}
 */
export async function translateText({
  input,
  sourceLanguage = TRANSLATE_SOURCE,
  targetLanguage = TRANSLATE_TARGET,
  model = TRANSLATE_MODEL,
  apiKey,
}) {
  if (!apiKey) {
    throw new TranslationError({
      code: "TRANSLATE_NOT_CONFIGURED",
      status: 500,
      message: "The Sarvam API key is missing on the server.",
      hint: "Open server/.env, paste your key after SARVAM_API_KEY=, then restart the server.",
    });
  }

  const cleanInput = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  if (!cleanInput) {
    throw new TranslationError({
      code: "TRANSLATE_EMPTY_INPUT",
      status: 400,
      message: "There was no text to translate.",
      hint: "Try again with a short sentence.",
    });
  }

  const startedAt = Date.now();
  let response;

  try {
    response = await fetch(SARVAM_TRANSLATE_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        input: cleanInput,
        source_language_code: sourceLanguage,
        target_language_code: targetLanguage,
        model,
        mode: TRANSLATE_MODE,
        numerals_format: "native",
      }),
      signal: AbortSignal.timeout(TRANSLATE_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new TranslationError({
      code: timedOut ? "TRANSLATE_TIMEOUT" : "TRANSLATE_UNREACHABLE",
      status: timedOut ? 504 : 502,
      message: timedOut
        ? "Sarvam took too long to translate."
        : "Could not reach Sarvam AI from the server.",
      hint: timedOut
        ? "Ask for the hint again."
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
    const requestId =
      upstream?.request_id ??
      data?.request_id ??
      response.headers.get("x-sarvam-request-id") ??
      response.headers.get("x-request-id") ??
      null;
    const upstreamMessage = typeof upstream?.message === "string" ? upstream.message : "";

    console.error(
      `[TRANSLATE] Sarvam error ${upstreamStatus}${requestId ? ` (request_id ${requestId})` : ""}: ${
        upstreamMessage || rawBody.slice(0, 300) || "(empty body)"
      }`,
    );

    if (upstreamStatus === 401 || upstreamStatus === 403) {
      throw new TranslationError({
        code: "TRANSLATE_AUTH_FAILED",
        upstreamStatus,
        requestId,
        message: "Sarvam rejected the API key on the server.",
        hint: "Check that SARVAM_API_KEY in server/.env is the full, current key from dashboard.sarvam.ai, then restart the server.",
      });
    }

    if (upstreamStatus === 402) {
      throw new TranslationError({
        code: "TRANSLATE_NO_CREDITS",
        upstreamStatus,
        requestId,
        message: "The Sarvam account has no credits left.",
        hint: "Check your balance in the Sarvam dashboard.",
      });
    }

    if (upstreamStatus === 429) {
      throw new TranslationError({
        code: "TRANSLATE_RATE_LIMITED",
        status: 429,
        upstreamStatus,
        requestId,
        message: "Sarvam is rate-limiting translation right now.",
        hint: "Wait a moment, then ask for the hint again.",
      });
    }

    if (upstreamStatus === 404) {
      throw new TranslationError({
        code: "TRANSLATE_MODEL_NOT_FOUND",
        upstreamStatus,
        requestId,
        message: "Sarvam could not find the translation model.",
        hint: `Check the model ID (${model}) in server/src/sarvam.js against Sarvam's current models list, then restart the server.`,
      });
    }

    if (upstreamStatus === 400 || upstreamStatus === 422) {
      throw new TranslationError({
        code: "TRANSLATE_BAD_REQUEST",
        upstreamStatus,
        requestId,
        message: "Sarvam could not translate that line.",
        hint: upstreamMessage ? `Sarvam said: ${upstreamMessage}` : "Try again with a shorter line.",
      });
    }

    if (upstreamStatus === 502 || upstreamStatus === 503) {
      throw new TranslationError({
        code: "TRANSLATE_OVERLOADED",
        status: 503,
        upstreamStatus,
        requestId,
        message: "Sarvam's translation service is busy right now.",
        hint: "Wait a moment, then ask for the hint again.",
      });
    }

    throw new TranslationError({
      code: "TRANSLATE_UPSTREAM_ERROR",
      upstreamStatus,
      requestId,
      message: "Sarvam could not translate right now.",
      hint: `Sarvam responded with status ${upstreamStatus}. Please try again in a moment.`,
    });
  }

  const requestId =
    (typeof data?.request_id === "string" && data.request_id) ||
    response.headers.get("x-sarvam-request-id") ||
    response.headers.get("x-request-id") ||
    null;
  const translatedText =
    typeof data?.translated_text === "string" ? data.translated_text.replace(/\s+/g, " ").trim() : "";

  if (!translatedText) {
    console.error(
      `[TRANSLATE] Sarvam returned empty text${requestId ? ` (request_id ${requestId})` : ""}: ${
        rawBody.slice(0, 300) || "(empty body)"
      }`,
    );
    throw new TranslationError({
      code: "TRANSLATE_EMPTY_RESPONSE",
      requestId,
      message: "Sarvam replied without a translation.",
      hint: "Please try again.",
    });
  }

  // Log only metadata — never the text being translated or the API key.
  console.log(
    `[TRANSLATE] 200 · ${Date.now() - startedAt}ms · ${model} · ${sourceLanguage}→${targetLanguage} · request_id=${
      requestId ?? "n/a"
    }`,
  );

  return {
    translatedText,
    sourceLanguageCode: typeof data?.source_language_code === "string" ? data.source_language_code : null,
    requestId,
  };
}
