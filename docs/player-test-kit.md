# Mol-Bhav — 5-player test kit (Milestone 8)

Use this kit to run the PRD’s player test with **5 people who speak Hindi and are beginners at Marathi**. It takes about 10 minutes per player. No accounts, payments or personal data are needed.

> **Status:** the automated Milestone 8 QA is complete; the 5-player sessions have **not** been run yet. Fill the results table at the bottom after testing — do not estimate numbers.

## What the PRD asks us to prove

| Success measure | Target | How to measure it here |
| --- | --- | --- |
| Players finish a round | **5 players** each finish a round | Count players whose round ends with a deal, a walk-away, or the 8th turn |
| Fast replies | **Median reply under 4 seconds** | Time from pressing **Send** until the shopkeeper’s Marathi + Hindi reply appears (also note when the voice note becomes playable) |
| They want more | **At least 4 of 5 would play again** | Count **Yes** answers to “Would you play again?” (count Maybe/No as not Yes) |

Also watch for comprehension: can the player explain the goal, understand the Hindi meaning under each reply, and say one Marathi phrase with confidence?

## Who to recruit

- 5 Hindi speakers who are **new to Marathi** (or complete beginners) and did not help build Mol-Bhav.
- At least 3 of the 5 on a **phone** (the game is mobile-first); the rest can use a laptop.
- Mixed comfort with typing and voice is ideal — note which input each player uses.

## Before each session (facilitator, ~2 minutes)

1. Ask for verbal consent: “This is a hackathon prototype. I’ll take notes on how it goes. Nothing is saved to an account; rounds live on the server for about an hour. Please don’t type or say real personal information. Is it okay if I note what happens and your answers?” Record Yes/No.
2. Open the **HTTPS** site (or `http://localhost:5173` on your own laptop) and let the first screen load. If the host sleeps when idle, wait until the stall opening appears, then press **New round** once as a warm-up.
3. Hand the device to the player. Read the opening sentence below. Do **not** coach during the round beyond reminding them that the **Hint** button exists if they get stuck.
4. On a laptop, open DevTools → Network before the first turn (optional) or keep a stopwatch handy. On a phone, use a stopwatch on a second device — timing one or two replies per player is enough.

## Opening words to the player (read once)

> “This is Mol-Bhav, a voice game for learning Marathi by bargaining. You speak Hindi, and you practise Marathi. You’ll bargain with Ramu Kaka at a vegetable stall — try to get the lowest price you can in up to 8 turns. You can hold the mic button and speak, or type your line. Each reply comes in Marathi with a Hindi meaning underneath, and there’s a Hint button if you’re stuck. Finish the round however you like — a deal, walking away, or using all 8 turns.”

## Task A — Vegetable stall round (about 6 minutes)

1. Start the stopwatch when the player presses **Send** (or releases the mic and confirms with **Send**) for the first turn. Stop it when Ramu Kaka’s Marathi + Hindi bubble **appears**. Record each timed turn as `reply_s` (e.g. `0.8`). If a voice note is used, separately note roughly how long after Send the Play button / audio is ready (`voice_s`) — the reply itself should stay under 4 s.
2. Let the player finish **one full round** — a deal, a walk-away, or the 8th turn. Do not suggest lines unless they ask for help; if they ask, point to **Hint**.
3. Note:
   - Ending: `deal`, `walk-away`, or `8 turns`
   - Turns used; deal price and opening price (₹40/kg); did any price confuse them?
   - Did they use **Hint**, **Use this line**, **Another hint**, voice input, or **Play** on a voice note?
   - Scorecard total and whether they understood the Hindi summary and **Three better phrases**
4. If anything breaks or looks confusing, write one line in **Notes / blockers** with the exact step (do not screenshot `server/.env` or any key).

## Task B — Auto driver scene (optional, about 3 minutes)

If time allows, ask them to tap **02 Auto driver** in the header and play 2–3 turns:

- Did they notice the scene changed (Santosh Bhau at Shivaji Nagar auto stand, ₹120 per trip, Deccan trip, loading line “Opening Santosh Bhau’s stand…”)?
- Did switching scenes clear the old round and starters, and did the price/fare wording make sense (`per trip`, `Auto ride · 1 ट्रिप (trip)`)?
- Finish the round if time allows and check whether the auto scorecard (`/trip`, `Same stand`, Santosh Bhau phrases) reads clearly.

## Post-round questions (read exactly, write answers in their words)

1. “In your own words, what was the goal of the game?”
2. “What was confusing or broken, if anything?”
3. “Would you play again?” — **Yes / Maybe / No** — “Why?”
4. “Did you feel more confident saying any Marathi bargaining phrase after playing?” — Yes / A little / No (optional)
5. “How easy was it to use, from 1 (hard) to 5 (easy)?” and “How fun, 1 to 5?” (optional)

## Results table (fill in by hand after each session)

| Player | Device / browser | Mic or typing? | Scene(s) played | Finished? (Y/N) | Ending | Turns | Deal vs opening | Reply times (s) | Voice ready (s, optional) | Score | Play again? (Y/M/N) | Ease /5 | Fun /5 | Notes / blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | | | | | | | | | | | | | | |
| P2 | | | | | | | | | | | | | | |
| P3 | | | | | | | | | | | | | | |
| P4 | | | | | | | | | | | | | | |
| P5 | | | | | | | | | | | | | | |

## Summary after all 5 sessions

| Metric | Target | Result | Pass? |
| --- | --- | --- | --- |
| Players who finished a round | 5 of 5 | **pending (not tested yet)** | — |
| Median reply time (Send → Marathi + Hindi reply) | under 4 s | **pending (not tested yet)** | — |
| Median time until voice note is ready (optional) | under 4 s | **pending (not tested yet)** | — |
| Would play again (“Yes”) | at least 4 of 5 | **pending (not tested yet)** | — |

**How to compute the median:** list every timed `reply_s` value you recorded, sort them from smallest to largest, and take the middle value (for an even number of timings, average the two middle values). If one player’s timing was clearly a network/test-device problem, keep it in the notes but say so next to the result.

## If something fails during a test

| What happened | Quick check | What to note |
| --- | --- | --- |
| Page is slow to open the first time | Free hosts may sleep when idle — open the site a minute early and press **New round** after it wakes | Hosting cold-start time |
| Mic does not record | The browser only allows the mic on **HTTPS** or `localhost`; check the address bar permission prompt | Device, browser, URL scheme |
| “Sarvam is rate-limiting requests” / busy message | Wait a few seconds and press **Try again** — the typed line is kept | Time and message |
| Reply sounds wrong / price wrong | The price must always be code-set; note ask before/after and the exact reply | Screenshot of the bubble (no terminal/keys) + timestamp |
| Scene switch looks stuck | The picker disables while starting/sending; wait for the loading card to finish | What was on screen |
| Round disappeared / “expired” | Server restarted, the host spun down, or the round was over an hour old — press **New round** | Approximate minutes since opening |
| Page errors or blank screen | Open `/api/health` — it should show `ok: true` and all four `*Configured: true` (never share `server/.env`) | Screenshot + browser console text |

## After testing

- Fill the summary table, then update the README’s Milestone 8 notes with the real numbers and the top 2–3 fixes the sessions revealed.
- If a fix changes code, rerun the matching automated suites before retesting with a player.
