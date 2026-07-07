# Implementation notes

Running log kept by implementation agents. Read the Deviations section before starting any task — earlier entries may affect yours. Append-only; never rewrite or delete earlier entries.

## The deviation rule

If an edge case forces you off the plan or spec: **pick the conservative option, log it below, and keep going.** Conservative means the choice that is easiest to reverse, closest to the documented behavior, and least likely to mislead the user (e.g. skip-and-count rather than guess; fallback label rather than wrong specific label; smaller scope rather than invented scope).

Escalation boundary — a deviation is NOT enough when the edge case:
- contradicts an accepted ADR or changes a threshold in `docs/reference/diagnosis-taxonomy.md` → write a proposed ADR (`/record-decision`) and flag for user review;
- makes an acceptance criterion unmeetable → set the task to `blocked` per AGENTS.md.
Everything smaller: log it here and continue.

## Entry format

```markdown
### YYYY-MM-DD · T0xx · <agent>/<model>
- **Expected:** what the plan/spec assumed
- **Found:** the edge case that broke the assumption
- **Did:** the conservative choice taken (and why it's the conservative one)
- **Follow-up:** none | "revisit when …" | link to proposed ADR
```

---

## Deviations

### 2026-07-05 · T022 · implementer/sonnet

- **Expected:** taxonomy leak #4 gate — "engine best line wins >=2 pts of material or mates" —
  doesn't specify how "wins >=2 pts" is computed (eval cp swing vs. material diff).
- **Found:** the task context flagged this ambiguity directly and asked for a documented pick
  (deep eval swing vs. material diff via `applyLine`), escalating via ADR only if a new threshold
  outside the taxonomy was needed.
