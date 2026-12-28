# Mol-Bhav — demo video plan (Milestone 8)

> **Status:** script and shot list are ready; the video has **not** been recorded yet. Recording needs a human at the mic and a deployed HTTPS link (or the local production build).

## Goal

Show, in under 3 minutes, that Mol-Bhav is a real **voice-first learning game** where a Hindi speaker practises Marathi by bargaining in two scenes — and that **code, not the model, controls every price**.

## Primary cut — target 2:30–3:00

| Time | On screen | Voiceover / caption |
| --- | --- | --- |
| 0:00–0:15 | Clean browser window on the vegetable stall; slow zoom on the header `हिंदी → मराठी` and the two scene buttons | “Hindi speakers in Maharashtra hear Marathi every day — but freeze when it’s time to bargain. Mol-Bhav lets you learn Marathi by doing it out loud.” |
| 0:15–0:35 | Point to scene picker `01 Vegetable stall` / `02 Auto driver`; show Ramu Kaka’s opening in the thread and the right-hand ledger: ₹40/kg, 8 turns, voices, guardrail note | “Two real situations: a vegetable stall and an auto stand. You bring Hindi or Marathi; the shopkeeper answers in Marathi with a Hindi meaning underneath. Every price is set by code, never by the AI.” |
| 0:35–1:15 | **Live turn 1 (stall):** tap **Hint**, point to the Marathi line + `हिंदी` meaning, tap **Use this line**, press **Send** (or record the player holding the mic and reviewing the transcript strip before Send). Show the thinking dots, then Ramu Kaka’s reply; point to ask moving **₹40 → ₹36** in the ledger | “Stuck? One hint gives a Marathi line with its meaning. Send it — Sarvam labels the turn, code lowers the price, and the reply is written and spoken in Marathi.” |
| 1:15–1:40 | **Finish the stall deal:** tap **Hint** again, cycle to the close-now line with **Another hint**, tap **Use this line**, Send; show the **Deal agreed** outcome card and the scorecard: total, three bars (60/20/20), price result, Hindi summary, **Three better phrases**, **Replay round** | “Deal done. The scorecard scores 60% price, 20% politeness and 20% Marathi turns, with three better phrases to try next round. Notice the closing phrase only quotes the price the player actually saw.” |
| 1:40–2:15 | Tap **02 Auto driver** in the header; show the loading line (“Opening Santosh Bhau’s stand…”), then Santosh Bhau’s Deccan trip at **₹120 per trip**. Use **Hint** → ask-lower line → Send; show the counter at **₹104**. Tap **Hint** to the close-now line → **Use this line** → Send; show the deal at **₹104/trip** and the auto scorecard (₹16 saving, `Same stand`, auto phrases) | “Same code rules, new scene: Santosh Bhau at Shivaji Nagar auto stand opens at ₹120 for a Deccan trip. A polite line with a reason drops the fare to ₹104; closing there locks the deal — ₹16 below his opening fare.” |
| 2:15–2:30 | Quick cut to mobile-width view of the same auto scene (scene picker under the header, thread and hint button), then end card: “Mol-Bhav · React + Express + Sarvam AI · Saaras v4 · sarvam-105b-conversations · Bulbul v4 Flash · Mayura” | “Voice in with Saaras v4, the shopkeeper with sarvam-105b-conversations, voice out with Bulbul v4 Flash and meanings with Mayura. Mol-Bhav — bargain, learn, belong.” |

### Short cut (60–75 seconds)

0:00 hook + scene picker → 0:12 one stall hint + reply with ₹40→₹36 → 0:30 finish at the close-now hint → deal card + scorecard bars → 0:45 switch to auto → loading card → Santosh Bhau ₹120/trip → one hint close at ₹104 → scorecard + end card.

## Pre-recording checklist

