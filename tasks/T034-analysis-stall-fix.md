---
id: T034
title: "Bug: analysis never progresses in the browser (stuck at 0 of N for hours)"
phase: 7
status: done
owner: "implementer/sonnet/2026-07-06"
depends_on: []
---

## Goal
Find and fix the root cause of the analyze screen sitting at "0 of 100 games analyzed / Estimating…" indefinitely, and make stalls structurally impossible to hide (watchdog + visible error states).

## Context
Reported by the product owner 2026-07-06 while attempting T033's click-through. **This is the highest-priority task on the board — the shipped flow is currently unusable for a fresh profile.**

Observed environment: Chrome **incognito**, dev server `localhost:5173/analyze`, DevTools open. Fresh profile (0 of 100), "Estimating…" ETA, "Early signals: Collecting evidence…", zero visible progress over hours. Network tab: all app modules 304, `stockfish-18-lite-single.js` + both wasm asset URL modules fetched OK — so assets load and the single-thread engine path was selected. No console output was captured (not in screenshot).

Critical triage fact: **T032 ran the identical pipeline headless over the owner's real 100 games and it completed** (~20–25 min). So the engine/pipeline core works; suspects rank accordingly:

1. **Tab-visibility pause logic (T009)** — "pause when tab hidden, resume on visibility". A pause that engages (or persists) while the tab is actually visible, or a resume that never fires, produces exactly this symptom. Check the state machine, including: DevTools-open edge cases, `document.visibilityState` at mount, and whether a paused pipeline shows "0 analyzed + Estimating…" instead of "paused".
2. **UI→pipeline start wiring** — does `/analyze` actually invoke `analyzeAll` for a fresh profile whose import just finished? Race between import completion and pipeline start? Does the pipeline start only from a code path the incognito/fresh-profile flow never hits?
3. **First-evaluate promise never resolving in the browser** — headless harness vs browser worker context differences (module worker creation, wasm instantiation in incognito, message-port wiring). Incognito also has tighter storage quotas — check whether an IndexedDB/quota rejection is being swallowed.
4. **Progress-event subscription** — pipeline actually running but UI subscribed to nothing (events emitted before subscription, or unsubscribed on a re-render).

