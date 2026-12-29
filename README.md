# Mol-Bhav

**Voice-based Hindi-to-Marathi bargaining game** — practise real Pune market and auto-rickshaw haggling aloud with AI characters, deterministic price rules, and instant scoring.

- **Live Demo:** https://mol-bhav-three.vercel.app/ *(no login required — open directly in any browser, including incognito)*
- **GitHub Repository:** https://github.com/krish1509-learner/Mol-Bhav
- **Hackathon:** Sarvam Year-End Hackathon 2026 · **Track:** Learn a New Skill

---

## What It Does

**The Problem:** Hindi speakers moving to or visiting Maharashtra often understand basic Marathi but freeze when bargaining in real life—over prices, politeness, and everyday phrasing.

**The Solution:** Mol-Bhav drops you into two interactive, voice-driven Pune street scenes where you negotiate in Marathi (or mixed Hindi/Hinglish), hear authentic Marathi replies, and get scored out of 100.

**Core Gameplay Scenarios:**
1. **Vegetable Stall (`vegetable-stall`)** — Bargain with **Ramu Kaka (रामू काका)** over fresh tomatoes starting at **₹40/kg**.
2. **Auto-Rickshaw Stand (`auto-driver`)** — Negotiate a Pune ride to Deccan with **Santosh Bhau (संतोष भाऊ)** starting at **₹120**.

**How a Round Works:**
- You have **8 turns** to lower the price without offending the seller/driver.
- Hold the mic to speak (or type directly). Speech is transcribed and shown in a **review strip** before sending—never auto-sent—so you can inspect the detected language and price heard.
- **Deterministic Pricing:** The server code—not the LLM—controls the floor price, concessions, and deal/walk-away outcomes. The AI only labels your intent/politeness and generates a natural Pune Marathi reply around the code-approved price.
- **Live Hints:** Tap for a Marathi bargaining line paired with its Hindi meaning and short usage tip.
- **Scorecard:** Finish a round to see a breakdown out of **100** (**Price 60%**, **Politeness 20%**, **Marathi turns 20%**), three better Marathi phrases, and a downloadable PNG result card.

---

## Sarvam Products & Models Used

All Sarvam API calls run strictly on the backend (`server/src/sarvam.js`) using the `api-subscription-key` header. Keys never leave the server.

| Product | Model | Endpoint | Role in Mol-Bhav |
| --- | --- | --- | --- |
| **Text-to-Speech (TTS)** | `bulbul:v4-flash` | `POST https://api.sarvam.ai/text-to-speech` | Speaks Marathi (`mr-IN`) vendor/driver replies and ambient street calls across 4 voices (`nilesh_mr_conversation`, `mukul_mr_stories`, `ishita_mr_conversational`, `neha_mr_narration`). |
| **Chat Completions V2** | `sarvam-105b-conversations` | `POST https://api.sarvam.ai/v2/chat/completions` | Labels player turns (price, intent, politeness) and generates natural Pune Marathi replies constrained to code-approved prices. |
| **Speech-to-Text (STT)** | `saaras:v4` | `POST https://api.sarvam.ai/speech-to-text` | Transcribes hold-to-talk audio (`mode: transcribe`, `language_code: unknown`) for unbiased Hindi, Marathi, and Hinglish auto-detection. |
| **Translate** | `mayura:v1` | `POST https://api.sarvam.ai/translate` | Translates Marathi hint phrases into clear Hindi (`mr-IN` → `hi-IN`, `formal` mode, native numerals). |

---

## Tech Stack

Verified from `package.json`, `client/package.json`, and `server/package.json`:

- **Frontend:** React 19 (`^19.3.1`), Vite 8 (`^8.4.6`), Tailwind CSS 4 (`^4.3.5`), Three.js (`^0.188.0`), GSAP (`^3.15.1`), Lenis (`^1.3.32`), Web Audio API, Canvas 2D
- **Backend:** Node.js (ESM), Express 5 (`^5.3.0`), `@neondatabase/serverless` (`^1.2.2`)
- **Database:** Neon PostgreSQL
- **Deployment:** Vercel (Express serverless entrypoint via `index.mjs` and `vercel.json`)

