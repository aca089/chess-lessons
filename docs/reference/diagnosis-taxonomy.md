# Diagnosis taxonomy — v1 spec

The contract for `src/lib/diagnosis/`. Owned by the user + planning model; implementation agents propose threshold changes via ADR, with evidence from real games. Every number here is a starting heuristic expected to be tuned at M1.

## Win probability, not raw centipawns

All error detection uses win-probability drop, which handles already-won/lost positions correctly (a -2 → -4 slide in a lost game is not a new error; a +8 → +2 drop in a won game is).

```
winP(cp) = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)      // 0..100, lichess formula
mate in N  → winP = 100 (or 0), regardless of N
drop(move) = winP(before, mover's perspective) - winP(after)
```

Error grades: **inaccuracy** drop ≥ 10 · **mistake** ≥ 20 · **blunder** ≥ 30.

## Game phase tagging

- **Opening**: plies 1–20, extended while the position is still in the game's ECO line.
- **Endgame**: total non-pawn material (Q=9, R=5, B=N=3, both sides summed) ≤ 12.
- **Middlegame**: everything between.

## Error event record

Every mistake/blunder becomes an event: `{ gameId, ply, fenBefore, userMove, bestLine, drop, phase, clockBefore, timeSpent, motif?, materialSignature? }`. Events are the atoms; leaks are aggregations of events.

## Leak types (v1)

| # | Leak | Detection rule | Full confidence at |
|---|---|---|---|
| 1 | Fast-move blunders | blunder with `timeSpent < 10s` AND `clockBefore > 25%` of base time | 5 events |
| 2 | Time-pressure errors | mistake+ with `clockBefore < 10%` of base time; also count losses on time in positions with winP ≥ 50 | 5 events |
| 3 | Hanging pieces | blunder where best reply wins a piece (≥3 pts) with a single capture of an undefended/underdefended piece | 5 events |
| 4 | Missed tactics (per motif) | opponent's previous move or position allowed a tactic (engine best line wins ≥2 pts or mates) that user did not play; classified by motif (below) | 4 events per motif |
| 5 | Conversion failure | game reached winP ≥ 85 (sustained 2+ moves) but result ≠ win | 4 games |
| 6 | Opening leak (per ECO family) | ECO family (first 3 chars) with ≥5 games AND (avg winP at ply 20 ≤ 40 OR score ≤ 30%) | 5 games |
| 7 | Endgame leak (per material signature) | endgame entered with winP ≥ 60 but game not won, grouped by signature (R-endings, pawn endings, minor-piece, Q-endings) | 4 games |
| 8 | Tilt | games started < 10 min after a loss have avg winP-drop-per-move ≥ 1.5× the player's baseline | 8 game pairs |

**Reporting floor (owner revision 2026-07-06): 2 of the leak's sample unit** (2 events for leaks 1–4, 2 games for 5–7, 2 game pairs for 8). Any detected leak at or above the floor appears in the ranked report — the report shows **all** such leaks, not a top-3 cutoff. Leaks below the "full confidence at" column carry an **early signal** label with their exact sample count. Detections below the floor (a single event/game) go to the "collecting evidence" section. The prior behavior (suppress below 4–8 samples) was revised by owner decision: surface early, label honestly.

## Motif classification (leak 4)

Classify from the deep-pass best line at the position before the miss, checked in order: **mate pattern** (line ends in mate; back-rank if mating move is a heavy piece on the opponent's home rank) → **fork** (one piece attacks 2+ pieces of value after the key move) → **pin/skewer** (attacker aligned through two pieces on a ray) → **discovered attack** (moving piece unveils an attack by a piece behind it) → **trapped piece** (piece has no safe squares) → **material capture** (fallback). Implement as pure functions on chess.js positions; each motif checker gets exhaustive unit tests from fixture positions.

## Ranking: estimated Elo cost

```
pointsLostPerGame(leak) = Σ min(drop, 100 - opposing winP floor) / 100 / totalGames   // capped score loss
eloCost(leak) = -400 * log10(1 / (0.5 + pointsLostPerGame) - 1)                        // Elo equivalent of that score deficit
```

Rank by `eloCost × bandWeight`. Band weights (player rating): under 1000 — leaks 3,1 ×1.5, leaks 6,7 ×0.5 · 1000–1400 — leaks 3,4,1 ×1.2 · 1400–1800 — all ×1.0 · over 1800 — leaks 6,7,5 ×1.2. Rationale: prescribe what pays at the player's level.

## Confidence

`confidence = min(1, samples / (2 × fullConfidenceMin))`, displayed as low/medium/high (<0.5 / <0.8 / ≥0.8); below the full-confidence minimum the UI additionally shows the "early signal" label. The report shows evidence counts and date range always — claims must be auditable by the user tapping into real positions. Delta and trend computations (T018/T020) keep their own per-window minimum samples: a claim that a leak *changed* needs more data than a claim that it *exists*, and that asymmetry is deliberate.
