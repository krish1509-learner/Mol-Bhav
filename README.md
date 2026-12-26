# Mol-Bhav (मोल-भाव)

**Learn an Indian language by bargaining for it.** Mol-Bhav is a voice game where you haggle aloud with an AI shopkeeper who has a personality and a secret lowest price. Better, politer and more fluent bargaining gets you a better deal.

Built for the **Sarvam Year-End Hackathon 2026** (Track: Learn a New Skill).

- **Language pair:** Hindi speaker practising Marathi (`mr-IN`)
- **Scenes in the PRD:** vegetable vendor and auto driver
- **Current milestone:** Milestones 1–3 complete — real Sarvam TTS + the AI shopkeeper conversation engine, verified live

---

## What works right now

> **Verified live on 26 December 2026 (Milestone 3):** a full 8-turn bargain was played through the UI in Marathi, Hindi and Hinglish. Each line went UI → Express → Sarvam `sarvam-105b-conversations` (one call to label the turn, code rules in between, one call to write the reply), came back in roughly 0.3–0.6 s with a Hindi gloss, and was auto-spoken by `bulbul:v4-flash` as real WAV audio. The 8-turn cap, new round, voice switch, backend-offline, send-failure and voice-failure paths were also exercised live.
>
> Earlier, Milestone 2 verified the opening line through the same UI: HTTP 200 in ~0.9 s, 24 kHz mono WAV, ~4 s long, playing on desktop and mobile.

- A polished, mobile-friendly **conversation screen** with Ramu Kaka (रामू काका) at his vegetable stall (श्री राम भाजी मंडई).
- **You type, Ramu Kaka answers:** type in Marathi, Hindi, Hinglish or romanized letters. `Enter` sends, `Shift + Enter` adds a new line (500-character limit).
- **Three starter lines** before your first turn (tap to fill the input, read the Hindi meaning, then press Send).
- Every shopkeeper bubble shows **Marathi first** (large) and a **Hindi meaning** underneath.
- **AI shopkeeper with memory:** the Sarvam chat model (`sarvam-105b-conversations`) labels each player turn (intent, offer, politeness, reason, walk-away) and writes Ramu Kaka’s short Marathi reply using earlier turns for context.
- **Prices are controlled by code, never the model.** `server/src/bargaining.js` holds the rules. In Milestone 3 its policy is a safe **HOLD** stub: the ask stays at **₹40/kg** and no deal is accepted. Milestone 5 replaces the stub with the full bargaining engine.
- **Per-message voice notes** spoken by **Sarvam Bulbul v4 Flash**: tap play on any line to record it once and play it; new replies record and auto-play automatically; pause/resume, waveform progress and seek all work. Switching the voice clears recorded replies so you can replay them in a new voice.
- **Stall ledger panel:** today’s item and code-set ask price, an 8-step round tracker, the four Marathi voices, a New round button, and a plain-language guardrail note.
- **A round always ends by the 8th player turn** (`status: "finished"`, `endReason: "turn_limit"`): the composer is replaced by a Round complete card and you start a New round. (Deal and walk-away endings arrive with the Milestone 5 rules.)
- **Friendly error recovery everywhere:** a failed send shows an error banner, **restores your line into the input** and offers Try again; a failed voice note shows an inline error and tap play retries; a failed startup shows a Retry card. A busy conversation returns `409` instead of mixing turns.
- **Conversations live in server memory** (1-hour expiry, max 200 rounds). Restarting the server clears them; the UI handles an expired round by offering a New round.
- The Sarvam API key lives only in `server/.env`; it is never sent to the browser, logged, or committed.

**Not built yet (coming in later milestones):** voice input with speech-to-text (the “Voice input · Milestone 4” note in the composer is a placeholder, not a working mic), the full rule-based bargaining engine (price drops, hidden floor, deal/walk-away), hints, scorecard, and the auto-driver scene.

---

## Project structure