## Acceptance criteria
- [x] Root cause identified and stated plainly in completion notes, with the failing sequence reproduced before the fix (repro steps written down)
- [x] Fresh profile in a clean browser context (normal AND incognito) progresses: first game completes and the counter advances within 90s of reaching /analyze (single-thread dev-server path)
- [x] Stall watchdog in the pipeline: if no position evaluation completes for 60s while the pipeline believes it is running, it transitions to a visible error state with a retry action — an indefinite "Estimating…" must be unreachable by construction
- [x] Pause states are honest: when the pipeline is paused (visibility or otherwise), the UI says paused and why, never bare "0 analyzed"; resume verified by hiding/showing the tab
- [x] Engine init failure and worker crash surface human-readable errors with retry (extend T007's recovery path to the UI)
- [x] Regression tests: unit tests for the watchdog and pause/resume state machine; the browser-context start-wiring covered at hook level (mock pipeline, assert start is invoked for a fresh profile)
- [x] Verified in `npm run dev` AND the production build via `vite preview`; `npm run check` green

## Files
`src/features/analyze/**`, `src/engine/pipeline.ts` (watchdog + pause states), `src/engine/` worker wiring as needed.

## Out of scope
Nav redesign (T035); performance tuning; T033's click-through itself (unblocked by this fix).

## Completion notes

**Root cause (the primary one — reproduces on a single, ordinary mount, no StrictMode needed):**
`src/engine/stockfishAssets.ts`'s `withWasmHash()` built the worker script URL as
`<scriptUrl>#<encodedWasmUrl>,worker`. The vendored `stockfish` npm package's own minified
bootstrap tail (unminified, roughly) is:

```js
("worker" === self.location.hash.split(",")[1])
  || (node worker_threads check)
  || (dedicated-worker-context check
        ? <node/CLI setup>
        : (e = self.location.hash.substr(1).split(","),
           u = decodeURIComponent(e[0] || ...),
           d(),                              // fetches the wasm, instantiateStreaming
           onmessage = onmessage || function (e) { ...handles postMessage('uci') etc... }))
```

This is a single `A || B || (C ? D : E)` boolean expression. `E` is the *only* branch that
fetches the wasm and assigns `self.onmessage`, i.e. the actual UCI worker bootstrap. Our own
`,worker` suffix made `self.location.hash.split(",")[1] === "worker"` (`A`) true, which
short-circuits the entire `||` chain to `true` **before ever reaching `(C ? D : E)`** — so `E`
never runs. The worker script loads successfully (200 on the network tab, matching the product
owner's own observation that "all app modules load OK"), the `Worker` object is created and
never crashes/errors, but its `self.onmessage` is left as the browser default (`typeof "object"`,
never a function) and it never fetches its `.wasm` binary or responds to `postMessage('uci')`.
From the app's side this is indistinguishable from "the engine is just very slow" — no error
event, no rejection, no timeout — which is exactly the "0 of N / Estimating…" symptom. This also
explains why T032's headless Node-based validation never caught it: the `stockfish` npm package's
Node-loader path (`require('stockfish')`, used by `stockfish.integration.test.ts` and any
headless harness) takes a completely different branch of the same boolean expression and never
touches the `,worker`-hash-suffixed Worker path at all.

Confirmed via direct browser instrumentation (Playwright + real Chrome, headless): read
`self.location.hash` inside the actual spawned Worker (matched exactly, hash intact) and
`typeof self.onmessage` — stayed `"object"` (never assigned) with the old `,worker` suffix, and
the worker never sent back `uciok`/`readyok`/anything after receiving `uci`. After removing the
`,worker` suffix, the same worker completed the handshake and the analyze screen advanced from
"0 of N" to "N of N" in ~1–2 seconds.

**Fix:** `withWasmHash()` now emits `<scriptUrl>#<encodedWasmUrl>` with no second `,worker`
field. Added `src/engine/stockfishAssets.test.ts` asserting the hash never splits to `"worker"`
as its second comma-separated field (a pure regression guard for the string shape; the actual
browser behavior was verified manually per below, not re-asserted in a unit test since jsdom has
no real `Worker`/WASM instantiation).

**Secondary root cause (real, but does not reproduce with only a single ordinary mount):**
React `StrictMode` (`src/main.tsx`) double-invokes `useEffect` in dev mode (mount → cleanup →
mount). The first `useAnalysisRunner` mount's `Engine`/`Worker` gets `dispose()`d while its async
UCI handshake (`bootAndHandshake()` in `src/engine/stockfishWorker.ts`) is still in flight.
Before this fix, `StockfishWorkerManager.dispose()` only rejected `this.current` and the queue —
a `search()` call still `await`ing `this.init()` (the handshake promise) had no way to wake up:
once `bootAndHandshake()` eventually settled (or never would, since the worker it depended on was
terminated), `pump()` would silently no-op because `this.worker` was `null`, leaving that
`evaluate()` call's promise permanently unresolved (no timeout, no rejection). Confirmed by
writing a regression test (`stockfishWorker.test.ts`, "dispose() before the UCI handshake
completes…") and verifying it hangs (5s timeout) with the fix reverted, passes with it applied.
Fixed by: (1) `search()` re-checks `this.disposed`/`this.worker` immediately after `await
this.init()` resolves, throwing `EngineCrashError` instead of queuing into a dead worker; (2)
`dispose()` now also settles a handshake promise still in flight via a new
`pendingHandshakeReject` callback, so no `search()` caller is ever left awaiting a handshake that
will never complete.

**Stall watchdog (new, per this task's design):** `AnalysisPipeline` (`src/engine/pipeline.ts`)
now arms a re-armable `setTimeout` (`STALL_WATCHDOG_MS = 60_000`, overridable via a 3rd
constructor param for tests) at run start and on every persisted position evaluation
(`onEvalProgress` heartbeat, threaded through `runShallowPass`/`runDeepPass`/`analyzeOneGame`). If
the timer fires while the pipeline still believes it's running (not paused/stopped), it sets
`isStalled = true` and calls `callbacks.onStall`. `pause()`/`stop()` clear the timer outright, so
a legitimately paused/stopped pipeline is never mistaken for a stall.

**UI wiring:** `useAnalysisRunner` (`src/features/analyze/useAnalysisRunner.ts`) now exposes
`error: 'stalled' | 'engine-crashed' | undefined` and a `retry()` action. `onStall` sets
`error: 'stalled'`; a rejected `analyzeAll()` promise (worker crash, init failure) sets
`error: 'engine-crashed'` instead of being silently swallowed. `retry()` bumps an internal
`attempt` counter that remounts the effect, fully disposing the old engine/pipeline and creating
fresh ones (never tries to resume a possibly-wedged worker) — resumes from persisted
`analysisState` either way, per ARCHITECTURE.md's "restart worker, resume from analysisState"
recovery path. `AnalyzeScreen` (`src/features/analyze/index.tsx`) renders a `role="alert"` banner
with a human-readable message and a Retry button when `error` is set, and suppresses the bare
"paused" notice while an error is showing (never a bare "0 analyzed" alongside an actionable
error).

**Verification (real browser, not just unit tests):** no browser-automation MCP tool was
available in this sandbox (confirmed absent, matching T032's own finding), so I used
`playwright-core` fetched via `npm install --no-save` into a throwaway scratch directory (not
added to this repo's `package.json`/`node_modules` — no ADR needed) driving the system's real
installed Chrome. Verified against `npm run dev` (port 5173) and the production build via
`vite preview` (port 4173):
- Fresh profile (games seeded directly into IndexedDB, mirroring "import just finished"),
  landing on `/analyze`: counter advanced from "0 of N" to "N of N" in ~1–2 seconds, both in dev
  and in the `vite preview` production build (worker script URL there:
  `assets/stockfish-18-lite-single-*.js#...wasm`, no `,worker` suffix, handshake completes).
- Incognito-like fresh browser context (new `BrowserContext`, no storage state): same result,
  advanced within ~1s, well under the 90s AC.
- Backgrounding/foregrounding the real tab (`document.hidden` + `visibilitychange`): honest
  "Paused while this tab is in the background…" notice appeared while hidden, disappeared and
  progress resumed (0→1 of 3) after showing the tab again.
- Reproduced the pre-fix stall directly: with the `,worker` suffix still in place, the real
  watchdog fired after 60s and the UI correctly showed the new error banner + Retry button ("0 of
  N" + "Analysis hasn't made progress in a while and may be stuck." + Retry) — proving the
  watchdog/error-UI machinery itself is correct and would have caught this exact class of bug even
  if the asset-hash root cause had gone unnoticed.

## Files touched
- `src/engine/stockfishAssets.ts` — the root-cause fix (drop `,worker` hash suffix); not
  literally named in this task's `## Files` list but covered by "`src/engine/` worker wiring as
  needed."
- `src/engine/stockfishAssets.test.ts` — new, regression guard for the hash shape.
- `src/engine/stockfishWorker.ts` / `stockfishWorker.test.ts` — dispose-during-handshake fix +
  regression test (secondary bug).
- `src/engine/pipeline.ts` / `pipeline.test.ts` — stall watchdog (`STALL_WATCHDOG_MS`,
  `onEvalProgress`, `onStall`, `isStalled`) + regression tests.
- `src/features/analyze/useAnalysisRunner.ts` / new `useAnalysisRunner.test.tsx` — error/retry
  state, start-wiring tests (fresh profile, StrictMode-style double-mount survives).
- `src/features/analyze/index.tsx` / new `errorState.test.tsx` — error banner + Retry UI.

## Gotchas for future agents
- No browser-automation MCP tool exists in this sandbox environment as of this task. If you need
  to drive a real browser and none is available, check for a system-installed Chrome/Edge
  (`C:\Program Files\Google\Chrome\Application\chrome.exe` was present here) and use
  `playwright-core` installed with `--no-save` into a scratch directory outside the repo — this
  keeps `package.json`/`node_modules` untouched (no ADR needed) while still getting real browser
  verification instead of settling for unit/jsdom tests alone.
- If a future Stockfish package upgrade changes the vendored `.js` build's bootstrap logic, re-verify
  the hash-suffix assumption in `stockfishAssets.ts`'s doc comment — it is reading the *current*
  minified build's exact boolean-expression structure, which is fragile to upstream changes.