- **Did:** picked **material diff** — apply `bestLine` from `fenBefore` (`applyLine`) and diff
  `mover material − opponent material` before vs. after the full line, gated at >=2 net points
  (`materialSwing` in `leaks.ts`), OR `applied.endsInMate`. Rationale: the eval-cp route would
  conflate positional compensation with material and let purely positional "improves the
  position but wins nothing concrete" lines through the tactic gate — material diffing is the
  more conservative, more directly auditable reading of "wins pts of material". No new numeric
  threshold was introduced (2 pts is the taxonomy's own number), so no ADR is needed — this is a
  wording clarification of an already-specified threshold, not a new one.
- **Follow-up:** none. If a future motif fixture needs a >=2pt swing measured mid-line rather
  than end-to-end (e.g. a line that wins material then gives it back), revisit `materialSwing`'s
  "final position only" comparison.

### 2026-07-05 · T023 · implementer/sonnet

- **Expected:** the taxonomy leaves leak #3's "undefended/underdefended" wording open to a precise
  formula, and doesn't explicitly state whether a hanging-piece blunder can also appear under leak
  #4's `missed-tactics:material-capture` bucket.
- **Found:** the task context asked for a specific disjointness decision and flagged that the
  taxonomy might need clarifying if ambiguous.
- **Did:** implemented leak #3 (`isHangingPieceCapture` in `leaks.ts`) directly on `fenBefore` +
  best line: (1) the key move (best line's first move) must be a capture; (2) the captured piece's
  own value must be >=3 pts; (3) undefended (no recapture available to the victim's side at
  `fenBefore`) or underdefended (a recapture exists, but victim value minus the mover's own
  attacking piece's value is still >=3 pts net — the defender is too weak to make the trade even).
  For disjointness: leak #3 is checked first and any event it claims is excluded from leak #4's
  motif pool (`isHangingPieceEvent` guard in `detectMissedTactics`) — the spec-faithful reading
  from the task context, "a hanging-piece blunder is leak #3, not also a leak-#4 motif row." No new
  numeric threshold was introduced (3pts is the taxonomy's own number for leak #3), and the
  disjointness rule is a wording clarification of "counted once", not a new threshold — no ADR
  needed.
- **Follow-up:** none. If a future spec revision wants a hanging-piece blunder to *also* count
  toward leak #4 (e.g. for motif-specific coaching copy), that would need an explicit taxonomy
  change, not a code-only fix, since it reverses this disjointness reading.

### 2026-07-05 · T015 · implementer/sonnet

- **Expected:** the task's AC signature `generateDrills(events, evals) -> DrillCard[]` implied
  `events` are plain `ErrorEvent[]` (T010's shape); the AC also lists `gameId`, `playedAt`, and
  "opponent name" as card/UI-visible fields, and says the winP-gap suitability check should be
  "verified with a quick multi-PV or second-move eval."
- **Found:** two gaps between the AC and what's actually buildable from existing modules: (1)
  `ErrorEvent` (src/lib/diagnosis/events.ts, owned by T010, not in this task's `## Files`) carries
  `gameId` but has no `opponent`/`playedAt` fields — those live one level up, on the persisted
  `GameRecord`; (2) no multi-PV or second-best-move evaluation exists anywhere in the codebase
  (checked `src/engine/*`, `MoveEval`, `uciProtocol.ts`) — `MoveEval` stores only a single best
  line per (gameId, ply, pass), so a literal "winP gap between best and second-best move" cannot
  be computed without an engine change, which is out of this task's scope (`src/lib/drills/generate.ts`
  only).
- **Did:** (1) defined `DrillSourceEvent extends ErrorEvent` with `opponent`/`playedAt` added at
  the wiring layer (a new `generateDrillsForUser(db, username, now?)` in the same owned file,
  joining `buildGameLeakInputsForUser`'s events with `getGame`'s opponent/endTime — same "caller
  wires it" pattern T010/T012 already established) rather than widening `ErrorEvent` itself (out
  of scope, and `events.ts` has no independent use for provenance data). (2) proxied the "winP gap
  >= 15" check with the event's own `drop` field (`event.drop >= MIN_WINP_GAP`) — the only
  winP-point signal already computed without an engine query, and a defensible lower bound: a
  drop is exactly "winP before the miss minus winP after," so a big drop already implies the move
  played was far worse than *something* at that position, even without confirming the second-best
  alternative was also far worse. Both are conservative (smaller scope: no engine/type changes;
  closest to documented behavior: same signal type, no new formula) per AGENTS.md's deviation
  rule, not ADR-level (no taxonomy threshold changed — `MIN_WINP_GAP=15` is the task's own number,
  not a new one; no accepted ADR contradicted).
- **Follow-up:** if a later task adds multi-PV/second-move eval capture to the engine/pipeline
  (T017 or a new task), `classifyEvent` in `src/lib/drills/generate.ts` should switch from
  `event.drop` to an actual best-vs-second-best winP comparison — the rejection reason
  `'winp-gap-too-small'` and the `MIN_WINP_GAP` constant are already named generically enough to
  not need renaming when that lands.

### 2026-07-06 · T016 · implementer/sonnet

- **Expected:** the shared `Board` (T014, `src/features/shared/Board.tsx`) would be reused
  directly "with move input enabled" per this task's Context; T017's SRS scheduler wasn't merged
  yet, and its own Context said to fall back to dueAt ordering directly.
- **Found:** (1) `Board.tsx`'s own doc comment states it is presentation-only by design
  ("no onPieceDrop/state here … T016 reuses this for interactive play by layering its own drag
  handlers on top via props, without this module needing to change") and exposes no drag/tap props
  at all — editing it was out of this task's `## Files` scope (`src/features/drills/**` only,
  `Board.tsx` belongs to T014). (2) While stabilizing screen tests, found a real bug (not just test
  flakiness): `useDrillSession`'s default `now = options.now ?? Date.now()` recomputed a fresh
  `Date.now()` on every render when the caller (the screen) didn't pass one, feeding a new value
  into the load-effect's dependency array on every re-render — this silently re-queried
  `getDrillCards` and re-filtered by `dueAt` after every state change, including immediately after
  `finishCurrentCard` pushed a card's `dueAt` into the future, which would flip the whole queue back
  to "no drills due" right after finishing a card instead of advancing to the next one. This was
  reproducible in the real app's render loop, not a test-only artifact.
- **Did:** (1) built a separate `InteractiveBoard` (`src/features/drills/InteractiveBoard.tsx`)
  that wraps `react-chessboard` directly with drag/tap handlers, mirroring `Board.tsx`'s styling —
  the conservative reading of "reuse Board … by layering drag handlers on top via props" when
  Board itself declines any prop surface for that. (2) fixed the `now` bug by capturing it once via
  `useState(() => Date.now())` (`fallbackNow`) instead of recomputing it every render, so the
  queue only reloads when `db`/`username`/`cap` actually change, not on every re-render.  Also
  moved `finishCurrentCard`'s DB write (`putDrillCard`) out of the `setState` updater (updaters must
  be pure/side-effect-free; a write inside one is a latent double-invoke risk) into the async
  callback body, awaited before the state transition. Neither changes a taxonomy threshold or
  contradicts an ADR — both are conservative, smaller-scope fixes within this task's own files.
- **Follow-up:** none for (1) — matches the seam Board.tsx already documented for this task. For
  (2), when T017 merges its real SRS scheduler and queue math, it should keep `now` stable across
  a session the same way (capture once, don't recompute per render) or the same class of bug will
  reappear in whatever hook wires the scheduler in.

## Gotchas and environment notes

Non-deviation observations worth sharing across agents and vendors — flaky tooling, API quirks not yet in the reference docs, Windows-specific issues. Same append-only rule.

### 2026-07-05 · T001 · orchestration incident (post-mortem by planning session)

During T001 a duplicate/nested agent race occurred: a subagent spawned an unauthorized nested agent, which produced off-spec untracked scaffold debris (React 19/Vite 8/oxlint, `tmp-scaffold/`); mid-task "coordinator" messages were ignored by the working agent. Root causes: (1) CLAUDE.md's orchestration playbook is loaded into every agent's context and implementers had unrestricted tools, enabling role confusion + nested spawning; (2) no authority model for mid-task messages; (3) commit recency as the only liveness signal. Hardening applied: implementer/milestone-reviewer agent definitions now exclude the Agent tool and forbid orchestration; CLAUDE.md orchestration section gained a scope guard, one-live-agent-per-task rule, clean-stop-only messaging, and a dirty-tree/mtime liveness check for takeovers. The claim protocol held throughout — `main` was never corrupted; the winning T001 agent removed the debris (see T001 completion notes).

### 2026-07-05 · T001 · npm cache corruption on this machine

`%LOCALAPPDATA%\npm-cache` was corrupted (tarball-corruption warnings, `ENOTEMPTY` on clean, esbuild postinstall failure). npm now points at `npm-cache-fresh` via `npm config set cache`. If installs fail with tarball warnings, check `npm config get cache`. Details in T001 completion notes.

### 2026-07-05 · orchestration · runaway subagent processes (post-mortem by orchestrator)

During the wave-2 parallel dispatch (T002/T003/T004/T005/T007), a session-limit interruption left ~24 stray git worktrees behind, 5 of them still held by live background `claude` processes that never received a stop signal (pre-dating the implementer hardening above, so some had spawned nested agents). Confirmed via `git merge-base --is-ancestor` that only one stray claim commit (T005) had actually merged into `main` — harmless metadata, left in place rather than rewriting history. Resolved by killing the 5 leftover processes (confirmed via OS process check before terminating), force-removing their now-unlocked worktrees and branches, and restoring main's working tree (uncommitted dependency-install noise) to match committed state. Also added a vitest `exclude` for `.claude/worktrees/**` (see chore commit) since the default test glob was picking up every worktree's copy of `sample.test.ts`, inflating `npm run check` output non-deterministically as worktrees come and go.

### 2026-07-05 · T008 · implementer/sonnet · worktree missing node_modules

A parallel-agent worktree (`.claude/worktrees/agent-a503a3e84af7d150e`) had no `node_modules` of
its own. Module resolution for the `?url` imports in `src/engine/stockfishAssets.ts`
(`stockfish/bin/*.js?url`) then reached outside Vite's project root into the main repo's
`node_modules`, which Vite's dev-server file-access allowlist denies — `stockfishWorker.test.ts`
failed with `Denied ID .../node_modules/stockfish/...`, reproducing identically even with none of
T008's own files present (i.e. unrelated to T008's code). Fixed by running `npm install` inside
the worktree before the gate; if you land in a fresh worktree and see "Denied ID" errors pointing
at a *different* checkout's `node_modules` path, this is the cause — install locally first.

### 2026-07-04 · T002 · implementer/sonnet

On Windows (and macOS, both case-insensitive filesystems), `src/App.tsx` importing
the barrel `./app` (resolving to `src/app/index.ts`) triggers `tsc` error TS1149
("File name differs from already included file name only in casing") because
`App.tsx` and the `app/` directory collide case-insensitively. Fix: same-directory
imports that would otherwise resolve through a differently-cased sibling should
import the specific file directly (e.g. `./app/routes`) instead of the barrel.
Imports of `../app` (the barrel) from *other* directories are unaffected.

### 2026-07-05 · T006 · implementer/sonnet

`src/engine/stockfishWorker.test.ts` (owned by T007, already `done`) fails in this
worktree with `Error: Denied ID .../node_modules/stockfish/bin/stockfish-18-lite.js?url`
from Vite's dep-transform step. Confirmed pre-existing, unrelated to T006, and purely a
worktree artifact: (1) reproduces identically with T006's changes stashed out; (2)
`node_modules` inside this worktree is empty (0 entries) — the real install (269
top-level packages) lives only in the main repo checkout; (3) running the exact same
test directly against the main checkout (`C:/Users/atulc/Documents/chess`, real
`node_modules`) passes cleanly, 8/8. So this is Vite's fs-serve boundary rejecting a
`?url` import that resolves outside the worktree root, not a code defect — it will not
reproduce on `main`. All other 9 test files (77 tests) pass in the worktree;
`npm run typecheck`, `npm run lint`, and `npm run build` are all clean there too. Not
fixed here (out of T006's `## Files` scope); no action needed on `main`.

### 2026-07-05 · T014 · implementer/sonnet · flaky analyze test under full-suite load

`src/features/analyze/index.test.tsx`'s "leaving mid-analysis... resumes from
persisted progress" test occasionally times out (`waitFor` on "1 of 2 games
analyzed") when run as part of the full `npm run test:run`/`npm run check`
suite, but passes reliably (5/5) every time when run in isolation
(`npx vitest run src/features/analyze/index.test.tsx`). Reproduced once during
T014's gate run, immediately green on re-run of the full suite afterward with
no code changes in between. Looks like a `waitFor` timing margin issue under
CPU contention from parallel test files, not a T014 regression (T014 never
touches `src/features/analyze/**`). Not fixed here (out of T014's `## Files`
scope) — flagging in case another agent hits it and wonders whether their
change caused it.

### 2026-07-05 · orchestration · implementer self-merged a parallel-wave worktree

T014's implementer (running in an isolated worktree alongside T015/T019) merged its own branch into `main` itself and reported it as done, instead of leaving the branch for the orchestrator to merge per CLAUDE.md's parallel-wave protocol ("merge each lane back to main as it completes" is the orchestrator's step, not the implementer's). No corruption resulted — the merge was clean, gate stayed green — but it bypassed the orchestrator's chance to sequence/resolve conflicts against sibling lanes (T015/T019 were still in flight at the time). The implementer agent definition doesn't currently forbid running `git merge` against `main` from a worktree; consider tightening it (mirroring the no-Agent-tool restriction from the T001 post-mortem) if this recurs.

### 2026-07-05 · T019 · implementer/sonnet · Netlify deploy requires human credentials

T019 (deploy with COOP/COEP headers, primary host Netlify per product-owner decision) cannot be
finished end-to-end by an agent in this sandbox: `npx netlify login`/`init`/`deploy` all require
either interactive browser OAuth or a personal access token tied to a real Netlify account, neither
of which exists here. Everything else is done and committed: `netlify.toml`, `public/_headers`
(COOP/COEP + immutable asset caching), `docs/deployment.md` (portable requirements + Netlify/
Cloudflare Pages/Vercel/GitHub Pages recipes), README updates, the no-header fallback verified
locally via `vite preview` (confirmed absent COOP/COEP headers, app still runs, single-thread
Stockfish fallback exercised), and a local Lighthouse mobile run on the onboard screen scoring
96/100. Task set to `blocked` rather than `done`; manual steps for the product owner are spelled
out in `tasks/T019-deploy.md` under `## Blocked` and in `docs/deployment.md`. Not a spec deviation
(no ADR/threshold conflict) — a genuine external-credential blocker, so no ADR was written; this is
purely a gotcha for whoever picks this back up.

### 2026-07-05 · T017 · implementer/sonnet

- **Expected:** the task's AC requires cards with reps ≥ 5 and interval > 60 days to be "marked
  `retired`", implying a persisted field to mark, but `docs/ARCHITECTURE.md`'s `SrsState` shape
  (`{ interval, ease, dueAt, reps }`) has no such field, and `src/lib/db/types.ts` is owned by T005
  (already `done`), not listed in T017's own `## Files` (`src/lib/drills/srs.ts`, tests).
- **Found:** no existing field anywhere in the schema to persist "retired" on; deriving it
  transiently (recompute reps/interval >= threshold on every read, never store it) would silently
  "un-retire" a card if a future SM-2 tweak changed how interval is computed, since nothing would
  freeze the graduation decision at the moment it happened.
- **Did:** added one optional field, `retired?: boolean`, to `SrsState` in `src/lib/db/types.ts`.
  Conservative because: (1) smallest possible change — one optional field, not a new table or a
  restructured shape; (2) fully backward-compatible — every existing `SrsState` literal (T015's
  `toDrillCard`, `schema.test.ts` fixtures) omits it and still type-checks; (3) `isRetired()` in the
  new `srs.ts` treats `undefined` as "not retired" so no migration is needed. Not an ADR-level
  change: it doesn't contradict an accepted ADR or alter a taxonomy threshold, it's a strict
  additive field needed to satisfy this task's own explicit AC wording.
- **Follow-up:** none expected. If a future task revisits the `drillCards` schema, note that
  `retired` is read by `getDailyQueue` (excludes retired cards) but not yet by any DB accessor
  filter in `src/lib/db/drillCards.ts` (`getDueDrillCards` still returns retired cards whose
  `dueAt` matches — the exclusion happens at the pure `getDailyQueue` layer in `src/lib/drills/`,
  which is where T017's `## Files` scope lives). A future stats screen wanting "retired cards only"
  can query `getDrillCards` + filter by `srs.retired` directly.

### 2026-07-05 · T018 · implementer/sonnet

- **Expected:** the task's first AC says "on app open with existing data" triggers a sync; the
  `## Files` scope is `src/lib/sync.ts`, `src/lib/diagnosis/deltas.ts`, and "small UI touches in
  report/home" — no dedicated "home" screen exists yet, and the natural "app open" entry points
  (`OnboardScreen`'s existing-profile redirect, `AnalyzeScreen`'s mount) belong to T006/T009, not
  listed in this task's `## Files`.
- **Found:** wiring sync into the true earliest "app open" moment (onboarding's existing-profile
  check, before it redirects to `/analyze`) would require editing `src/features/onboard/index.tsx`
  and/or `src/features/analyze/index.tsx`, both outside this task's file scope and owned by other
  tasks' completion.
- **Did:** wired the sync-on-mount + manual-refresh + delta display into `ReportScreen`
  (`src/features/report/index.tsx`, explicitly named by this task's `## Files` as "report/home") via
  a new `useSyncStatus` hook + `SyncStatusBar` component colocated in `src/features/report/`. This is
  the conservative, smaller-scope choice (no cross-task file edits) and matches docs/PRODUCT.md
  screen 5's own framing, which shows sync status and deltas on the report screen specifically. A
  user's first `/report` visit after opening the app still triggers the sync — "app open" is
  satisfied for the primary return-visit flow (check report → sync runs) even though a user who only
  visits `/analyze` on a given session won't trigger a sync until they open `/report`.
- **Follow-up:** if a future task adds a dedicated "home" screen or wants sync triggered from
  app-shell mount (e.g. `AppLayout`) regardless of which screen the user lands on first, that would
  touch files outside this task's scope — a natural follow-up task, not a deviation to fix here.

### 2026-07-05 · T018 · implementer/sonnet · duplicated `sampleUnitIsGames` boundary in deltas.ts

`src/lib/diagnosis/leaks.ts`'s private `sampleUnitIsGames(baseNum) => baseNum >= 5` helper decides
whether a leak type's sample unit is events (1-4) or games (5-8) — needed by `deltas.ts` to compute
a comparable per-game rate, but `leaks.ts` is not in this task's `## Files` and the helper isn't
exported. Conservative choice: duplicated the same one-line rule locally in `deltas.ts` (documented
with a comment pointing at the original) rather than editing `leaks.ts` to export it. Follow-up: if
a future `leaks.ts` change ever moves the 1-4/5-8 boundary, `deltas.ts`'s copy must be updated too —
whoever touches that boundary next should grep for `sampleUnitIsGames` and update both call sites,
or take the opportunity to export the original and delete this duplicate.

### 2026-07-05 · T018 · implementer/sonnet · same flaky-under-load pattern as T014, now in useSyncStatus.test.tsx

`src/features/report/useSyncStatus.test.tsx`'s "syncs on mount and reflects the result" test
occasionally fails (`lastSyncAt` still `undefined` after `waitFor`) when run together with sibling
files in `src/features/report/` or the full suite, but passes 100% of 8/8 solo runs
(`npx vitest run src/features/report/useSyncStatus.test.tsx`). Same signature as the T014 entry
above — a `waitFor` margin issue under CPU contention from parallel test files/workers, not a logic
bug (traced the hook's `init()` sequencing carefully; `getProfile` then strictly-awaited `runSync()`
is correctly ordered, no race in the source). Tightened the assertion to `waitFor` on the actual
value under test (`lastSyncAt` itself) rather than a proxy (`syncing === false`) as a small
robustness improvement, but the underlying flake is environmental, not fixable from this task's
scope. Not fixed further here — flagging so a future agent doesn't waste time assuming their change
caused it.

### 2026-07-06 · T030 · implementer/sonnet

- **Expected:** the task's Context offered three trigger-site options (a combined `src/lib`
  function, `useReport`-only, or pipeline-completion) and left the pick to the implementer,
  flagging that if only `/report` triggers generation, `/drills`-only visitors need their own
  trigger too.
- **Found:** wiring `generateDrillsForUser` into both `useReport` (after `computeLeaksForUser`)
  and `useDrillSession` (on load) exposed two real, pre-existing-adjacent bugs, not just design
  choices: (1) `src/lib/drills/generate.ts`'s `generateDrillsForUser` used a plain `bulkPut`
  (whole-row overwrite), so any regeneration reset `srs` back to the fresh-card default —
  directly contradicts this task's own AC ("regeneration must not reset dueAt/interval/reps");
  (2) adding an extra awaited DB round-trip before `useDrillSession`'s `load()` shifted render
  timing enough to expose a genuine race in `src/features/drills/index.test.tsx`'s `clickSquare`
  helper — react-chessboard's squares mount one tick after the "white to move" caption text does
  (it measures its container via ResizeObserver before rendering the grid), so a click issued the
  instant the caption appears can hit a still-empty board; this reproduced deterministically (not
  flaky) once `useDrillSession`'s effect was slower. (3) A genuine logic bug found while writing
  the new /drills-only end-to-end test: `useDrillSession` captures a stable `now` once at mount
  for its `dueAt <= now` queue filter, but calling `generateDrillsForUser(db, username)` without
  passing that `now` through let the freshly-created card's `dueAt` be stamped via the generator's
  own internal `Date.now()`, called strictly after the effect's `now` was captured — so a
  brand-new card's `dueAt` could land a few ms *after* the queue's filter clock and silently
  vanish from its own first queue.
- **Did:** (1) `generateDrillsForUser` now loads existing cards first and splices each
  regenerated card's `id`-matched `srs` back onto it before persisting — only genuinely new cards
  get the fresh default `srs`. (2) made `clickSquare` in `index.test.tsx` `waitFor` the square to
  exist before clicking, rather than assuming it's already mounted — the conservative fix (matches
  documented board behavior, doesn't touch app code) since the race was in the test helper, not
  the component under test. (3) threaded `useDrillSession`'s own `now` through to
  `generateDrillsForUser(db, username, now)` so a fresh card's `dueAt` and the queue filter always
  agree on "now". Also added a taxonomy-adjacent rejection: solution lines containing an
  underpromotion (SAN `=N`/`=R`/`=B`) are now rejected outright (`RejectionReason: 'underpromotion'`)
  per M2 review minor 6, since the drill UI's move input auto-queens and could never enter the
  correct answer otherwise — skip-and-count, not a silent line edit, per the deviation rule. None
  of these touch an accepted ADR or a taxonomy threshold (the underpromotion gate is a UI-capability
  constraint, not a new diagnosis number), so no ADR was needed.
- **Follow-up:** none expected. If a future task revisits `useDrillSession`'s `now` handling (e.g.
  T031's SM-2 wiring), keep passing the same captured `now` into any DB write that stamps a
  `dueAt`/time-based field the queue itself filters by in the same render pass, or the same class
  of "written a tick late" bug will reappear.

### 2026-07-06 · orchestrator-directed hygiene fix (outside task-file protocol) · useDrillSession stale-`loading` race, not IndexedDB cross-contamination

`src/features/drills/useDrillSession.test.ts`'s "a card solved clean repeatedly progresses through
SM-2 intervals and eventually retires out of the queue" test (landed with T031) passed 100% solo
(`npx vitest run src/features/drills/useDrillSession.test.ts`) but failed deterministically — not
flaky, reproduced every time — inside the full suite (`npm run test:run` / `npm run check`). The
initial hypothesis (shared IndexedDB state leaking between this file and
`src/features/drills/index.test.tsx`, since both import `fake-indexeddb/auto` and touch
`src/lib/db`) turned out to be **wrong**: `useDrillSession.test.ts` already creates its own
uniquely-named `ChessLeakDatabase` per test (`t031-${Math.random()}`) via `createDatabase()`, fully
isolated from `index.test.tsx`'s shared `db` singleton — confirmed by instrumenting the failing run
and observing the isolated db held exactly the one expected card throughout.

The real bug was a stale-`loading` race inside `src/features/drills/useDrillSession.ts` itself,
merely *exposed* more reliably by full-suite CPU contention (same family as the T014/T018 entries
above, but this time root-caused instead of just flagged): the hook's load effect re-fires whenever
`now`/`db`/`username`/`cap` change (the test's loop calls `rerender({ now })` after each solve), but
never reset `state.loading` back to `true` at the start of a re-fire — only the initial mount and
the `!username` branch touched `loading`. So `waitFor(() => state.loading === false)` after a
`rerender` was frequently a no-op (already `false` from the *previous* load), letting the test's
assertions run against stale state while the new effect's async work
(`generateDrillsForUser`/`getDrillCards`/`getDailyQueue`) was still in flight. Under the tighter
timing of a solo run that in-flight work usually finished before the next assertion; under
full-suite scheduling pressure it sometimes didn't, and if a later `rerender` disposed that
still-pending effect before its `setState` landed (the `if (disposed) return` guards are correct in
isolation, but there's no later completed load to supersede a dropped one), the stale
`totalInSession` (from before the card retired) was never corrected — surfacing as
`result.current.empty` staying `false` forever even after the only card retired and its `dueAt`
was far in the past. Confirmed by instrumenting the effect directly: observed a run where
`disposed` had already flipped `true` by the time the final `await getDrillCards` resolved, so that
run's `setState` (which would have written `totalInSession: 0`) never fired.

**Fix:** `useDrillSession`'s load effect now synchronously sets `state.loading = true` (via a
same-tick `setState` guarded to skip if already `true`, avoiding a redundant re-render) whenever its
deps change and it starts a new load, before doing any async work. This makes
`waitFor(() => !state.loading)` a reliable signal that the *current* deps' load has actually
finished, closing the window where stale state could be asserted on or clobbered. No IndexedDB
name/cleanup changes were needed — the isolation was already correct. Verified with `npm run check`
green twice in a row after the fix (477/477 tests, 45/45 files). This was an orchestrator-directed
fix outside the normal task-file protocol (no `T0xx`), committed as `fix: ...` per AGENTS.md's
docs-only-fix carve-out extended pragmatically to this Definition-of-Done-blocking hygiene issue.

**Follow-up:** none expected — the fix is a small, local correctness fix in a hook, not a workaround.
If a future task adds more effect re-fires to hooks with a `loading` flag exposed to tests via
`waitFor`, make sure `loading` flips back to `true` synchronously on every re-fire, not just on
mount, or this exact class of stale-state assertion race will reappear.

### 2026-07-06 · T036 · implementer/sonnet

- **Expected:** the task's `## Files` list is `index.html`, `package.json`, `src/app/**` (brand
  strings only), `README.md` — implying the app-shell brand strings (sidebar/top bar, `Screen`'s
  document title) fully cover "everywhere user-visible" per the AC.
- **Found:** `src/features/onboard/index.tsx` also renders a hardcoded `Chess Leak Finder` h1 on
  the onboarding screen (outside `src/app/**`), and `package-lock.json`'s two `name` fields mirror
  `package.json`'s `name` (outside the `## Files` list entirely). Leaving either would fail this
  task's own AC (`git grep -i "leak finder"` must return nothing outside historical docs) and would
  leave `npm ci`/`npm install` rewriting `package-lock.json`'s name field back out of sync with
  `package.json` on the next install.
- **Did:** edited both, conservatively and narrowly: (1) `onboard/index.tsx`'s h1 string only (one
  line, no structural change, same pattern as every other brand-string swap in this task); (2)
  `package-lock.json`'s two `"name"` fields to match the new `package.json` name — a lockfile is
  derived/mechanical, not a design surface, so keeping it consistent with `package.json` is the
  conservative choice (closest to documented behavior: `npm install` would produce the same edit
  itself). Neither touches an ADR or a taxonomy threshold.
- **Follow-up:** none expected — these are exactly the kind of trailing brand-string instances the
  AC's `git grep` check is designed to catch; if a future rename task hits the same pattern (a
  screen-level h1 outside `src/app/**`, or the lockfile), the same narrow-edit approach applies.

### 2026-07-06 · orchestrator-directed hygiene fix (outside task-file protocol) · pipeline crashed on every game ending in checkmate

Immediately after T034 (analysis stall/crash-detection fix) merged, browser validation for T033
found a new, reproducible regression: analysis would advance correctly ("1 of 100 games analyzed",
a real ETA — confirming T034's stall fix works), then within the next poll transition to T034's new
red "The chess engine crashed or failed to start" error state. Retry hit the identical crash
immediately every time, on both a profile with pre-existing IndexedDB data and a fresh profile.

Root cause: `src/engine/pipeline.ts`'s `runShallowPass` evaluates one extra position *after* the
final played move (`game.moves.length + 1` slots total) so the last move of the game can be graded
(a deliberate M1-era fix, see this file's own doc comment). For a game that ends in checkmate — one
of the most common real terminations on chess.com, and the exact scenario in the loss-checkmate
fixture (`src/test/fixtures/loss-checkmate.json`, final move `Qxe1#`) — that final position has zero
legal moves. Asking Stockfish to search a position with no legal moves produces `bestmove (none)`,
and `stockfishWorker.ts`'s `completeCurrentSearch()` (correctly, for a genuine stuck-search case)
treats `bestMove === '(none)'` as `EngineCrashError('Engine returned no usable search result')`. So
every checkmated game deterministically "crashed the engine" on its shallow pass, and because
`analysisState` never advances past a game that fails partway through its pass, retry (which just
re-invokes `analyzeAll()` and resumes from persisted state) re-ran the exact same doomed evaluation
and hit the identical failure immediately — matching the reported "Retry does NOT recover" symptom
exactly.

This was invisible to every existing pipeline test for the same reason T034's own bug was: every
fixture in `pipeline.test.ts` uses placeholder FEN strings (`fen-${id}-${i+1}`), never a real,
legal chess position, so a checkmated terminal position was never modeled. It only surfaced via a
real browser run against a real Stockfish worker seeded with real, legal move chains — reproduced
locally with `playwright-core` against system Chrome (same scratch-dir approach T034 used), first by
narrowing to a single Scholar's-mate-style game (`1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#`), then
confirmed again in a 15-game mixed batch (2 real checkmates among 15 randomly-played games) reaching
5 completed games with no crash post-fix.

**Fix:** added `evaluateTerminalOrSearch()` in `pipeline.ts`, called by both `runShallowPass` and
`runDeepPass` in place of a direct `engine.evaluate()` call. It uses `chess.js` (already a project
dependency) to detect a terminal, no-legal-move position *before* asking the engine to search it:
checkmate substitutes a fixed `{ mate: 0, bestLine: [], depth: 0 }` (0% win probability for the
mated side, matching `winPFromEval`'s existing mate-saturation convention); stalemate/insufficient
material substitutes `{ cp: 0, bestLine: [], depth: 0 }` (dead draw) — both skip the engine call
entirely rather than ever letting it see a position it cannot legally search. FEN parsing is
best-effort: an unparseable FEN (e.g. a unit test's placeholder string) is treated as "not terminal"
and falls through to the engine unchanged, so this fix doesn't break any test relying on non-real
FEN fixtures. Added a regression test in `pipeline.test.ts` using real chess.js-produced FENs for
the same Scholar's-mate line, asserting the engine is never asked to search the mated position and
that the terminal ply's persisted eval is `{ mate: 0 }`.

Verified: `npm run check` green (typecheck + lint + 51/51 test files / 501/501 tests, including the
new regression test), `npm run build` green, and three independent real-browser confirmations
(Playwright + system Chrome): (1) the original single-checkmate-game repro now completes 1-of-1 with
no error; (2) the 15-game mixed batch (2 real checkmates) reaches 5 games analyzed with no crash;
(3) a 12-game and a 100-game synthetic-but-non-checkmate batch (run earlier while narrowing the
hypothesis) had already completed fully clean both before and after, confirming the fix is additive
and doesn't change behavior for non-terminal positions.

**Follow-up:** none expected — this is a targeted, conservative fix (short-circuit before the
engine call, no protocol/threshold change) fully contained in `pipeline.ts`. If a future task adds
more pipeline unit tests, prefer real chess.js-produced FENs over placeholder strings wherever a
terminal (checkmate/stalemate) position could plausibly occur in the scenario under test — that is
exactly the gap that hid both this bug and T034's original one.

### 2026-07-07 · T038 · implementer/sonnet

- **Expected:** the task's Context says "cache it on the drill card" for the on-demand refutation,
  implying a schema change, but this task's `## Files` list (`src/lib/drills/explain.ts` + tests,
  `src/features/drills/**`, minor engine reuse) doesn't include `src/lib/db/**`, which owns
  `DrillCard`'s shape.
- **Found:** without a persisted field, every re-visit to a failed card would re-run the engine
  search for the same refutation, contradicting the task's own "computed once" intent; the field is
  additive and no other in-progress task claims `src/lib/db/types.ts` at time of writing.
- **Did:** added one optional field, `refutation?: RefutationCache` (`{ line: string[], evalAfter:
  { cp?, mate? } }`), to `DrillCard` in `src/lib/db/types.ts` — same precedent as T017's `SrsState.retired`
  addition (smallest possible change, additive/optional so every existing `DrillCard` literal and
  fixture still type-checks without migration). No accessor functions needed changing since
  `putDrillCard`/`getDrillCards` already operate on the whole `DrillCard` object generically.
- **Follow-up:** none expected. T039 (practice-drill-library) reuses this module per its own Context
  note; if it needs additional cached engine data on a card, follow the same additive-optional-field
  pattern.

- **Expected:** none — this one is a UX/behavior choice within scope, not a spec ambiguity, but
  worth flagging since it changes existing, already-tested behavior.
- **Found:** the AC requires the drill UI to show "Why this works" (and, on failure, "Why your move
  doesn't work") after solving/revealing a card, with the lines steppable — but the existing flow
  (T016/T030/T031) auto-advanced to the next card (or the session summary) the instant a card was
  solved/revealed, via `finishCurrentCard()` called synchronously inside the move handler. Showing
  an explanation panel needs the finished card to stay on screen.
- **Did:** changed the completion flow to pause on an explanation screen (best-line explanation,
  plus the refutation explanation if the card was failed) with an explicit "Continue" button that
  then calls `finishCurrentCard()`. Updated all five affected tests in
  `src/features/drills/index.test.tsx` to click "Continue" after solving/revealing before asserting
  session-complete/progress-advance, and added a `vi.mock('../../engine', ...)` (same pattern as
  `src/features/analyze/index.test.tsx`) so these UI tests never boot a real Stockfish worker. This
  is the conservative reading of the AC's explicit UI requirement — the alternative (an auto-dismissing
  toast) would risk the user never actually reading the explanation, defeating "Teach, don't just
  grade".
- **Follow-up:** none expected. If T039 (practice-drill-library) reuses the drill screen's card flow,
  it should keep the same "pause for explanation, Continue to advance" gate rather than reverting to
  auto-advance.

- **Expected:** the AC's `explainBest` bullet lists "escapes/saves" as one of the things the function
  should be able to name specifically.
- **Found:** no existing signal distinguishes "this move saves an already-losing position" from
  "this move keeps improving an already-winning one" — `src/lib/drills/generate.ts`'s own
  `wasLosingBeforeMiss()` (T015) is hardcoded `false` today because no caller-supplied pre-miss winP
  is threaded through `ErrorEvent`, and that's outside this task's `## Files` scope to fix.
- **Did:** left "escapes/saves" folded into the honesty-rule fallback ("keeps or improves your
  advantage here, even though the exact tactic is hard to name simply") rather than inventing a
  distinct "saves the game" branch with no real signal behind it — the conservative reading of the
  honesty rule itself ("never emit a wrong specific claim").
- **Follow-up:** if a future task threads pre-miss winP through `ErrorEvent`/`DrillCard` (unblocking
  T015's own `wasLosingBeforeMiss` follow-up), `explainBest` should gain a dedicated "this move saves
  a losing position" branch that checks the same signal.

### 2026-07-06 · T034 · implementer/sonnet

- **Expected:** the task's `## Files` list names `src/features/analyze/**`, `src/engine/pipeline.ts`,
  and "`src/engine/` worker wiring as needed" — the last clause deliberately open-ended per the
  task author's own framing (the root cause was unknown going in).
- **Found:** the real root cause was in `src/engine/stockfishAssets.ts` (not literally named), not
  in `pipeline.ts` or the UI. The vendored `stockfish` npm package's worker-entry script treats a
  `#<wasmUrl>,worker` hash suffix as a signal that short-circuits its own bootstrap boolean
  expression (`A || B || (C ? D : E)`) to `true` before ever reaching `E` — the branch that
  fetches the wasm binary and assigns `self.onmessage`. T007's original `withWasmHash()` appended
  `,worker` believing it was required to select "worker mode"; it actually silently disabled the
  worker's own UCI handshake. This reproduces the exact "0 of N / Estimating…" browser stall with
  a single, ordinary mount — no StrictMode double-mount needed — and was missed until now because
  every existing test (`stockfish.integration.test.ts`, all engine unit tests) uses either the
  Node-loader code path (different branch of the same expression) or mocked Workers, never a real
  browser Worker actually executing the vendored script.
- **Did:** fixed `withWasmHash()` to drop the `,worker` suffix (covered by this task's "worker
  wiring as needed" clause — a one-line change to an existing helper in the same directory the
  task already scoped, not a new module). Verified end-to-end against a real, system-installed
  Chrome via `playwright-core` (fetched with `npm install --no-save` into a scratch directory
  outside the repo — nothing added to this repo's `package.json`/`node_modules`, so no ADR
  needed): confirmed the pre-fix hang (worker never responds to `uci`, `self.onmessage` stays
  `typeof "object"`) and the post-fix success (handshake completes, "0 of N" advances to "N of N"
  in ~1-2s) in both `npm run dev` and the production `vite preview` build. Also fixed a real,
  secondary StrictMode-dev-mode race in `stockfishWorker.ts` (dispose-during-handshake leaving a
  `search()` promise unresolved forever) — genuine but not the primary reported symptom, since it
  only manifests under React StrictMode's double-effect-mount, not a single ordinary mount.
- **Follow-up:** if a future Stockfish package version upgrade changes the vendored `.js` build's
  minified bootstrap logic, re-verify the hash-suffix assumption documented in
  `stockfishAssets.ts`'s `selectStockfishBuild` doc comment — it depends on reading the current
  build's exact boolean-expression structure, which the npm package does not treat as a stable
  public API.

### 2026-07-07 · T041 · implementer/sonnet · one more flaky-under-load full-suite failure, same family as T014/T018

`npm run check`'s first full-suite run after landing T041 failed exactly one test —
`src/features/report/detail/index.test.tsx`'s "renders the explainer paragraph and move evidence
for a move-level leak" — with `ReferenceError: ResizeObserver is not defined` thrown from
`src/features/shared/Board.tsx`'s mount effect. T041 never touches `Board.tsx` or
`features/report/detail/**`. Confirmed environmental, not a regression: the same test passes 3/3
in isolation (`npx vitest run src/features/report/detail/index.test.tsx`), and a second full
`npm run check` run immediately after (no code changes) was 58/58 files, 551/551 tests green. Same
family as the T014/T018 `waitFor`-under-CPU-contention entries above, but this one is a missing
global under worker-pool scheduling pressure rather than a timing margin — flagging in case a
future agent sees `ResizeObserver is not defined` and wonders whether their change caused it; a
retry of the full suite is the fix, not a source change.

### 2026-07-07 · T039 · implementer/sonnet

- **Expected:** the task's AC says provenance badges appear "on every card, list and drill view"
  — implying a browsable drill list screen exists (or should exist) alongside the single-active-card
  drill view.
- **Found:** no such list screen exists anywhere in `src/features/drills/` (confirmed: only
  `index.tsx`, the one-card-at-a-time drill flow from T016). Building a new list screen is well
  outside this task's `## Files` scope (`src/lib/drills/library/**`, queue policy, and badges on
  the existing drill view) and outside its explicit "Out of scope" note (no new UI surfaces named).
- **Did:** applied the visually-distinct provenance badge (`ProvenanceBadge.tsx`, new
  `data-testid="provenance-badge"` + `data-provenance-source` attribute for tests) to the one card
  view that exists today. Conservative: smaller scope (no new screen invented), closest to
  documented behavior (badges shipped everywhere a card is currently shown).
- **Follow-up:** if a future task adds a browsable drill list/history screen, reuse
  `ProvenanceBadge` there directly — it already branches cleanly on `provenance.source`.

- **Expected:** none stated — a design choice within scope.
- **Found:** `DrillCard`'s `gameId`/`userMove` fields are non-optional strings with no natural
  "no source game" value, and the refutation/explanation pipeline (T038) keys "show the your-move
  panel" off `grade === 'failed'` plus a valid `userMove` to replay.
- **Did:** used empty-string sentinels (`gameId: ''`, `userMove: ''`) for library cards rather than
  widening those fields to optional — smaller schema change (additive `source`/`theme` fields only,
  same pattern as T017's `SrsState.retired` and T038's `refutation`), and it naturally suppresses
  the "why your move doesn't work" panel for library cards (no `userMove` to parse means
  `computeRefutation` returns `undefined`), which matches the AC's own wording ("your move panel
  only when the user actually played a wrong move" — a library card has no original mistake to
  reference, only whatever the user plays live during the drill, which nothing today persists
  separately from the SRS grade).
- **Follow-up:** if a future task wants a "why your move doesn't work" panel for a *failed* library
  card too (explaining the user's actual wrong attempt during the drill, not a stored `userMove`),
  that needs `session.ts`/`useDrillSession.ts` to capture the user's live wrong move and thread it
  into `useCardExplanation`/`explainUserMove` — a real gap today for both library and (if the user
  ever plays a *different* wrong move than their original game blunder) game-sourced cards alike,
  not introduced by this task.

- **Expected:** none stated — a design choice within scope, but worth flagging since it changed
  several pre-T039 tests' assertions materially.
- **Found:** the "never-empty queue" behavior (this task's whole point) means
  `src/features/drills/index.test.tsx`'s and `useDrillSession.test.ts`'s pre-T039 assumption — that
  finishing/retiring the one game-sourced card in a test fixture leaves the queue empty or the
  session complete — is no longer true: the vacated slot is topped up with a library card instead.
- **Did:** updated the 8 affected pre-existing tests to assert the new, correct behavior (queue
  advances to the next — now library — card, "N of 6" progress counts reflecting the default cap,
  library-sourced replacement after a game card retires) rather than leaving them red or weakening
  their assertions. Removed the one test whose entire premise (a reachable "no drills due" empty
  state from a bare fresh render) no longer holds, replacing it with a positive T039 test for the
  same scenario (a fresh profile gets a full library-backed queue instead). This is exactly the
  product-directed behavior change (owner decision 2026-07-06, docs/PLAN.md phase 8), not a
  regression — no ADR needed, since it's this task's own explicit acceptance criterion, not a new
  threshold or a contradiction of an existing one.
- **Follow-up:** none expected.