---

## How to Run Locally

### 1. Prerequisites
- Node.js 20+ and npm
- A Sarvam AI API key
- A Neon PostgreSQL connection string

### 2. Install & Configure
```bash
git clone https://github.com/krish1509-learner/Mol-Bhav.git
cd Mol-Bhav
npm install
cp server/.env.example server/.env
```

Set these environment variables inside `server/.env` (never commit `.env` files):

- `SARVAM_API_KEY` — Your Sarvam AI subscription key (server-side only)
- `DATABASE_URL` — Pooled PostgreSQL connection string
- `DATABASE_URL_UNPOOLED` — *(optional)* Direct PostgreSQL connection string used by migrations
- `PORT` — Server port (default: `8787`)
- `NODE_ENV` — `development` locally

### 3. Run Database Migration & Start
```bash
npm run migrate -w server
npm run dev
```

- Frontend dev server: `http://localhost:5173` (proxies `/api/*` to the backend)
- Backend API server: `http://localhost:8787`

### Other Useful Scripts
```bash
npm run build   # Builds the React/Vite frontend into public/
npm start       # Starts the Express server (serves API + public/ build)
npm test        # Runs backend unit tests (node --test)
```

---

## Project Structure

```text
Mol-Bhav/
├── index.mjs                         # Vercel Express serverless entrypoint
├── vercel.json                       # Vercel build & function bundling config
├── render.yaml                       # Render deployment blueprint
├── package.json                      # Root workspace scripts & ESM config
├── client/
│   ├── index.html                    # Fonts, meta tags, favicon
│   ├── vite.config.js                # Vite build (outputs to ../public)
│   └── src/
│       ├── App.jsx                   # Main experience, scene toggle & HUD
│       ├── components/
│       │   ├── MarketStage3D.jsx     # Procedural Three.js tomato & auto scenes
│       │   ├── SplashLoader.jsx      # Interactive corrugated rolling shutter
│       │   ├── MolBhavLogo.jsx       # Brand mark & scene-morphing emblem
│       │   ├── VoicePanel.jsx        # Hold-to-talk mic & STT review strip
│       │   ├── VoiceNote.jsx         # Waveform audio player for replies
│       │   ├── Scorecard.jsx         # Radial gauges & PNG result card export
│       │   └── GuidedTour.jsx        # Interactive 5-step spotlight tour
│       ├── hooks/
│       │   ├── useVoiceInput.js      # MediaRecorder + /api/stt hook
│       │   └── useAmbientCall.js     # Background Marathi street-call audio
│       └── lib/
│           ├── api.js                # Frontend API client
│           ├── foley.js              # Web Audio UI micro-sound effects
│           └── scenes.js             # Client scene copy & themes
├── server/
│   ├── .env.example                  # Required environment variable template
│   ├── db/migrations/                # PostgreSQL schema migrations
│   ├── scripts/migrate.js            # Migration runner
│   ├── src/
│   │   ├── app.js                    # Express routes & SPA fallback
│   │   ├── index.js                  # Local HTTP server bootstrap
│   │   ├── sarvam.js                 # Sarvam TTS, STT, Chat & Translate client
│   │   ├── bargaining.js             # Deterministic price & floor-price rules
│   │   ├── scoring.js                # 0–100 round scoring engine
│   │   ├── conversation.js           # Round orchestration & state transitions
│   │   ├── conversationStore.js      # PostgreSQL persistence layer
│   │   ├── hints.js                  # Hint generation & Hindi translation
│   │   ├── scenes.js                 # Server personas, prompts & greetings
│   │   └── db.js                     # Neon serverless database client
│   └── test/                         # Backend test suite
└── docs/
    ├── demo-script.md                # Demo video shot list & checklist
    └── player-test-kit.md            # 5-player usability test script
```

---

## Hackathon Track & Reference Docs

- **Event:** Sarvam Year-End Hackathon 2026
- **Track:** Learn a New Skill
- **Supporting Docs:** [`docs/demo-script.md`](docs/demo-script.md) · [`docs/player-test-kit.md`](docs/player-test-kit.md)
