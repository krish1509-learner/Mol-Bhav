# Mol-Bhav (मोल-भाव)

**Learn an Indian language by bargaining for it.** Mol-Bhav is a voice game where you haggle aloud with an AI shopkeeper who has a personality and a secret lowest price. Better, politer and more fluent bargaining gets you a better deal.

Built for the **Sarvam Year-End Hackathon 2026** (Track: Learn a New Skill).

- **Language pair:** Hindi speaker practising Marathi (`mr-IN`)
- **Scenes:** vegetable stall (रामू काका) and auto driver (संतोष भाऊ) — both live and testable
- **Current milestone:** Milestone 8 code-complete — auto-driver scene + header scene picker, final mobile QA, production single-server mode verified, Render Blueprint, 5-player test kit and demo plan, README polish. **Human-only steps still open:** rotate the Sarvam key, deploy publicly over HTTPS, run the 5-player sessions, record the demo (see [Deploy (public HTTPS)](#deploy-public-https) and [`docs/`](docs/))

---

## What works right now

> **Verified live on 28 December 2026 (Milestone 8):** the auto-driver scene went through the same live pipeline as the vegetable stall. `POST /api/conversation` with `{ "scene": "auto-driver" }` opened **संतोष भाऊ** at शिवाजी नगर ऑटो स्टँड with a **₹120** opening fare to Deccan; invalid scene ids returned `400 INVALID_SCENE`; omitting `scene` still opens the vegetable stall. A live polite line with a reason (*“रोज जाणं खरं आहे, पेट्रोलचे दर वाढलेत ना…”*) dropped the fare **₹120 → ₹104** in the UI with a real Marathi reply and voice note; the auto hints returned **Ask lower politely / Make a firm offer / Close at his fare** with Hindi meanings, and the close-now hint (*“संतोष भाऊ, मला ₹१०४ रुपये ट्रिपला मान्य आहे. चला, निघा.”*) closed a deal at **₹104/trip** — **₹16 below** the opening fare. The auto scorecard scored **64/100** (price 24/60, politeness 20/20, Marathi turns 20/20), showed three auto phrases and Replay kept the auto scene at a fresh ₹120. The **M8 live API suite passed 145/145** and the **M8 browser suite passed 212/212** (mocked scene switching, loading cards, dynamic copy, hint rotation, scorecard/Replay, mobile 390/360/320 px with zero overflow, plus the live auto-driver browser run). A production-mode smoke against the built bundle served by Express passed **12/12** (desktop + mobile 390, scene switch, scene heading with both shopkeeper names, 32/40 px picker tap targets, no console errors). Regressions: M5 UI **101/101**, M6 UI **201/201**, M7 UI **128/128**, M3 UI clean. The M4 UI rerun passed **183/187**; all app/mic/review/error checks passed, and the 4 misses were live `saaras:v4` variations on the fixed fixture clips (the 29 s clip came back 408 characters instead of over 500, so the trim path was not triggered; the Marathi `पैंतीस` clip came back detected as Hindi, though the `PRICE HEARD ₹35` chip still appeared). After keyterms removal, the Hindi fixture clips were detected `hi-IN` again. One real UI bug was found and fixed after the scene refactor: the active shopkeeper’s name had dropped from the heading, message labels and thinking bubble; it now shows `Ramu Kaka · रामू काका` or `Santosh Bhau · संतोष भाऊ` in the heading and matching names on messages. STT `keyterms` added for scene words were also **removed** after a live check showed they biased Hindi clips to `mr-IN`; see [speech-to-text notes](#how-the-voice-input-flow-works-milestone-4).
>
> **Verified live on 28 December 2026 (Milestone 7 + live “deal done” fix):** saying **“चला, सौदा पक्का!”** in Marathi after a polite ₹4 drop now closes the deal at the **current ask (₹36/kg)** instead of lowering the ask again: the reply confirmed “छान! मग हा सौदा पक्का, टोमॅटो ₹36 किलोने…” and the round ended with `endReason: "deal"`. A live Hinglish “Deal done, kaka. I'll take it.” closed at the ₹40 opening ask on turn 1. Saying “तीस रुपये किलो, सौदा पक्का!” (a lower offer with a deal phrase) did **not** accept ₹36 — it countered at ₹34, and a later “सौदा पक्का” closed at ₹34. The scorecard was checked live for all three endings: a 2-turn Marathi deal at ₹36 scored **60/100** (price 20/60, politeness 20/20, Marathi turns 20/20); a 3-turn mixed-language deal at ₹34 scored **60/100** (30 + 17 + 13); an English deal at ₹40 scored **20/100** (0 + 20 + 0); a walk-away at a ₹37 last ask scored **40/100** (0 + 20 + 20); and an 8-turn round that ended at the visible ₹28 ask scored **22/100** (0 + 14 + 8 for 3 Marathi turns of 8). Every finished round showed the price result, the 60/20/20 breakdown, a Hindi summary and **three better phrases** (Marathi + Hindi + tip) whose closing line quoted only the agreed deal price or Ramu Kaka’s visible final ask; **Replay round** started a fresh ₹40 / 0-of-8 round with no scorecard, and active rounds return `scorecard: null`. The M7 API suite passed **202/202** checks and the M7 browser suite passed **128/128** (including mobile 390/320 px, mocked walk-away, turn-limit and legacy no-scorecard fixtures); regressions passed: M6 API **152/152**, M6 UI **201/201**, M5 API **80/80**, M5 UI **101/101**, M4 UI **187/187**, M3 API/UI clean; 24 live responses were swept for `floorPrice`/“floor” and keys with zero leaks.
>
> **Verified live on 27 December 2026 (Milestone 6):** the **Hint** button in the composer fetched a state-aware Marathi line with its Hindi meaning from `POST https://api.sarvam.ai/translate` (`mayura:v1`, `mr-IN` → `hi-IN`, formal, native numerals) in about 1.2–1.4 s on a fresh line and 2 ms from cache on repeats. Opening hints cycled **Ask lower politely → Make a firm offer (₹३६) → Close at his ask (₹४०) → wrap to #1**; starters hid while a hint was open and came back on dismiss; **Use this line** filled the text box with the hint without sending it. Sending that line live dropped the ask **₹40 → ₹36** and the next hints followed the new state: firm offer **₹३२**, close at **₹३६**, never exposing `floorPrice` or naming the floor. A second server with an invalid API key still returned **200** with curated Hindi meanings for all three hint variants; after a deal a hint returned `409 ROUND_OVER`, unknown rounds `404`, invalid indexes `400` and busy rounds `409`. The UI suites covered loading, retry after a 500, network abort copy, `ROUND_OVER` syncing to the outcome card, `404` offering New round, stale-hint cancellation on send, and mobile layout at 390/360/320 px with no overflow. The M6 API suite passed **152/152** checks and the M6 browser suite **201/201**; the M5 API suite still passed **80/80**, the M5 browser suite **101/101**, the M4 browser suite **187/187**, and the M3 API/browser suites passed with no unexpected console or page errors.
>
> **Verified live on 27 December 2026 (Milestone 5):** the full rule-based bargaining engine was exercised through the API and browser. Live runs confirmed: a polite request to lower the price dropped the ask and a follow-up offer at that ask closed a **deal at ₹37/kg** (not the ₹40 opening ask); a polite offer with a reason (“बाहेर ३२ रुपये मिळतात…”) countered at **₹36** and a second offer closed at **₹36**; offering ₹40 or more closed at **₹40** (never over-charged); a rude lowball held at **₹40**; greeting and question turns held the ask; walking away ended the round immediately with **no deal**; eight lowball turns lowered the ask **₹40 → ₹36 → ₹32 → ₹28** and then held firm at the hidden **₹28 floor** to a `turn_limit` ending. The outcome-specific round-over cards (Deal agreed / You walked away / Round complete), ledger labels (Ramu Kaka’s ask / Deal agreed / Last ask / Final ask) and New round resets were checked at desktop and 390/360/320 px with no overflow. No response ever exposed `floorPrice`. The M5 API suite passed **80/80** checks, the M5 browser suite **101/101**, the M4 browser suite still passed **187/187**, and the M3 suites passed with lines adapted for the new endings.
>
> **Verified live on 26 December 2026 (Milestone 4):** holding the mic button in Chrome recorded a clip, sent it to `POST /api/stt` → Sarvam `saaras:v4`, and showed the transcript for review in ~0.3–0.7 s. Marathi, Hindi, Hinglish and mixed lines were transcribed; spoken amounts arrived as digits (e.g. पैंतीस → `35`, “तीस रुपये” → `30`) and appeared as a `PRICE HEARD` chip before sending. Speak again / Use this line, editing before send, keyboard (Space) hold, touch hold at 390/360/320 px, a 29-second auto-stop, silent/too-short clips, blocked mic permission, cancelled requests and injected 503/network failures were all exercised live.
>
> **Verified live on 26 December 2026 (Milestone 3):** a full 8-turn bargain was played through the UI in Marathi, Hindi and Hinglish. Each line went UI → Express → Sarvam `sarvam-105b-conversations` (one call to label the turn, code rules in between, one call to write the reply), came back in roughly 0.3–0.6 s with a Hindi gloss, and was auto-spoken by `bulbul:v4-flash` as real WAV audio. The 8-turn cap, new round, voice switch, backend-offline, send-failure and voice-failure paths were also exercised live.
>
> Earlier, Milestone 2 verified the opening line through the same UI: HTTP 200 in ~0.9 s, 24 kHz mono WAV, ~4 s long, playing on desktop and mobile.

- **Two scenes, one header picker (Milestone 8):** the page header shows the fixed language pair `हिंदी → मराठी` and a **Choose a scene** picker: **01 Vegetable stall** (रामू काका at श्री राम भाजी मंडई, tomatoes at **₹40/kg**, hidden floor ₹28) and **02 Auto driver** (संतोष भाऊ at शिवाजी नगर ऑटो स्टँड, Deccan trip at **₹120/trip**, hidden floor ₹80). The picker sits inline beside the language pill on larger screens and as a full-width second row on phones, with 40 px touch targets on mobile. Switching scenes clears the old round and voice clips immediately, shows a scene-specific loading card (“Opening Santosh Bhau’s stand…” / “Opening Ramu Kaka’s stall…”), and starts a fresh round in the chosen scene; the same code-owned bargaining rules run behind both. Scene labels, ledger (`Stall ledger` / `Auto stand ledger`), item card (`Tomatoes · 1 किलो (kg)` / `Auto ride · 1 ट्रिप (trip)`), starters, outcome cards and scorecard copy all follow the active scene; the original vegetable-stall wording is unchanged. **New round** and **Replay round** stay in the current scene.
- A polished, mobile-friendly **conversation screen** with the shopkeeper (रामू काका at his vegetable stall, or संतोष भाऊ at the auto stand).
- **Hold the mic button and bargain aloud:** press and hold the wide mic button (mouse, touch, or `Space` / `Enter` while it is focused), speak Marathi, Hindi or Hinglish, then let go. The shopkeeper’s audio pauses while you record so the mic hears only you, and recording auto-stops at 29 seconds.
- **Check before you send:** Sarvam `saaras:v4` transcribes the clip and puts the words in the text box — it never auto-sends. A review strip shows what was heard, the detected language (`MARATHI HEARD` / `HINDI HEARD`) and any spoken amount (e.g. `PRICE HEARD ₹30`) so misheard prices are caught early. Use **Speak again** to retake (it keeps any edits you made), or **Use this line** to confirm.
- **Friendly voice states and recovery:** waiting for mic permission, listening with a live timer, transcribing, too short, silent clip, blocked permission, cancelled recording/request, and server/upstream failures each show a clear message with Try again / Dismiss. You can always type instead.
- **You can still type, the shopkeeper still answers:** type in Marathi, Hindi, Hinglish or romanized letters. `Enter` sends, `Shift + Enter` adds a new line (500-character limit).
- **Three starter lines** before your first turn (tap to fill the input, read the Hindi meaning, then press Send).
- Every shopkeeper bubble shows **Marathi first** (large) and a **Hindi meaning** underneath.
- **AI shopkeeper with memory:** the Sarvam chat model (`sarvam-105b-conversations`) labels each player turn (intent, offer, politeness, reason, walk-away, whether they accepted the current ask, and whether the line is mainly Marathi/Hindi/mixed/other) and writes the active shopkeeper’s short Marathi reply using earlier turns for context and that scene’s persona (Ramu Kaka at the stall, Santosh Bhau in the auto).
- **Prices are controlled by code, never the model.** `server/src/bargaining.js` is the only place a price is chosen or changed; scene wording and per-scene numbers live in `server/src/scenes.js`. Ramu Kaka opens at **₹40/kg** (max drop ₹4 per turn, hidden floor ₹28/kg); Santosh Bhau opens at **₹120/trip** (max drop ₹16 per turn: ₹8 base + ₹4 polite + ₹4 reason, hidden floor ₹80/trip). Polite words and a good reason earn bigger price drops, rudeness earns none, and the ask never falls below the hidden floor (never sent to the browser or to the model).
- **Real bargaining endings:** offering the current ask (or more) closes the deal at the ask; agreeing to the current ask — including Marathi **“सौदा पक्का”**, “ठरले” or English “deal done” — with **no lower price named** also closes at the current ask, and the shopkeeper never keeps lowering the price after a deal. A lower offer alongside “सौदा पक्का” still negotiates. A walk-away ends with no deal, and the round stops on a **deal**, a **walk-away**, or the **8th player turn** — each with its own outcome card, ledger wording and scorecard.
- **Hints when you’re stuck:** a **Hint** button in the composer (next to “Not sure what to say? Get one line with its meaning.”) shows **one Marathi line** to say, its **Hindi meaning** with a `हिंदी` badge, and a short tip about why it works. Hints are **state-aware and scene-aware** — they follow the current ask price, turn number and active scene, offering up to three moves (ask lower politely, make a firm offer, close at his ask/fare) with **Another hint** cycling through them. **Use this line** fills the text box without sending; **Dismiss hint** closes the card. Hints never change the round and never reveal the hidden floor. If Sarvam Translate fails or its output fails validation, a code-written scene-specific Hindi meaning of the same line is shown.
- **Per-message voice notes** spoken by **Sarvam Bulbul v4 Flash**: tap play on any line to record it once and play it; new replies record and auto-play automatically; pause/resume, waveform progress and seek all work. Switching the voice clears recorded replies so you can replay them in a new voice.
- **Ledger panel:** `Stall ledger` or `Auto stand ledger` shows today’s item and the code-set ask price (labelled appropriately on a deal, walk-away or turn-limit ending), an 8-step round tracker, the four Marathi voices, a New round button, and a plain-language guardrail note naming the scene’s agent (`shopkeeper` / `driver`).
- **Outcome-specific round-over card:** after a deal it shows **“Deal agreed at ₹X/kg”** (auto: **“Deal agreed at ₹104/trip”**) and the saving below that scene’s opening price; after a walk-away it shows **“You walked away”** with the shopkeeper’s last ask; after 8 turns with no deal it shows **“Round complete”**. The composer is replaced by **New round** in every case.
- **Scorecard after every round (Milestones 7 & 8):** finished rounds show a deterministic score out of **100** — **60% price** (how far the agreed deal price is below that scene’s opening price: ₹40 → ₹28 for tomatoes, ₹120 → ₹80 for the trip; no deal earns 0), **20% politeness** (polite = full credit, neutral = half, rude = 0 across your turns) and **20% Marathi turns** (turns labelled mainly in Marathi). The card shows the price result (agreed ₹/kg or ₹/trip and savings, or “No deal” with the shopkeeper’s final ask), the three score bars with counts, a short Hindi summary, **three better phrases** in the scene’s voice (Marathi line + Hindi meaning + tip; the closing phrase repeats only the agreed price or the visible final ask) and a **Replay round** button that stays in the current scene. Scoring and phrases are fixed server code — never model output — and never reveal the hidden floor.
- **Friendly error recovery everywhere:** a failed send shows an error banner, **restores your line into the input** and offers Try again; a failed voice note shows an inline error and tap play retries; a failed startup shows a Retry card. A busy conversation returns `409` instead of mixing turns.
- **Conversations and messages live in Neon PostgreSQL** (1-hour idle expiry, max 200 rounds). A database-backed turn lease prevents concurrent serverless requests from mixing turns; expired rounds are removed on requests and new round creation.
- The Sarvam API key lives only in `server/.env` (and the host’s secret env in deployment); it is never sent to the browser, logged, or committed.

**Human-only steps still open after Milestone 8 code:** public HTTPS deployment (credentials not available in this environment), 5-player testing with real Hindi speakers, and recording the demo video. Step-by-step plans are in [`docs/player-test-kit.md`](docs/player-test-kit.md) and [`docs/demo-script.md`](docs/demo-script.md); this README marks those results as pending rather than estimating them.

---

## Project structure

```text
Mol-Bhav/
├── package.json              # Root scripts + npm workspaces
├── index.mjs                 # Vercel Express function entry point
├── vercel.json               # Vercel build configuration
├── render.yaml               # Optional Render Blueprint: one Node web service (API + built UI)
├── docs/
│   ├── player-test-kit.md    # 5-player test script, timing sheet and results table
│   └── demo-script.md        # 2:30–3:00 demo video shot list and checklist
├── client/                   # React + Vite + Tailwind CSS v4 frontend
│   ├── index.html            # Loads fonts + mounts React
│   ├── public/favicon.svg
│   ├── vite.config.js        # Dev proxy: /api → http://localhost:8787
│   └── src/
│       ├── main.jsx
│       ├── App.jsx           # Header scene picker + conversation screen + voice + hint card + ledger + scorecard + playback
│       ├── index.css         # Tailwind import, theme tokens, animations
│       ├── lib/
│       │   ├── api.js        # Shared fetch JSON helpers + friendly API error builder
│       │   └── scenes.js     # Client scene fallbacks, starters, copy helpers for both scenes
│       ├── hooks/
│       │   └── useVoiceInput.js # Hold-to-talk recording, silence check, POST /api/stt, review state
│       └── components/
│           ├── Icons.jsx     # Small inline SVG icons
│           ├── Scorecard.jsx # Scene-aware end-of-round scorecard: 60/20/20 breakdown, price result, three better phrases, Replay
│           ├── VoiceNote.jsx # One voice-note bar inside a shopkeeper bubble (scene-aware speaker labels)
│           └── VoicePanel.jsx # Recording / transcribing / review / error strip above the composer
├── server/                   # Node.js + Express backend
│   ├── .env                  # Local secrets (gitignored)
│   ├── .env.example          # Safe local environment template
│   ├── db/migrations/        # Versioned PostgreSQL schema migrations
│   ├── scripts/migrate.js   # Applies pending SQL migrations
│   └── src/
│       ├── app.js            # Express app and API routes, exported for Vercel
│       ├── index.js          # Local-only app.listen() entry point
│       ├── db.js             # Reused Neon serverless PostgreSQL pool
│       ├── conversationStore.js # Persistent conversation repository and turn locking
│       ├── sarvam.js         # Sarvam TTS + STT + Chat + Translate calls + friendly error mapping
│       ├── scenes.js         # Both scene definitions: words, prices (incl. hidden floor), prompts, hints, scorecard copy
│       ├── bargaining.js     # Code-owned bargaining rules (price drops, hidden floor, deal / walk-away / accepts_ask), scene-aware
│       ├── hints.js          # Scene-aware hint moves, Hindi meaning validation, fallback, translation cache
│       ├── scoring.js        # Deterministic 60/20/20 scorecard + three better phrases (never model output), scene-aware
│       └── conversation.js   # Scene-aware prompts, output checks, retries, fallback, hints and scorecard wiring
```

---

## Prerequisites

- **Node.js 22 or newer** (built and tested on Node 26). Check with `node --version`.
- **npm** (comes with Node). Check with `npm --version`.
- A **Neon PostgreSQL** database and its pooled connection string.
- A **Sarvam AI API key** from [dashboard.sarvam.ai](https://dashboard.sarvam.ai).

---

## Setup (first time)

Open Terminal, go to the project folder, and run:

```bash
cd ~/Desktop/Mol-Bhav
npm install
```

`npm install` installs packages for the root, `client/`, and `server/` together (npm workspaces).

Copy `server/.env.example` to `server/.env`, then set the local values:

```env
NODE_ENV=development
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DB?sslmode=require
SARVAM_API_KEY=your_sarvam_api_key_here
PORT=8787
```

The Neon CLI writes its environment variables to root `.env.local`. The server's
`dev`, `start`, and `migrate` scripts load both `server/.env` and that root file.
Use Neon's pooled `DATABASE_URL` for application traffic; migrations use
`DATABASE_URL_UNPOOLED` when available (and otherwise fall back to `DATABASE_URL`).
Apply the versioned schema:

```bash
npm run migrate -w server
```

Do **not** commit or deploy local `.env` files. `.gitignore` and `.vercelignore` exclude them; the checked-in `.env.example` contains placeholders only.

### Run the app (development)

```bash
npm run dev
```

This starts two processes:

| Process | Address | What it does |
| --- | --- | --- |
| Express backend | http://localhost:8787 | Calls Sarvam, stores conversations in Neon, runs price rules, keeps secrets server-side |
| Vite frontend | http://localhost:5173 | Serves the React UI and proxies `/api` to the backend |

Open **http://localhost:5173** in your browser. You should see Ramu Kaka’s stall opening for the day.

> To start a fresh bargain, press **New round** in the ledger, or tap **02 Auto driver** in the header to bargain with Santosh Bhau. Rounds are capped at 8 player turns.

### Run the app (single-server production mode)

```bash
npm run build
npm start
```

The build writes Vite assets to the root `public/` directory. Express serves the API and those assets locally at **http://localhost:8787**; Vercel serves `public/` as static assets separately from the Express function.

## Deploy (public HTTPS)

A public deployment uses Vercel for the React assets and one Express Node function for the API, with Neon PostgreSQL for conversation state:

1. Rotate the Sarvam API key first if it was previously exposed (see the security note at the end of this README).
2. Create a Neon database and provide its pooled connection string as the server-only `DATABASE_URL`.
3. Configure `DATABASE_URL` and `SARVAM_API_KEY` in the Vercel project's server environment variables. Vercel provides `NODE_ENV=production`; do not add either secret to client-prefixed variables.
4. Import the repository into Vercel or use its CLI when ready. The root `index.mjs` exports the Express app, `vercel.json` selects Vercel's Express framework, builds with `npm run build`, and includes `public/index.html` for SPA-route fallback. Vite outputs static assets to `public/`, which Vercel serves through its CDN. The single Express function handles `/api/*`; no duplicate functions or catch-all API rewrites are needed.
5. Apply the checked-in SQL migrations with `npm run migrate -w server` before serving traffic, then confirm `/api/health` returns `ok: true` and `databaseConfigured: true`.
6. Voice uploads up to Vercel's default 4.5 MB request limit work without extra settings; Express itself accepts up to 8 MB. For clips above 4.5 MB, Vercel currently requires Fluid Compute, Performance (4 GB) function memory on Pro or Enterprise, and `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1` for the target environment. Otherwise, Vercel rejects larger requests before Express receives them.
7. HTTPS is required for microphone access on non-localhost hosts. Vercel provides HTTPS.
8. **Render remains an alternative:** the included [`render.yaml`](render.yaml) is retained. Configure both `DATABASE_URL` and `SARVAM_API_KEY` as secrets in Render; it builds with `npm install && npm run build`, starts with `npm start`, and checks `/api/health`.

The requested Neon production branch is linked, and its Postgres policy was deployed (the branch already matched, so Neon reported no service changes). No Vercel project was linked and no Vercel deployment was performed. Hosting setup, deployment, 5-player testing (`docs/player-test-kit.md`) and demo recording remain manual steps.

---

## How the AI shopkeeper works (Milestones 3 & 5, plus the live deal fix)

Each player turn makes **two** calls to the same Sarvam chat model, with fixed JavaScript rules in between:

```text
Browser (React)                    Express server                         Sarvam AI
     |                                   |                                    |
     | POST /api/conversation/:id/messages                                    |
     | { text } -----------------------> | 1. Label the turn ---------------> | sarvam-105b-conversations
     |                                   |    <-- { intent, offer_inr, ... }  |
     |                                   | 2. bargaining.js (code rules)      |
     |                                   |    hold / counter / accept / walk-away
     |                                   | 3. Write the reply ---------------> | sarvam-105b-conversations
     |                                   |    uses ONLY the code-allowed price|
     |                                   |    <-- { reply_marathi, reply_hindi }
     |                                   |    validate -> retry once -> safe fallback
     | <-- { conversation, reply } ------ |                                    |
     |                                   |                                    |
     | POST /api/tts { text, speaker } -> | Sarvam Bulbul v4 Flash returns WAV |
     | auto-play in <audio>              |                                    |
```

1. **Label the turn (no prices decided).** The model receives only the player’s line, the current visible ask and a fixed instruction, and must return strict JSON labels: `intent` (`bargain / greeting / question / walk_away / other`), `offer_inr` (per-kg integer, or `null`; totals for several kilos are divided; Devanagari digits like `३०` become `30`), `politeness` (`polite / neutral / rude`), `has_reason`, `is_walk_away`, `accepts_ask`, and `language` (`marathi / hindi / mixed / other`). `accepts_ask` is true only when the player accepts the current ask or says the deal is done without asking for or naming a lower price; the prompt makes clear that any lower price forces it to false. `language` labels the turn as mainly Marathi (the target language), mainly Hindi, genuinely mixed/Hinglish, or other — shared market words like काका/भाव/रुपये do not by themselves make a line mixed.
2. **Apply code rules.** `server/src/bargaining.js` takes the labels and decides what Ramu Kaka may charge or accept. It returns `action` (`hold / counter / accept / walk_away`), the new `askPrice`, and — only on an accepted deal — `dealPrice`. The model never chooses a price, and the hidden floor price is never included in any response sent to the browser or to the model.
3. **Write the reply (using only the code-chosen price).** The reply call gets conversation history, the turn labels, the code decision and an authoritative `SERVER STATE` block. On an accepted deal it must confirm the agreed price; on a counter it must state the new ask; on a hold or walk-away it must not accept or promise a deal. It returns strict JSON `{ "reply_marathi": "...", "reply_hindi": "..." }` — 1–2 short, natural Marathi sentences and a faithful Hindi gloss.

### Bargaining rules (Milestone 5)

The scene starts at **₹40/kg**, has a hidden floor of **₹28/kg**, and lasts at most **8 player turns** (`server/src/bargaining.js`). For each player turn, in this exact order:

| Player’s turn (labels) | What the code does | Round |
| --- | --- | --- |
| Clearly refuses to buy or walks away (`is_walk_away` or `intent: "walk_away"`) | `walk_away` — ask unchanged, no deal (outranks acceptance) | **Ends** (`endReason: "walk_away"`) |
| Offers the current ask or more | `accept` at the **current ask** (never charges more than the ask) | **Ends** (`endReason: "deal"`, `dealPrice` = ask) |
| Accepts the current ask / says the deal is done (`accepts_ask: true`) with **no** offer or price named | `accept` at the **current ask** (never keeps lowering the price) | **Ends** (`endReason: "deal"`, `dealPrice` = ask) |
| Greeting, question or other non-bargaining line with no offer and no acceptance | `hold` — ask unchanged | Continues |
| Any other bargaining turn (bargain intent or an offer) | Computes a **concession** and a new ask = `max(28, ask − concession)` (never below floor, never higher). If the player’s offer meets the new ask, `accept` at the **player’s offer**; otherwise `counter` at the new ask, or `hold` if the ask did not move | Continues unless accepted |
| 8th player turn, no deal/walk-away | Rules apply as usual, then the round stops | **Ends** (`endReason: "turn_limit"`, no deal) |

A lower price named in the same message keeps the negotiation going: for example at a ₹36 ask, **“तीस रुपये किलो, सौदा पक्का!”** (₹30 + deal phrase) is labelled `accepts_ask: false`, gets a counter at ₹34, and only a later “सौदा पक्का” without a lower price closes at ₹34.

**Concession step (how much the ask drops on a bargaining turn):** rudeness earns **₹0**; otherwise **₹2** base, **+₹1** if `politeness: "polite"`, **+₹1** if `has_reason` is true, capped at **₹4**. So a rude lowball holds the price, a plain neutral offer drops it ₹2, and a polite line with a reason can drop it ₹4 — but never below the hidden floor.

- A **deal** freezes the price: `dealPrice` is saved, `askPrice` becomes that agreed price, `status` becomes `"finished"` and `endReason` is `"deal"`. Any further message gets `409 ROUND_OVER`.
- A **walk-away** leaves `dealPrice: null`, keeps the last ask as `askPrice` and ends the round immediately.
- A **turn-limit** ending (8 turns with no deal) also has `dealPrice: null`; no deal is accepted and `askPrice` is the final ask.
- The browser shows an outcome-specific round-over card, the scorecard, and updates the ledger label (`Ramu Kaka’s ask` while active; `Deal agreed`, `Last ask` or `Final ask` once finished); **New round** / **Replay round** starts fresh at ₹40.

#### Live Marathi “deal done” fix (28 December 2026)

- **What went wrong live:** when a friend said **“ठीक आहे काका, सौदा पक्का. तुमचा भाव मान्य आहे.”** at a ₹36 ask, the label schema had no acceptance flag — it returned `intent: "other", offer_inr: null`, so the rules held at ₹36 and Ramu Kaka refused to close the deal. The only way code could see agreement was an explicit offer ≥ the ask.
- **What changed:**
  - `LABEL_FORMAT` now requires `accepts_ask: boolean` (and `language`), the label prompt is built with the current visible ask, lists deal phrases such as “सौदा पक्का / सौदा झाला / ठरले / तुमचे भाव मान्य / deal done / I accept”, and forces `accepts_ask: false` whenever a lower price is asked for or named; `validateLabels` enforces the boolean/enum and the fallback labels include `accepts_ask: false`.
  - `applyPricePolicy` adds the rule **`accepts_ask && offer === null` → `accept` at the current ask**, checked after walk-away and explicit offers at/above the ask. A lower offer never takes this branch, so the ask still drops only through bargaining, and a walk-away still outranks acceptance.
  - The reply prompt for `accept` now explicitly allows deal words (e.g. “ठरले”, “सौदा पक्का”) and asks Ramu Kaka to confirm the code-chosen price; deal language stays forbidden for every non-accept decision, and reply digit checks still allow only the final deal price.
- **Verified live:** direct rule checks 12/12 (`fixed-deal-check`); live Hinglish “Deal done, kaka. I'll take it.” → deal at ₹40 on turn 1; live polite Marathi turn (₹40 → ₹36) followed by “चला, सौदा पक्का!” → deal at ₹36 on turn 2 with reply confirming ₹36; live “तीस रुपये किलो, सौदा पक्का!” at ₹36 → counter at ₹34 (not accepted), then “चला, सौदा पक्का!” → deal at ₹34; full M7 API 202/202 and UI 128/128 checks passed.

**Safety net around model output** (`server/src/conversation.js`):

- Requests ask for JSON Schema output through `response_format: { type: "json_schema", json_schema: { name, strict: true, schema } }`.
- Returned labels are validated strictly (intents, politeness, `language` enum, boolean `accepts_ask` / `is_walk_away` / `has_reason`, integer-or-null offer). Invalid labels get **one retry**, then a safe neutral fallback (`intent: "other"`, `accepts_ask: false`, `language: "other"`) so a turn still completes without inventing a deal or counting as Marathi.
- A reply is rejected if it is empty or too long, or if it contains **any digit not in the allowed price set** for that decision (ASCII or Devanagari):
  - `accept`: only the agreed `dealPrice`;
  - `counter` / `hold` / `walk_away`: the code’s ask price, plus the player’s own offer if one was named and differs.
  A stray year or quantity like “३० वर्षे” written as digits is rejected too — the prompt asks for words such as “तीस वर्षे”.
- Deal language (`मंजूर / मंजुर / सौदा पक्का / देऊन टाक / विकले / deal / sold`) is rejected unless code actually chose `accept` — the cast-iron guardrail against the model closing a sale on its own.
- Invalid output gets **one retry** with a short correction note. If both attempts fail, a deterministic code-written Marathi + Hindi fallback line is used for that decision: a deal at `dealPrice`, a walk-away goodbye, a counter at the new ask, or a hold at the ask (with a goodbye on turn 8), so a round never breaks.
- Real Sarvam failures (missing key, bad key, no credits, rate limit, timeout, overload) are not hidden: the route returns a friendly error, and the UI restores the player’s line for retry.

**Chat API details (checked against Sarvam’s official docs on 26 December 2026):**

- **Endpoint:** `POST https://api.sarvam.ai/v2/chat/completions` (OpenAI-compatible)
- **Auth header:** `api-subscription-key`
- **Model:** `sarvam-105b-conversations` — 32K context, tuned for real-time dialogue and voice agents, reasoning off by default
- **Sampling set explicitly on every call:** label call `temperature: 0.1`, `max_tokens: 500`; reply call `temperature: 0.6`, `max_tokens: 900`. `max_tokens` is always sent because V2 otherwise lets generation run to the context limit.
- **Structured output:** strict `json_schema` works on this model; the server still strips code fences/extracts `{...}`, validates, retries once, then falls back.

**Conversation state (PostgreSQL):**

- A round stores its scene, opening line, ordered messages, `askPrice`, `dealPrice`, `turnNumber`, `status` (`active` | `finished`), `endReason` (`null` | `deal` | `walk_away` | `turn_limit`), internal turn labels/decisions, and a database turn lease so a second send while the shopkeeper is answering gets `409 CONVERSATION_BUSY`. State survives function cold starts; `publicConversation()` derives the scorecard from the stored turns and visible prices.
- The opening line is fixed code text: **“नमस्कार! आज टोमॅटो एकदम ताजे आहेत. तुम्हाला काय पाहिजे?”** with Hindi **“नमस्ते! आज टमाटर एकदम ताज़े हैं। आपको क्या चाहिए?”**
- A round finishes on the turn where a deal is accepted, the player walks away, or the 8th player turn is completed. Any further send gets `409 ROUND_OVER`.

---

## How the two scenes work (Milestone 8)

The PRD’s two scenes are live in one app. The language pair stays fixed at **`हिंदी → मराठी`**; the scene picker in the page header chooses **01 Vegetable stall** or **02 Auto driver**. Each scene has its own words, numbers and hidden floor in `server/src/scenes.js`, while every price decision still runs through the same code rules in `server/src/bargaining.js`.

| | 01 Vegetable stall | 02 Auto driver |
| --- | --- | --- |
| Scene id | `vegetable-stall` (default) | `auto-driver` |
| Shopkeeper | रामू काका · Ramu Kaka | संतोष भाऊ · Santosh Bhau |
| Place | श्री राम भाजी मंडई | शिवाजी नगर ऑटो स्टँड |
| Bargain | टोमॅटो (tomatoes), 1 kg | रिक्षा (auto ride) to Deccan, 1 trip |
| Opening ask (code-set) | **₹40/kg** | **₹120/trip** |
| Hidden floor (server only) | ₹28/kg | ₹80/trip |
| Concession per bargaining turn | ₹2 base + ₹1 polite + ₹1 reason, max **₹4** | ₹8 base + ₹4 polite + ₹4 reason, max **₹16** |
| Turn limit | 8 player turns | 8 player turns |
| Hint lines / target | रामू काका, किलो; firm-offer target `max(28, ask − 4)` | संतोष भाऊ, ट्रिप, डेक्कन; firm-offer target `max(80, ask − 16)` (at ₹120 → ₹104) |
| Scorecard price formula | `round(60 × saved / 12)` (₹40 → ₹28) | `round(60 × saved / 40)` (₹120 → ₹80) |
| Scorecard copy | ₹/kg, `Same stall`, रामू काका phrases | ₹/trip, `Same stand`, संतोष भाऊ phrases |

### What the browser sends and receives

- `POST /api/conversation` accepts optional `{ "scene": "vegetable-stall" | "auto-driver" }`. No scene (or an empty body) still starts the vegetable stall for older clients/tests. Any other value returns `400 INVALID_SCENE` with a hint to choose one of the two scenes.
- Every conversation response includes a `scene` object with display metadata only: `id`, `number`, `menuLabel`, `footerLabel`, `sceneLabel`, `title`, `stallName`, `spot`, `spotMarathi`, `shopkeeperName` (Marathi), `shopkeeperHindi`, `shopkeeperEnglish`, `avatar`, `role`, `item` (Marathi/Hindi/English words + unit), `startAsk`, `maxTurns`, `exampleLine`. The original Milestones 3–7 fields are unchanged. **`floorPrice`, concession sizes and scene prompts never leave the server.**
- The hidden floor is used only inside code — to clamp price drops, size hint offers and compute the scorecard’s 60-point price scale. Hint caching is keyed `sceneId:marathi`, so identical Marathi text in different scenes keeps its own translation; the prompt and reply personas speak as the active shopkeeper (Ramu Kaka at the stall, Santosh Bhau at the auto stand).

### In the UI

- The header keeps the `हिंदी → मराठी` language pill and adds a `role="group" aria-label="Choose a scene"` picker with two `aria-pressed` buttons (`01 Vegetable stall`, `02 Auto driver`). On small screens the picker wraps to a full-width second row; on `sm+` it sits inline beside the language pill. Buttons are at least 40 px tall on mobile and 32 px on desktop, and are disabled while a round is starting, a message is in flight or the mic is busy.
- Choosing the other scene aborts in-flight hint/voice work, clears the old thread, starters, hint and cached voice clips immediately, shows a scene-specific loading card (“Opening Santosh Bhau’s stand…” / “Opening Ramu Kaka’s stall…”), then starts a fresh round in that scene. The selected scene is synced from the server’s response. Clicking the scene you are already in does nothing while a round exists (use **New round** for a fresh round in the same scene); **New round** and **Replay round** always stay in the current scene.
- Scene copy comes from `client/src/lib/scenes.js` (`normalizeScene`, `copyForScene`, `startersForScene`), which has safe vegetable-stall fallbacks for older/mocked conversations. Heading and message labels show both names (`Ramu Kaka · रामू काका` / `Santosh Bhau · संतोष भाऊ`), the ledger title switches (`Stall ledger` / `Auto stand ledger`), the item card switches (`Tomatoes · 1 किलो (kg)` / `Auto ride · 1 ट्रिप (trip)`), starter lines switch to auto phrases (डेक्कन, भाऊ, शंभर रुपये ट्रिपला…), and outcome cards, voice-note speaker labels and the scorecard all use the active scene’s wording and unit. The original vegetable-stall strings are preserved exactly so the M3–M7 tests stay valid.

### Mobile QA (Milestone 8)

- Mocked and live browser checks cover **390 / 360 / 320 px** for both scenes: no horizontal overflow, scene picker and both buttons inside the viewport, 40 px picker tap targets on touch layouts, send/mic controls inside the composer, thread and ledger stacking, and the auto scorecard + Replay at 390 and 320 px. Screenshots were captured for desktop and mobile 390/360/320 (loading, deal and scorecard states); desktop and 320/390 views were inspected visually.
- Production build (`npm run build` → `npm start`) was served by Express on an isolated port and smoke-tested with **12/12** checks: vegetable stall load, scene switch to auto, both-name headings, picker pressed state and tap heights (32 px desktop / 40 px mobile), no overflow, no console or page errors.

### Still human-only after Milestone 8 code

- **5-player test:** follow [`docs/player-test-kit.md`](docs/player-test-kit.md) and fill the real results table (targets: 5 finish a round, median reply < 4 s, ≥ 4/5 would play again). These numbers are **not yet measured**.
- **Public deployment:** use [`render.yaml`](render.yaml) or any single-instance Node host (see [Deploy](#deploy-public-https)). No deployment was performed from this environment.
- **Demo video:** follow [`docs/demo-script.md`](docs/demo-script.md) (2:30–3:00 shot list + short cut); not yet recorded.
- **Key rotation:** rotate the previously exposed Sarvam key before deploying or submitting (see the security note at the end).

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

## How the voice input flow works (Milestone 4)

```text
Browser (React)                  Express server                     Sarvam AI
     |                                |                                 |
     | hold mic -> MediaRecorder      |                                 |
     | (audio/webm;codecs=opus,       |                                 |
     |  or browser fallback)          |                                 |
     | let go -> POST /api/stt        |                                 |
     | raw audio bytes -------------> | checks type + size (8 MB cap)   |
     | Content-Type: audio/webm       | POST /speech-to-text ---------> | saaras:v4 (multipart)
     |                                |   file, model, mode,            |
     |                                |   language_code                 |
     | <-- { transcript,              | <-- { transcript, language_code,|
     |       languageCode, ... } ---- |      language_probability }     |
     | fills text box + review strip  |                                 |
     | player edits / retakes / sends |                                 |
     | ---- POST .../messages ------> | (same Milestone 3/5 pipeline)   |
```

Sarvam STT details (verified against the official docs on 26 December 2026):

- **Endpoint:** `POST https://api.sarvam.ai/speech-to-text` (`multipart/form-data`)
- **Auth header:** `api-subscription-key`
- **Model:** `saaras:v4` — language auto-detection is requested with `language_code: "unknown"`, so mixed Hindi / Marathi / Hinglish lines are transcribed without forcing one language
- **Mode:** `transcribe` (plain transcription of what was said; not translate/verbatim/codemix modes)
- **No keyterms:** although `saaras:v4` accepts a `keyterms` list, live tests showed that Devanagari market words biased auto-detection toward Marathi even on clearly Hindi lines (`नमस्ते काका…` came back as `mr-IN`) and rewrote number formatting, so we deliberately leave keyterms out and keep `language_code: "unknown"` faithful to the speaker
- **Limits:** clips up to 30 seconds; WAV, WebM, MP4, OGG, MP3, M4A, FLAC, AAC
- **Response used:** `transcript`, `language_code` and `language_probability`

How the browser and server handle it:

- **Hold, don’t tap:** the mic button records while pressed (mouse, touch, pen or `Space`/`Enter` while focused; `touch-action: none` stops mobile scrolling). It pauses Ramu Kaka’s voice, shows a live timer, and auto-stops at **29 seconds** (just under Sarvam’s 30-second limit). A screen-reader “click” (no pointer detail) toggles recording; a **Cancel** button stops and discards at any stage.
- **Raw audio upload, no extra dependency:** the browser picks the first supported `MediaRecorder` format (Chrome/Edge/Firefox: WebM Opus; older Safari: MP4/AAC; otherwise OGG) and POSTs the raw bytes to `/api/stt` with that base MIME type. Express reads them with `express.raw` (limit 8 MB) and maps the header to the MIME type + filename extension Sarvam expects. Nothing extra is installed on either side.
- **Local checks before Sarvam:** a hold shorter than 0.35 s is rejected as too quick; a quiet analyser check (Web Audio) rejects digital silence, because STT can invent words for a silent clip. If Web Audio is unavailable or suspended, the silence check is skipped and the clip is still sent. A transcript longer than 500 characters is cut to the 500-character message limit and the review strip says so.
- **Never auto-sent:** the transcript fills the text box and a review strip (`VoicePanel`) shows the words, the detected language chip (`MARATHI HEARD` / `HINDI HEARD`) and a price chip when an amount was spoken — `PRICE HEARD ₹30` if the line also has a rupee/price word, otherwise `NUMBER HEARD 30`. **Speak again** clears the box only if you have not edited the transcript (and keeps your edits if you have) and puts focus on the mic; **Use this line** closes the strip and leaves the text ready to edit or Send.
- **Errors are specific and recoverable:** waiting for permission (`Waiting for the microphone…`), too short, nothing heard, microphone permission blocked, unsupported browser, server unreachable, Sarvam busy / rate-limited / bad audio / empty transcript. Every error shows a message, a hint and Try again / Dismiss; the text you had typed is never overwritten by a failed take.
- **Microphone needs a secure context:** `http://localhost:5173` works for local development; any other host needs HTTPS for browsers to allow `getUserMedia`. Typing always remains available.

---

## How hints and meanings work (Milestone 6)

```text
Browser (React)                  Express server                          Sarvam AI
     |                                 |                                     |
     | GET /api/conversation/:id/hint  | hints.js picks a move for the       |
     | ?index=N ---------------------> | current ask + turn (code rules)     |
     |                                 | POST /translate ------------------> | mayura:v1
     |                                 |  input, mr-IN -> hi-IN,             | (Marathi → Hindi,
     |                                 |  formal, native numerals            |  formal mode)
     |                                 | <-- { translated_text } ----------- |
     |                                 | validate -> cache -> fallback       |
     | <-- { hint: { id, label,        |                                     |
     |       marathi, hindi, tip,      |                                     |
     |       position, total } }       |                                     |
```

The game code (`server/src/hints.js`) decides **which** hint lines fit the round; Sarvam Translate only supplies the **Hindi meaning** of the Marathi line. In Milestone 8 the moves and lines are **scene-aware** — the vegetables stall uses रामू काका / किलो / ask, the auto stand uses संतोष भाऊ / ट्रिप / fare.

### Which hints appear (code rules)

| Round state | Hints in order |
| --- | --- |
| Opening / before the final turn, ask above the floor | **Ask lower politely** → **Make a firm offer** → **Close at his ask** (or **Close at his fare**) |
| Last chance (`turnNumber >= 7`, i.e. before the 8th player turn) and ask above the floor | **Close at his ask / fare** → **Make a firm offer** (only offers can still close a deal) |
| At the floor (including on the last chance) | **Close at his ask / fare** only |

- **Ask lower politely** — a fixed polite Marathi request with a reason. Stall: “रामू काका, मी तुमचा नियमित ग्राहक आहे. कृपया भाव थोडा कमी करा.” Auto: “संतोष भाऊ, आम्ही रोज याच रस्त्याने जातो. कृपया भाव थोडा कमी करा.”
- **Make a firm offer** — a polite line naming a specific target of `max(scene.floorPrice, current ask − scene.maxConcession)` in Devanagari digits (stall: `max(28, ask − 4)`, e.g. ₹40 → `₹३६ किलोला द्या`; auto: `max(80, ask − 16)`, e.g. ₹120 → `₹१०४ रुपये ट्रिपला … डेक्कनला घेऊन जा`), with a tip explaining why polite + specific works.
- **Close at his ask / fare** — offers the current ask to close the deal straight away (stall e.g. `₹४० रुपये किलोला द्या`; auto e.g. `संतोष भाऊ, मला ₹१२० रुपये ट्रिपला मान्य आहे. चला, निघा.`); the tip quotes the visible ask.
- `index` rotates with wrap-around (`position = index % total`). Hints are read-only — they never change the ask, turn number, status or messages, and responses never include `floorPrice` or any “floor” wording. The firm-offer target is clamped to the scene’s hidden minimum inside code, derived from the visible ask.
- The response shape is `{ "hint": { "id", "label", "marathi", "hindi", "tip", "position", "total" } }`.

### Translation details (verified against Sarvam docs on 27 December 2026)

- **Endpoint:** `POST https://api.sarvam.ai/translate`
- **Auth header:** `api-subscription-key`
- **Model:** `mayura:v1`
- **Languages & options:** `source_language_code: "mr-IN"`, `target_language_code: "hi-IN"`, `mode: "formal"`, `numerals_format: "native"` — chosen after live checks because it kept “रामू काका” and prices in Devanagari digits (`sarvam-translate:v1` altered the name/gender, and colloquial modes mixed English into the Hindi).
- **Timeout:** 15 seconds; `TRANSLATE_*` upstream failures are mapped to friendly errors, but the hint route catches them and still answers `200` with a curated Hindi meaning.
- **Output checks before using a translation:** non-empty, at most 280 characters, Devanagari only (no Latin letters), and the set of numbers in the Hindi line must exactly match the numbers in the Marathi line — so the translator cannot add or drop a price. Rejected or failed translations fall back to curated code-written Hindi for that same line.
- **Cache:** accepted translations are cached in server memory by `sceneId:marathi` (up to 200 entries), so repeated hints return in milliseconds while the two scenes keep their own text/meanings. Fallback meanings are not cached, so translation is retried on the next request.
- **Logs:** `[HINT] scene=… id=… ask=₹… pos=… meaning=sarvam|sarvam (cached)|fallback` plus `[TRANSLATE]` errors on the server; never the API key or conversation text.
- **Scene fallbacks:** if Translate fails or gives a bad Hindi line, each scene has its own curated Hindi fallback (`server/src/scenes.js`). Live Mayura wording varies (e.g. “संतोष जी” / “संतोष भाई”) but always keeps the numbers and Devanagari-only checks.

### In the UI

- When idle, the composer shows the prompt “Not sure what to say? Get one line with its meaning.” and a **Hint** button; starters stay visible.
- While loading, a polite status card shows “Finding a useful line…” and “Sarvam is translating its Hindi meaning.” The Hint button, hint card and starters are hidden.
- The hint card shows `Hint N of M` and the move label, the **Marathi line** (`lang="mr"`), the **Hindi meaning** (`lang="hi"`, with a `हिंदी` badge) and a short tip, plus **Use this line**, **Another hint** (when there is more than one variant) and an X button labelled **Dismiss hint**.
- **Use this line** puts the Marathi line in the text box, closes the card and focuses the input. It never sends — press **Send** or Enter yourself. **Another hint** requests `(position + 1) % total`, wrapping back to the first hint.
- Hints clear whenever a line is sent, a new round starts, a starter is tapped, a hint is used/dismissed, a voice transcript arrives, or the conversation id / ask / turn / status changes. Pending hint requests are aborted so an old response cannot appear over a newer state.
- Errors stay recoverable inline: **Try again** retries the same index, **Dismiss hint** restores the composer and starters. If the server says the round is over (`409 ROUND_OVER`), the UI refetches the conversation and shows the outcome card; if the round expired (`404`), a banner offers **New round**.

---

## How the scorecard works (Milestones 7 & 8)

```text
Round ends (deal / walk_away / turn_limit)
     |
     v
server/src/scoring.js builds the scorecard in code from the round's
stored turn labels + code-owned dealPrice / askPrice + active scene (no model call)
     |
     v
publicConversation() includes `scorecard` when status === "finished"
(active rounds return `scorecard: null`)
     |
     v
client/src/components/Scorecard.jsx renders it inside the round-over area
Replay round  ->  POST /api/conversation { scene: currentScene }  ->  fresh opening round
```

### Scoring rules (fixed code, never the model)

`server/src/scoring.js` exports `SCORE_WEIGHTS = { price: 60, politeness: 20, language: 20 }` and `buildScorecard({ turns, dealPrice, endReason, askPrice, scene })`. It is deterministic: the same round always produces the same card, with no extra Sarvam call.

| Component | Weight | How it is scored |
| --- | --- | --- |
| **Price** | 60 | **Only when the round ends with a deal.** `saved = max(0, scene.startAsk − dealPrice)`; `score = round(60 × saved / (scene.startAsk − scene.floorPrice))` clamped to 0–60. Vegetable stall: `max(0, 40 − dealPrice)` out of 12 (deal at ₹40 = 0, at hidden ₹28 = 60). Auto driver: `max(0, 120 − dealPrice)` out of 40 (deal at ₹120 = 0, at hidden ₹80 = 60). Walk-away and 8-turn endings earn 0. |
| **Politeness** | 20 | Across the player’s turns: `round(20 × (polite + 0.5 × neutral) / turns)`. Polite earns full credit, neutral half, rude none; 0 if there were no turns. |
| **Marathi turns** | 20 | `round(20 × marathiTurns / turns)`, where a turn counts only when the model labelled its `language` as **`marathi`** (the target language). Hindi, mixed/Hinglish and other turns earn 0. |

- `total = price.score + politeness.score + language.score` (always 0–100); `maxTotal` is 100.
- Malformed/missing turn records are ignored defensively (no `NaN` scores can appear). `floorPrice` is never referenced in the response.
- Live examples verified on 28 December 2026:

| Round | Price | Politeness | Marathi turns | Total |
| --- | --- | --- | --- | --- |
| 2 polite Marathi turns, deal at **₹36** (₹4 saved) | 20 / 60 | 20 / 20 | 20 / 20 | **60** |
| 3 turns (2 polite, 1 neutral; 2 Marathi), deal at **₹34** (₹6 saved) | 30 / 60 | 17 / 20 | 13 / 20 | **60** |
| 1 English turn, deal at the **₹40** opening ask | 0 / 60 | 20 / 20 | 0 / 20 | **20** |
| 2 polite Marathi turns, **walked away** at a ₹37 last ask | 0 / 60 | 20 / 20 | 20 / 20 | **40** |
| **8-turn limit** at the visible ₹28 ask, 3 polite + 5 neutral, 3 Marathi | 0 / 60 | 14 / 20 | 8 / 20 | **22** |
| Perfect: 3 polite Marathi turns, deal at **₹28** (₹12 saved) | 60 / 60 | 20 / 20 | 20 / 20 | **100** |
| Auto: 2 polite Marathi turns, deal at **₹104** (₹16 of ₹40 saved) | 24 / 60 | 20 / 20 | 20 / 20 | **64** |

### Scorecard response shape and privacy

The `scorecard` field is computed fresh in `publicConversation()` and included in `POST /api/conversation`, `POST /api/conversation/:id/messages` and `GET /api/conversation/:id` only once a round has finished (`null` while active). For the 2-turn ₹36 deal above it is:

```json
{
  "scorecard": {
    "total": 60,
    "maxTotal": 100,
    "price": { "score": 20, "max": 60, "dealPrice": 36, "askPrice": 36, "startAsk": 40, "saved": 4 },
    "politeness": { "score": 20, "max": 20, "polite": 2, "neutral": 0, "rude": 0, "turns": 2 },
    "language": { "score": 20, "max": 20, "marathiTurns": 2, "turns": 2 },
    "summaryHindi": "शाबाश! आपने ₹36 प्रति किलो पर सौदा किया — शुरुआती भाव से ₹4 कम।",
    "betterPhrases": [
      {
        "id": "polite-ask",
        "label": "Ask lower politely",
        "marathi": "रामू काका, कृपया भाव थोडा कमी करा.",
        "hindi": "रामू काका, कृपया भाव थोड़ा कम कर दीजिए।",
        "tip": "Respectful words like “कृपया” and “काका” keep the mood friendly while you ask for a lower price."
      }
    ]
  }
}
```

(The real card always contains **three** `betterPhrases`: polite ask, give a reason, and the contextual closing line.)

- For a no-deal ending (`walk_away` or `turn_limit`), `price.dealPrice` is `null`, `saved` is 0, `price.score` is 0 and `price.askPrice` is the active shopkeeper’s final visible ask; `summaryHindi` says no deal happened and repeats that visible ask (or that 8 tries did not close it), using the active scene’s words (रामू काका / संतोष भाई, प्रति किलो / प्रति ट्रिप).
- Responses never include `floorPrice`, scene prompts/concession numbers, raw `turns`, labels or any “floor” wording — only the scores, visible prices the player already saw, the Hindi summary and the curated phrases.
- **Three better phrases** are curated per scene in `scenes.js` (wired through `scoring.js`) so they can never invent a price: **Ask lower politely** and **Give a reason** are fixed Marathi lines with faithful Hindi meanings and tips in the active shopkeeper’s voice; the third is **Lock in the agreed price** after a deal (quoting the agreed deal price in Devanagari digits, e.g. `₹३६` / `₹१०४`) or **Close the deal clearly** after no deal (quoting the visible final ask, e.g. `₹२८` / `₹१०४`). Each phrase carries `marathi`, `hindi` and an English `tip`.

### In the UI

- `client/src/components/Scorecard.jsx` renders inside the round-over area after the outcome summary, and only when `conversation.scorecard` is present — older/mocked conversations without a scorecard still show the existing outcome card and New round.
- The dark-green header shows the total (`60 / 100`) and the Hindi summary (`हिंदी` badge). The price box shows **Price you got** `₹36 / kg` (auto: `₹104 / trip`) with the saving below the active shopkeeper’s opening ask on a deal, or **Price result** `No deal` with his final ask otherwise, plus the price points earned.
- Three breakdown cards show **Price**, **Politeness**, and **Marathi turns** with their weight, `pts / max`, a progress bar and a detail line (`2 polite · 0 neutral · 0 rude turns.`, `2 of 2 turns mainly in Marathi.`, `Agreed at ₹36/kg — ₹4 below his ₹40 opening ask.` / auto: `Agreed at ₹104/trip — ₹16 below his ₹120 opening fare.` / `No agreed deal this round, so the price points are 0.`).
- **Three better phrases** are numbered 1–3, each with the label, the Marathi line (`lang="mr"`), the Hindi meaning with a `हिंदी` badge (`lang="hi"`) and the tip. Phrase text comes from the active scene (`रामू काका` / `संतोष भाऊ`, किलो / ट्रिप).
- **Replay round** calls the same fresh-round endpoint as New round, keeps the active scene, and clears the scorecard, outcome card and thread back to that scene’s opening state (₹40 / 0-of-8 or ₹120 / 0-of-8). The **New round** buttons in the outcome header and ledger still work too.
- Checked at desktop and 390/360/320 px for both scenes: no horizontal overflow, breakdown cards stack on mobile, phrase rows wrap, and the Replay button stays a 44 px tap target.

---

## Backend API

`GET /api/health`

```json
{
  "ok": true,
  "databaseConfigured": true,
  "ttsConfigured": true,
  "chatConfigured": true,
  "sttConfigured": true,
  "translateConfigured": true,
  "model": "bulbul:v4-flash",
  "chatModel": "sarvam-105b-conversations",
  "sttModel": "saaras:v4",
  "translateModel": "mayura:v1"
}
```

The health route checks Neon connectivity and verifies that the conversations and messages tables exist. It returns `503` with `ok: false` when `DATABASE_URL` is missing, the database is unavailable, or migrations have not been applied.

`POST /api/stt`

- **Body:** raw audio bytes (not multipart), with `Content-Type` set to the base audio type: `audio/webm`, `audio/ogg`, `audio/mp4`, `audio/m4a`, `audio/wav`, `audio/mpeg`, `audio/aac`, `audio/flac` (also accepts `video/webm` / `video/mp4` as sent by some browsers).
- **Size limit:** 8 MB.
- **Success:** `200` with `{ "transcript", "languageCode", "languageProbability" }` and the `X-Sarvam-Request-Id` header when Sarvam returns one.
- **Common failures** (always `{ "error": { "code", "message", "hint" } }`):
  - `400 EMPTY_AUDIO` — no bytes arrived
  - `415 UNSUPPORTED_AUDIO` — `Content-Type` is not an accepted audio type
  - `413 AUDIO_TOO_LARGE` — body over 8 MB
  - `400 STT_BAD_AUDIO` — Sarvam rejected the clip (corrupt/undecodable)
  - `422 STT_EMPTY_TRANSCRIPT` — Sarvam returned no words
  - `429 STT_RATE_LIMITED` — too many requests in a short time
  - `503 STT_OVERLOADED` — Sarvam returned 502/503 (busy)
  - `504 STT_TIMEOUT` / `502 STT_UNREACHABLE` — Sarvam did not answer in time / could not be reached
  - `500 STT_NOT_CONFIGURED`, `502 STT_AUTH_FAILED`, `502 STT_NO_CREDITS`, `502 STT_MODEL_NOT_FOUND`, `502 STT_UPSTREAM_ERROR`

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

```json
{ "scene": "auto-driver" }
```

- Starts a new round. The body is optional: `{}` or no body starts the original vegetable stall; `{ "scene": "vegetable-stall" }` or `{ "scene": "auto-driver" }` starts that scene. Any other scene value returns `400 INVALID_SCENE`.
- **Success:** `201` with `{ "conversation": { id, scene, askPrice, dealPrice, turnNumber, maxTurns, status, endReason, messages, scorecard } }`. The first message is the active shopkeeper’s opening line (Ramu Kaka’s stall or Santosh Bhau’s Deccan trip).
- `scene` is the public display object described in [How the two scenes work](#how-the-two-scenes-work-milestone-8) (`id`, `number`, `menuLabel`, `footerLabel`, `sceneLabel`, `title`, `stallName`, `spot`, `spotMarathi`, `shopkeeperName`, `shopkeeperHindi`, `shopkeeperEnglish`, `avatar`, `role`, `item`, `startAsk`, `maxTurns`, `exampleLine`) — never `floorPrice`, concession numbers or prompts.
- `askPrice` is the current ask while active and the final price after the round ends; `dealPrice` is `null` until a deal is accepted (then it is the agreed ₹/kg or ₹/trip price); `endReason` is `null` while active, or `"deal"`, `"walk_away"`, or `"turn_limit"` once `status: "finished"`. `scorecard` is `null` while the round is active and a deterministic, scene-aware scorecard object (see **How the scorecard works**) once finished. The hidden floor price is never returned by the API.
- **Common failures:** `400 INVALID_SCENE` (`{ "error": { "code", "message", "hint" } }`; message: “That bargaining scene is not available.”).

`GET /api/conversation/:id`

- Returns `{ "conversation": … }` for a live round (including its `scorecard` when finished), or `404 CONVERSATION_NOT_FOUND` if it expired. Conversation state survives server restarts.

`GET /api/conversation/:id/hint?index=0`

- Returns one hint for the round’s current state **without changing the round**:

```json
{
  "hint": {
    "id": "firm-offer",
    "label": "Make a firm offer",
    "marathi": "रामू काका, मी तुमचा नियमित ग्राहक आहे. मला ₹३६ किलोला द्या.",
    "hindi": "रामू काका, मैं आपका नियमित ग्राहक हूँ। मुझे ₹३६ प्रति किलोग्राम दें।",
    "tip": "A polite, specific price with a reason is easier for Ramu Kaka to accept than a vague request.",
    "position": 1,
    "total": 3
  }
}
```

- `index` is optional (defaults to `0`); whole numbers `0–1000` are accepted and wrap around `total`. Empty/missing index means `0`.
- **Success:** `200` with `{ "hint": { id, label, marathi, hindi, tip, position, total } }`. Hints follow the round’s scene: the stall uses रामू काका / किलो and the label **Close at his ask**; the auto stand uses संतोष भाऊ / ट्रिप and **Close at his fare**. If Sarvam Translate fails or fails validation, the route still returns `200` with curated scene-specific Hindi for the same line. Responses never contain `floorPrice` or any “floor” text.
- **Common failures** (`{ "error": { "code", "message", "hint" } }`):
  - `400 INVALID_HINT_INDEX` — index is not a whole number from 0 or is over 1000
  - `404 CONVERSATION_NOT_FOUND` — round expired or does not exist
  - `409 ROUND_OVER` — round already ended by deal, walk-away or turn limit
  - `409 CONVERSATION_BUSY` — the active shopkeeper is still answering the previous line (`Ramu Kaka is still answering…` / `Santosh Bhau is still answering…`)
  - `500 INTERNAL_ERROR` — unexpected server failure

`POST /api/conversation/:id/messages`

```json
{ "text": "भाव थोडा कमी करा, काका." }
```

- **Success:** `200` with `{ "conversation": …, "reply": { id, role: "shopkeeper", marathi, hindi, createdAt, autoPlay: true } }`. When this line ends the round, `conversation` has `status: "finished"`, an `endReason`, and its `scorecard`.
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
#    (omit the body or use {} for the vegetable stall)
curl -s -X POST http://localhost:8787/api/conversation \
  -H "Content-Type: application/json" -d '{}'

# 2b. Start an auto-driver round instead
curl -s -X POST http://localhost:8787/api/conversation \
  -H "Content-Type: application/json" -d '{"scene":"auto-driver"}'

# 3. Send a player line (replace YOUR_ROUND_ID)
curl -s -X POST http://localhost:8787/api/conversation/YOUR_ROUND_ID/messages \
  -H "Content-Type: application/json" \
  -d '{"text":"भाव थोडा कमी करा, काका."}'

# 3b. Ask for a hint for that round (index 0, 1, 2 cycle)
curl -s "http://localhost:8787/api/conversation/YOUR_ROUND_ID/hint?index=0"

# 4. Text-to-speech
curl -X POST http://localhost:8787/api/tts \
  -H "Content-Type: application/json" \
  -d '{"text":"नमस्कार! आज टोमॅटो एकदम ताजे आहेत."}' \
  --output test-audio.wav
open test-audio.wav

# 5. Speech-to-text: send raw audio bytes (reusing the clip from step 4 works)
curl -X POST http://localhost:8787/api/stt \
  -H "Content-Type: audio/wav" \
  --data-binary @test-audio.wav
```

---

## Scripts

Run these from the project root (`~/Desktop/Mol-Bhav`):

| Command | What it does |
| --- | --- |
| `npm run dev` | Start backend + frontend together (development) |
| `npm run dev:server` | Start only the Express backend on port 8787 |
| `npm run dev:client` | Start only the Vite frontend on port 5173 |
| `npm run build` | Build the production frontend into root `public/` |
| `npm run migrate -w server` | Apply pending PostgreSQL migrations |
| `npm test` | Run storage tests; database integration tests skip without `DATABASE_URL` |
| `npm start` | Serve API + built frontend from Express on port 8787 |

The server test command loads only `server/.env`, not root `.env.local`. Database integration tests create and delete test conversations, so use a dedicated development Neon database/branch, not production.

---

## Troubleshooting

| What you see | Likely cause | Fix |
| --- | --- | --- |
| "The Sarvam API key is missing on the server." | `SARVAM_API_KEY` is empty or the server was started before you saved `.env` | Save `server/.env`, stop the terminal (`Ctrl + C`), run `npm run dev` again |
| "Sarvam rejected the API key on the server." | Wrong/incomplete key, or extra spaces/quotes | Copy the key again from dashboard.sarvam.ai into `server/.env` with no quotes, restart |
| "The Sarvam account has no credits left." | Zero credits on the Sarvam account | Check balance in the Sarvam dashboard |
| "Sarvam is rate-limiting requests right now." | Too many requests in a short time | Wait a few seconds and press Try again / play |
| "Sarvam's chat model is busy right now." / "Sarvam's voice service is busy right now." | Sarvam returned 502/503 for a moment | Wait a moment and press Try again (the line is restored) or play on the voice note |
| "Microphone permission was blocked." | The browser denied mic access for this site | Allow microphone access for this site in the address bar, reload, then hold the mic again — or just type. Browsers only allow the mic on `http://localhost` or HTTPS |
| "Waiting for the microphone…" never finishes | Permission prompt is hidden behind another window, or another app is holding the mic | Bring the browser forward and choose Allow; cancel and retry. On macOS check System Settings → Privacy & Security → Microphone |
| "That was too quick to catch." | Mic button was released almost immediately | Hold the button while you say the whole line, then let go |
| "We didn’t hear anything in that recording." | Mic is muted, input volume is zero, or the clip was silent | Unmute the microphone, check the system input device, hold the mic button and speak a little louder |
| "Sarvam's speech-to-text is busy right now." / "Sarvam is rate-limiting speech-to-text right now." | Sarvam STT returned 502/503 or 429 | Wait a moment and press Try again, or type your line |
| "Sarvam could not read that recording." / "We couldn’t catch any words in that recording." | Corrupt/unreadable clip or no recognizable speech | Hold the mic and say a short line again in a quieter spot; typing always works |
| "That recording is too large to upload." | Audio exceeded the 8 MB upload cap | Keep each spoken line under 30 seconds (recording stops itself at 29 s) |
| "That round has expired or does not exist." / "This round is already over." | Its one-hour lifetime expired, the id is invalid, or the round already ended by deal, walk-away, or the 8th turn | Press **New round** (if this happens while asking for a hint, the UI syncs the outcome card or offers New round) |
| "That bargaining scene is not available." | A request sent an unknown scene id | Use **01 Vegetable stall** or **02 Auto driver** in the header, or send `"vegetable-stall"` / `"auto-driver"` |
| "Ramu Kaka is still answering your last line." (or Santosh Bhau) | A second send arrived while the first was still running | Wait for the reply and send again |
| Scene stays on the old stand or picker is disabled | A round is still starting, a message is in flight, or the mic is busy; or the clicked scene is already active | Wait for the reply/loading card to finish; use **New round** for a fresh round in the same scene |
| "Could not fetch a hint right now." / "The server sent an incomplete hint." | Unexpected server/proxy failure while fetching a hint | Press **Try again** in the hint alert; if it repeats, check the server terminal or press **Dismiss hint** and type your line |
| No scorecard appears after a round | The round is still active, or a hand-written/mocked conversation object has no `scorecard` field | Finish the round (deal, walk-away, or 8th turn) — the card renders only when the server returns `scorecard`. Press **Replay round** or **New round** to start fresh |
| Server terminal says `[HINT] Translation unavailable` or `Translation rejected` | Sarvam Translate failed (timeout, auth, credits, rate limit) or its Hindi failed checks (Latin letters, wrong numbers, empty/too long) | Nothing to fix in the game — the hint still returns a curated Hindi meaning for the same Marathi line. Check the `[TRANSLATE]` log line and `server/.env` / Sarvam dashboard if it keeps happening |
| "Ramu Kaka’s reply came back empty." / "Sarvam replied without any text." | Rare empty upstream response | Press Try again; check the server terminal if it repeats |
| "Could not reach the Mol-Bhav server." | Backend is not running | Run `npm run dev` in the project folder |
| Terminal says `EADDRINUSE` | Another process is using port 8787 or 5173 | Close the other terminal running the app, then retry |
| Devanagari text shows as boxes | Fonts blocked or offline | The UI falls back to system fonts; connect to the internet or use a system with Devanagari fonts |

When something fails, read the **server terminal** first: each chat, TTS, STT, translate failure and hint fallback is logged with its HTTP status/request id or hint id/position/price source (never the API key, conversation text, transcript or audio). The browser’s DevTools **Network** tab also shows every `/api/*` response and any `X-Sarvam-Request-Id` header.

---

## Security & key rotation

- The Sarvam API key lives only in `server/.env` for local development (gitignored) and in the hosting provider’s secret environment variables for deployment. It is never sent to the browser, written into the Vite `public/` build, logged, or echoed by `/api/health` (which only reports `ttsConfigured`, `chatConfigured`, `sttConfigured`, `translateConfigured` as booleans).
- Server logs contain only metadata: HTTP status, timing, request ids, token counts, scene ids, label enums/prices, hint ids, and error messages — never the API key, conversation text, transcript, or audio.
- **Rotate any key that was ever pasted into chat, a screenshot, a terminal recording or a commit:** create a fresh key at [dashboard.sarvam.ai](https://dashboard.sarvam.ai), revoke the old one, put the new key in `server/.env`, restart the dev server, and add it as the `SARVAM_API_KEY` secret on the host. Never print `server/.env` in logs or share it.
- Before recording a demo or submitting, close any tab/terminal showing the key or dashboard, and check the final video frame by frame for accidental secrets or personal data.

---

## Sarvam docs used

- Chat Completions overview: https://docs.sarvam.ai/api/token-factory/chat-completions
- Chat Completions V2 reference: https://docs.sarvam.ai/api-reference/chat/chat-completions-v2
- `sarvam-105b` model notes: https://docs.sarvam.ai/api/token-factory/models/sarvam-105b
- Text-to-Speech API reference: https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
- Speech-to-Text API reference: https://docs.sarvam.ai/api-reference/speech-to-text/transcribe
- Text Translation API reference: https://docs.sarvam.ai/api-reference/text/translate-text
- Bulbul v4 Flash best practices: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/best-practices
- Voices guide: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices
- Notes for coding agents: https://docs.sarvam.ai/api/developer-tools/build-with-ai

All Sarvam products used by the current build are listed above; verify the docs again before adding a new endpoint or model.

---

## Roadmap (from the PRD)

- [x] Milestone 1 — Environment setup, frontend + backend skeleton
- [x] Milestone 2 — Sarvam Bulbul v4 Flash TTS working end to end (verified with live Marathi audio)
- [x] Milestone 3 — Conversation engine with Sarvam chat model (AI shopkeeper, history, Hindi gloss, per-reply voice, 8-turn cap, verified live)
- [x] Milestone 4 — Voice input with Sarvam speech-to-text (`saaras:v4`), transcript review, spoken-price confirmation and retry (verified live)
- [x] Milestone 5 — Rule-based bargaining engine (price drops, hidden floor, deal / walk-away endings in code, outcome cards, verified live)
- [x] Milestone 6 — Hints and learning support (state-aware Marathi hint lines + Hindi meanings via Sarvam Translate, fallback, mobile layout, verified live)
- [x] Milestone 7 — Scorecard (60% price, 20% politeness, 20% target-language turns) + three better phrases + Replay, plus the live Marathi “deal done” acceptance fix (verified live)
- [x] Milestone 8 (code & QA) — Auto-driver scene + header scene picker, scene-aware hints/scorecard/voice labels, mobile QA at 390/360/320 px, production single-server smoke (12/12), Render Blueprint, 5-player test kit, demo script, README polish
- [ ] Milestone 8 (human-only follow-ups) — rotate the Sarvam key, deploy publicly over HTTPS, run the 5-player test sessions and record real metrics, record the demo video

PRD success targets: 5 test players each finish a round; median reply under 4 seconds; at least 4 of 5 would play again. **Status: pending — not yet measured with real players.** Use [`docs/player-test-kit.md`](docs/player-test-kit.md).
