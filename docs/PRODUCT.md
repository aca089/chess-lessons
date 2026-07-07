# Product definition

Owned by the user + planning model. Implementation agents: read, don't restructure (see AGENTS.md guardrails).

## Problem

Chess players can play hundreds of games without understanding the recurring weaknesses preventing improvement. Existing tools (Chess.com game review, generic puzzles, lessons) explain single games well but never build a longitudinal, personalized picture of the player. Players repeat the same mistakes and study content unrelated to what is actually costing them rating.

## The question the product answers

> Based on how I actually play chess, what is preventing me from getting better, and what should I do next to improve?

The user should never have to know which chess topics to study. Diagnosis is the product's job.

## Thesis

The differentiator is the diagnosis layer: turning engine analysis across many games into a ranked list of named, evidenced, trainable weaknesses ("leaks") — plus drills generated from the player's own mistakes. Puzzles, plans, and progress charts are commodity; the diagnosis and the personal provenance of the training material are the moat.

## Target user (v1)

Chess.com Rapid players, roughly 600–2000 rating. Initial user: the product owner himself.

## UX flow (MVP)

1. **Start** — single text field for a Chess.com username. No signup, no email wall, no onboarding questions. Public data in, diagnosis out.
2. **Analysis** — progressive, newest games first. Progress bar with games-analyzed count and ETA. Early signals surface as they are detected ("6 blunders on moves under 10 seconds so far"). Report unlocks at ~25 analyzed games while analysis continues. Everything persists to IndexedDB immediately, so closing the tab pauses rather than loses work.
3. **Report** — all detected leaks, ranked, with the top ones emphasized. Each shows: plain-language name, specific evidence count, estimated Elo cost, confidence ("early signal" when below full confidence). Tapping a leak shows the actual positions from the user's games. This screen is the "oh no, that is exactly what I do" moment the product hinges on.
4. **Drills** — a daily queue that is never empty: cards generated from the user's own mistakes first, topped up with curated practice positions matching their current leaks. Game-sourced cards carry a provenance line ("From your game on 12 Jun — you played Qxb2 here and lost"); practice cards are visibly marked as practice. Every drill teaches: solving or failing it produces an explanation of why the best move works and why the played move loses.
5. **Return visit** — new games fetched and analyzed in under a minute, report deltas shown ("fast-move blunders down 40% over your last 30 games"), today's drills ready. Target session: a two-minute check-in after playing.

## Navigation model (revised 2026-07-06, owner feedback)

- **Name**: the product is called **Chess X-Ray** (was "Chess Leak Finder"; changed by owner request, applied by T036).
- **Desktop (≥768px)**: persistent left sidebar — app name, then Analyze / Report / Drills, with a profile block at the bottom (active username + rating, menu: switch user, re-sync). No top tab bar.
- **Mobile (<768px)**: bottom tab bar with the three destinations; slim top bar with app name and a profile chip opening the same switch menu.
- **Onboarding is an entry state, not a destination.** There is no "Start" tab. `/` shows onboarding only when no active profile exists; otherwise it redirects to the report (or the analyze screen while the initial backfill is running).
- **Switching users is always reachable** via the profile block/chip, lists existing local profiles, and never destroys another profile's data (ADR-0006).

## Product principles

- **No signup before value.** The username-only entry is a structural advantage; protect it.
- **Confidence, not silence** (revised 2026-07-06, owner decision). Surface a leak from 2 samples onward, but label it honestly: exact evidence counts always visible, "early signal" below full confidence. The report shows every detected leak, ranked — not a top-3 cutoff. Suppression is reserved for single-sample detections ("collecting evidence").
- **Teach, don't just grade** (added 2026-07-06, owner decision). Every drill explains: why the best move works and why the player's actual move fails, in plain language derived from engine lines and motifs. A drill that only says right/wrong is a puzzle, not training.
- **Rating-band realism.** Diagnosis is weighted by what actually costs points at the user's level; a 900-rated player is never told to study rook endgame theory while hanging pieces.
- **Measure inputs, not Elo.** Progress is reported on leak metrics (blunder rate, motif miss rate), which training actually moves; Elo is too noisy.
- **Provenance everywhere.** Training material is motivating because it came from the user's own games; the UI must always say so.

## Out of scope for MVP

Generated lessons/explanations, opening repertoire building, weekly plan scheduling, accounts/sync across devices, other time controls (Blitz/Bullet/Daily), other platforms (Lichess), coach/social features, monetization.