- [ ] Deploy the build first (Render blueprint or another HTTPS host) and open the live URL; the microphone requires **HTTPS** (or `localhost` for a local recording). Confirm `/api/health` shows all four `*Configured: true` (do not show the URL query or `.env`).
- [ ] Rotate the Sarvam API key in `server/.env` / the host dashboard before recording; keep `server/.env`, the Sarvam dashboard and any full terminal with secrets **off screen**.
- [ ] Warm the site: load it, finish a throwaway round, then press **New round** so the first real turn is fast. Free hosts may spin down when idle.
- [ ] Choose the browser window at 100–125% zoom, hide bookmarks/personal tabs, turn on Do Not Disturb, close notifications.
- [ ] Test speakers/headphones so Ramu Kaka’s voice is audible in the recording; test the mic level in a quiet room (headphones optional; avoid echo).
- [ ] Recording setup: 1080p, 30 fps, mic + system audio if available (QuickTime Player, OBS or Loom). Close other memory-heavy apps if using the browser’s tab recorder.
- [ ] Decide which turns use **typing** vs **voice**. Using **Hint → Use this line** guarantees the code sees the exact polite/reason words; for a voice shot, hold the mic and read a starter/hint line, then review the transcript strip before pressing Send.
- [ ] Have a fallback ready: if the mic fails, type the line and keep going; if Sarvam rate-limits or times out, wait and press **Try again**, then cut that pause in editing.

## Exact on-screen actions that are verified live

The auto-driver sequence is tested end to end by the M8 live API suite and browser smoke:

1. Tap **02 Auto driver** → loading card “Opening Santosh Bhau’s stand…” with “Waking the driver and setting today’s ₹120 fare.” → Santosh Bhau’s opening in Marathi + Hindi, ask **₹120 / per trip**.
2. **Hint** (1 of 3, *Ask lower politely*): `संतोष भाऊ, आम्ही रोज याच रस्त्याने जातो. कृपया भाव थोडा कमी करा.` — **Use this line** → Send → polite + reason drops the ask to **₹104** (concession 16: base 8 + polite 4 + reason 4).
3. **Hint** → **Another hint** twice to *Close at his fare*: `संतोष भाऊ, मला ₹१०४ रुपये ट्रिपला मान्य आहे. चला, निघा.` — **Use this line** → Send → deal at **₹104/trip**, outcome card “Deal agreed at ₹104/trip … ₹16 below his ₹120 opening fare”, scorecard price **24/60** (saved 16 of 40), plus politeness and Marathi-turn scores, three auto phrases and **Replay round**.
4. Tap **Replay round** → fresh ₹120 / 0-of-8 round with the auto scene kept. Tap **01 Vegetable stall** to switch back.

For the vegetable stall sequence: turn 1 *Ask lower politely* drops **₹40 → ₹36**; closing at his ask via the third hint accepts **₹36** (deal, ₹4 saved, price **20/60**), or a *Make a firm offer* line at **₹३२** is accepted at **₹32** if the label sees the ₹32 offer with polite + reason words. Safer for a recording: use the third hint to close at the visible ask. Live replies vary in wording — rely on the visible price and outcome card, not exact sentences.

## What the demo must show (PRD checklist)

- [ ] Hindi speaker practising Marathi (`हिंदी → मराठी` fixed in the header)
- [ ] Both scenes: vegetable stall and auto driver, with the scene picker
- [ ] Voice input with review strip **or** clearly shown typed input + Spoken price confirmation (if recording a voice turn, show the `MARATHI HEARD` / `PRICE HEARD` strip and **Speak again / Use this line**)
- [ ] Marathi reply with Hindi meaning, and a shopkeeper voice note playing
- [ ] Hint with one Marathi line and its Hindi meaning, plus **Use this line**
- [ ] Scorecard: price result, 60/20/20 breakdown, three better phrases, Replay round, Hindi summary
- [ ] Guardrail line on screen: “The Sarvam model only labels your line and writes … reply. The fare and every price decision live in server code (`bargaining.js`).”
- [ ] Mobile layout glimpse (optional if time is tight)

## Editing and publishing

- Cut dead air and loading waits; keep the thinking dots brief (0.5–1 s) so responsiveness reads naturally.
- Add clean English subtitles for the Marathi/Hindi lines and small lower-thirds: **“Price set by code”**, **“60% price · 20% politeness · 20% Marathi turns”**, **“Scene 02 · Auto driver”**.
- Use low-volume royalty-free music only; keep the shopkeeper voice clear above it.
- End card: project name, GitHub/README link or QR code, Sarvam models used, and “Built for the Sarvam Year-End Hackathon 2026 — Learn a New Skill”.
- Export 1080p MP4 (H.264/AAC) and keep the file under ~60 MB for submission forms.
- Check the final file frame by frame for any visible API key, `.env` tab, email address, or personal browser data.

## Human-only steps still open

1. Rotate the Sarvam key, push the repo to GitHub, deploy publicly (e.g. Render blueprint) and confirm the HTTPS URL.
2. Record the voiceover/screen capture and edit the video.
3. Run the 5-player sessions with `docs/player-test-kit.md` and record the real metrics in the README.