```text
Mol-Bhav/
├── package.json              # Root scripts + npm workspaces
├── client/                   # React + Vite + Tailwind CSS v4 frontend
│   ├── index.html            # Loads fonts + mounts React
│   ├── public/favicon.svg
│   ├── vite.config.js        # Dev proxy: /api → http://localhost:8787
│   └── src/
│       ├── main.jsx
│       ├── App.jsx           # Conversation screen + stall ledger + voice playback engine
│       ├── index.css         # Tailwind import, theme tokens, animations
│       └── components/
│           ├── Icons.jsx     # Small inline SVG icons
│           └── VoiceNote.jsx # One voice-note bar inside a shopkeeper bubble
├── server/                   # Node.js + Express backend
│   ├── .env                  # YOUR real key (gitignored)
│   ├── .env.example          # Safe template to copy
│   └── src/
│       ├── index.js          # Express routes, validation, static hosting
│       ├── sarvam.js         # Sarvam TTS + Chat calls + friendly error mapping
│       ├── bargaining.js     # Scene config + code-owned price rules (Milestone 3: HOLD stub)
│       └── conversation.js   # In-memory rounds, prompts, output checks, retries, fallback
```

---

## Prerequisites

- **Node.js 22 or newer** (built and tested on Node 26). Check with `node --version`.
- **npm** (comes with Node). Check with `npm --version`.
- A **Sarvam AI API key** from [dashboard.sarvam.ai](https://dashboard.sarvam.ai).

---

## Setup (first time)

Open Terminal, go to the project folder, and run:

```bash
cd ~/Desktop/Mol-Bhav
npm install
```

`npm install` installs packages for the root, `client/`, and `server/` together (npm workspaces).

Then open **`server/.env`** in VS Code and paste your key after the `=` sign:

```env
SARVAM_API_KEY=your_real_key_here
PORT=8787
```

Save the file. Do **not** commit `server/.env` — it is already in `.gitignore`.

### Run the app (development)

```bash
npm run dev
```

This starts two processes:

| Process | Address | What it does |
| --- | --- | --- |
| Express backend | http://localhost:8787 | Calls Sarvam, runs conversation state and price rules, keeps the API key |
| Vite frontend | http://localhost:5173 | Serves the React UI and proxies `/api` to the backend |

Open **http://localhost:5173** in your browser. You should see Ramu Kaka’s stall opening for the day.

> To start a fresh bargain, press **New round** in the stall ledger. Rounds are capped at 8 player turns.

### Run the app (single-server production mode)

```bash
npm run build
npm start
```

Now Express serves both the API and the built frontend at **http://localhost:8787**.

---

## How the AI shopkeeper works (Milestone 3)

Each player turn makes **two** calls to the same Sarvam chat model, with fixed JavaScript rules in between:

```text
Browser (React)                    Express server                         Sarvam AI
     |                                   |                                    |
     | POST /api/conversation/:id/messages                                    |
     | { text } -----------------------> | 1. Label the turn ---------------> | sarvam-105b-conversations
     |                                   |    <-- { intent, offer_inr, ... }  |
     |                                   | 2. bargaining.js (code rules)      |
     |                                   |    HOLD at ₹40/kg in Milestone 3   |
     |                                   | 3. Write the reply ---------------> | sarvam-105b-conversations
     |                                   |    uses ONLY the code-allowed price|
     |                                   |    <-- { reply_marathi, reply_hindi }
     |                                   |    validate -> retry once -> safe fallback
     | <-- { conversation, reply } ------ |                                    |
     |                                   |                                    |
     | POST /api/tts { text, speaker } -> | Sarvam Bulbul v4 Flash returns WAV |
     | auto-play in <audio>              |                                    |
```

1. **Label the turn (no prices decided).** The model receives only the player’s line (plus a fixed instruction) and must return strict JSON labels: `intent` (`bargain / greeting / question / walk_away / other`), `offer_inr` (per-kg integer, or `null`; totals for several kilos are divided; Devanagari digits like `३०` become `30`), `politeness` (`polite / neutral / rude`), `has_reason`, and `is_walk_away`.
2. **Apply code rules.** `server/src/bargaining.js` takes the labels and decides what Ramu Kaka may charge or accept. In Milestone 3 it returns `action: "hold"` and keeps `askPrice` at `startAsk` (₹40) — no offers are accepted. The model never chooses a price.
3. **Write the reply (using only the code-chosen price).** The reply call gets conversation history, the turn labels and an authoritative `SERVER STATE` block: current ask ₹40, `HOLD`, and the only allowed digits (₹40 plus the player’s own offer if one was named and differs). It returns strict JSON `{ "reply_marathi": "...", "reply_hindi": "..." }` — 1–2 short, natural Marathi sentences and a faithful Hindi gloss.

**Safety net around model output** (`server/src/conversation.js`):

- Requests ask for JSON Schema output through `response_format: { type: "json_schema", json_schema: { name, strict: true, schema } }`.
- A reply is rejected if it is empty, too long, mentions a **deal** word (`मंजूर / मंजुर / सौदा पक्का / देऊन टाक / विकले / deal / sold`), or contains **any digit not in the allowed price set** (ASCII or Devanagari). If no price was allowed, a stray year or quantity like “३० वर्षे” written as digits is rejected too — the prompt asks for words such as “तीस वर्षे”.
- Invalid output gets **one retry** with a short correction note. If both attempts fail, a deterministic code-written Marathi + Hindi fallback line at ₹40 is used, so a round never breaks.
- Real Sarvam failures (missing key, bad key, no credits, rate limit, timeout, overload) are not hidden: the route returns a friendly error, and the UI restores the player’s line for retry.

**Chat API details (checked against Sarvam’s official docs on 26 December 2026):**

- **Endpoint:** `POST https://api.sarvam.ai/v2/chat/completions` (OpenAI-compatible)
- **Auth header:** `api-subscription-key`
- **Model:** `sarvam-105b-conversations` — 32K context, tuned for real-time dialogue and voice agents, reasoning off by default
- **Sampling set explicitly on every call:** label call `temperature: 0.1`, `max_tokens: 500`; reply call `temperature: 0.6`, `max_tokens: 900`. `max_tokens` is always sent because V2 otherwise lets generation run to the context limit.
- **Structured output:** strict `json_schema` works on this model; the server still strips code fences/extracts `{...}`, validates, retries once, then falls back.

**Conversation state (in memory):**

- A round stores its opening line, messages, model history, `turnNumber`, `status` (`active` | `finished`), `endReason` (`null` | `turn_limit` in Milestone 3), and a `busy` flag so a second send while Ramu Kaka is answering gets `409 CONVERSATION_BUSY`.
- The opening line is fixed code text: **“नमस्कार! आज टोमॅटो एकदम ताजे आहेत. तुम्हाला काय पाहिजे?”** with Hindi **“नमस्ते! आज टमाटर एकदम ताज़े हैं। आपको क्या चाहिए?”**
- On the 8th player turn the server still holds the price, then marks the round `finished` with `endReason: "turn_limit"`. Any further send gets `409 ROUND_OVER`.

---

## How the Text-to-Speech flow works

```text
Browser (React)                Express server                  Sarvam AI
     |                              |                              |
     |  POST /api/tts               |                              |
     |  { text, speaker }  -------> |  POST /text-to-speech        |
     |                              |  header: api-subscription-key|
     |                              |  model: bulbul:v4-flash  --> |
     |                              |  language_code: mr-IN        |
     |                              |                              |
     |                              |  <-- { audios: [base64 WAV] }|
     |  <-- audio/wav bytes ------- |  decode base64               |
     |  play in <audio>             |                              |
```

Sarvam TTS details (verified against the official docs on 26 December 2026):

- **Endpoint:** `POST https://api.sarvam.ai/text-to-speech`
- **Auth header:** `api-subscription-key`
- **Model:** `bulbul:v4-flash`
- **Language:** `mr-IN` (Marathi is supported by both v3 and v4 Flash)
- **Voices (Marathi personas):** `nilesh_mr_conversation` (Nilesh, conversational — default), `mukul_mr_stories` (Mukul, storyteller), `ishita_mr_conversational` (Ishita, conversational), `neha_mr_narration` (Neha, narrator)
- **Request extras:** `speech_sample_rate: 24000`, `output_audio_codec: "wav"`, `enable_preprocessing: true`
- **Response:** JSON with base64-encoded audio in `audios[0]`; the server decodes it and sends raw WAV bytes to the browser.

In the UI, each shopkeeper message has its own `VoiceNote`. Playback uses one shared `<audio>` element; only one voice clip records or plays at a time, recorded clips are cached as blob URLs per message, and changing the voice clears them. Starting a new round or leaving the page cancels recordings and revokes blob URLs.

---

## Backend API

`GET /api/health`

```json
{
  "ok": true,
  "ttsConfigured": true,
  "chatConfigured": true,
  "model": "bulbul:v4-flash",
  "chatModel": "sarvam-105b-conversations"
}
```

`POST /api/tts`

```json
{
  "text": "नमस्कार! आज टोमॅटो एकदम ताजे आहेत. तुम्हाला काय पाहिजे?",
  "speaker": "nilesh_mr_conversation"
}
```

- `speaker` is optional (defaults to `nilesh_mr_conversation`).
- **Success:** `200`, `Content-Type: audio/wav`, body is the WAV file, header `X-Sarvam-Request-Id`.
- **Failure:** JSON `{ "error": { "code", "message", "hint" } }` with a matching HTTP status.

`POST /api/conversation`

- Starts a new round. No body needed (`{}` is fine).
- **Success:** `201` with `{ "conversation": { id, scene, askPrice, turnNumber, maxTurns, status, endReason, messages } }`. The first message is Ramu Kaka’s opening line.

`GET /api/conversation/:id`

- Returns `{ "conversation": … }` for a live round, or `404 CONVERSATION_NOT_FOUND` if it expired (or the server restarted).

`POST /api/conversation/:id/messages`

```json
{ "text": "भाव थोडा कमी करा, काका." }
```

- **Success:** `200` with `{ "conversation": …, "reply": { id, role: "shopkeeper", marathi, hindi, createdAt, autoPlay: true } }`.
- **Common failures** (always `{ "error": { "code", "message", "hint" } }`):
  - `400 INVALID_MESSAGE` / `400 MESSAGE_TOO_LONG` (up to 500 characters)
  - `404 CONVERSATION_NOT_FOUND`
  - `409 ROUND_OVER` / `409 CONVERSATION_BUSY`
  - Chat upstream codes such as `CHAT_AUTH_FAILED`, `CHAT_NO_CREDITS`, `CHAT_RATE_LIMITED`, `CHAT_OVERLOADED`, `CHAT_TIMEOUT`, `CHAT_UNREACHABLE`, `CHAT_EMPTY_RESPONSE`, `CHAT_NOT_CONFIGURED`

You can test the backend directly (optional):

```bash
# 1. Health
curl http://localhost:8787/api/health

# 2. Start a round and copy the id from the response
curl -s -X POST http://localhost:8787/api/conversation \
  -H "Content-Type: application/json" -d '{}'

# 3. Send a player line (replace YOUR_ROUND_ID)
curl -s -X POST http://localhost:8787/api/conversation/YOUR_ROUND_ID/messages \
  -H "Content-Type: application/json" \
  -d '{"text":"भाव थोडा कमी करा, काका."}'

# 4. Text-to-speech
curl -X POST http://localhost:8787/api/tts \
  -H "Content-Type: application/json" \
  -d '{"text":"नमस्कार! आज टोमॅटो एकदम ताजे आहेत."}' \
  --output test-audio.wav
open test-audio.wav
```

---

## Scripts

Run these from the project root (`~/Desktop/Mol-Bhav`):

| Command | What it does |
| --- | --- |
| `npm run dev` | Start backend + frontend together (development) |
| `npm run dev:server` | Start only the Express backend on port 8787 |
| `npm run dev:client` | Start only the Vite frontend on port 5173 |
| `npm run build` | Build the production frontend into `client/dist` |
| `npm start` | Serve API + built frontend from Express on port 8787 |

---

## Troubleshooting

| What you see | Likely cause | Fix |
| --- | --- | --- |
| "The Sarvam API key is missing on the server." | `SARVAM_API_KEY` is empty or the server was started before you saved `.env` | Save `server/.env`, stop the terminal (`Ctrl + C`), run `npm run dev` again |
| "Sarvam rejected the API key on the server." | Wrong/incomplete key, or extra spaces/quotes | Copy the key again from dashboard.sarvam.ai into `server/.env` with no quotes, restart |
| "The Sarvam account has no credits left." | Zero credits on the Sarvam account | Check balance in the Sarvam dashboard |
| "Sarvam is rate-limiting requests right now." | Too many requests in a short time | Wait a few seconds and press Try again / play |
| "Sarvam's chat model is busy right now." / "Sarvam's voice service is busy right now." | Sarvam returned 502/503 for a moment | Wait a moment and press Try again (the line is restored) or play on the voice note |
| "That round has expired or does not exist." / "This round is already over." | Server restarted (in-memory rounds cleared) or the 8 turns are used | Press **New round** |
| "Ramu Kaka is still answering your last line." | A second send arrived while the first was still running | Wait for the reply and send again |
| "Ramu Kaka’s reply came back empty." / "Sarvam replied without any text." | Rare empty upstream response | Press Try again; check the server terminal if it repeats |
| "Could not reach the Mol-Bhav server." | Backend is not running | Run `npm run dev` in the project folder |
| Terminal says `EADDRINUSE` | Another process is using port 8787 or 5173 | Close the other terminal running the app, then retry |
| Devanagari text shows as boxes | Fonts blocked or offline | The UI falls back to system fonts; connect to the internet or use a system with Devanagari fonts |

When something fails, read the **server terminal** first: each chat and TTS failure is logged with its HTTP status and `request_id` (never the API key or conversation text). The browser’s DevTools **Network** tab also shows every `/api/*` response and any `X-Sarvam-Request-Id` header.

---

## Sarvam docs used

- Chat Completions overview: https://docs.sarvam.ai/api/token-factory/chat-completions
- Chat Completions V2 reference: https://docs.sarvam.ai/api-reference/chat/chat-completions-v2
- `sarvam-105b` model notes: https://docs.sarvam.ai/api/token-factory/models/sarvam-105b
- Text-to-Speech API reference: https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
- Bulbul v4 Flash best practices: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/best-practices
- Voices guide: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices
- Notes for coding agents: https://docs.sarvam.ai/api/developer-tools/build-with-ai

Still to be wired in later milestones (verify the current endpoint/model names again before integrating):

- **Speech-to-text (Milestone 4):** Saaras for hearing the player, including mixed Hindi–Marathi speech.
- **Translation / meaning support (Milestone 6):** for hints and meanings if the chat gloss is not enough.

---

## Roadmap (from the PRD)

- [x] Milestone 1 — Environment setup, frontend + backend skeleton
- [x] Milestone 2 — Sarvam Bulbul v4 Flash TTS working end to end (verified with live Marathi audio)
- [x] Milestone 3 — Conversation engine with Sarvam chat model (AI shopkeeper, history, Hindi gloss, per-reply voice, 8-turn cap, verified live)
- [ ] Milestone 4 — Voice input (Sarvam speech-to-text, transcript, retry)
- [ ] Milestone 5 — Rule-based bargaining engine (prices, hidden floor, deal / walk-away in code)
- [ ] Milestone 6 — Hints and learning support
- [ ] Milestone 7 — Scorecard (60% price, 20% politeness, 20% target-language turns) + three better phrases
- [ ] Milestone 8 — Auto-driver scene, mobile QA, deployment, demo, README polish

PRD success targets: 5 test players each finish a round; median reply under 4 seconds; at least 4 of 5 would play again.
