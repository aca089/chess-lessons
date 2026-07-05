---
id: T007
title: Stockfish WASM engine worker
phase: 2
status: done
owner: "implementer/sonnet/2026-07-04"
depends_on: [T001]
---

## Goal
A promise-based engine API backed by Stockfish WASM in a Web Worker; nothing outside `src/engine/` ever speaks UCI.

## Context
ADR-0003. Use the `stockfish` npm package. Multi-thread build when `crossOriginIsolated`, single-thread fallback otherwise (detect and expose which). Engine contract in docs/ARCHITECTURE.md: `evaluate(fen, { movetimeMs | depth }) → { cp, mate?, bestLine, depth }`. Scores must be normalized to the side-to-move perspective — document and test this explicitly, it is the classic bug.

## Acceptance criteria
- [x] Worker boots Stockfish, handshakes UCI, exposes `evaluate()`; concurrent callers are queued
- [x] cp/mate parsing from `info` lines; bestLine as SAN array (convert from UCI using chess.js)
- [x] Crash/timeout recovery: worker restarts and pending call rejects with a typed error
- [x] `dispose()` cleanly terminates; no leaked workers on hot reload
- [x] Tests: UCI line parsing unit-tested with recorded engine output fixtures; an integration smoke test that runs the real WASM on the start position (skippable in CI if too slow)

## Files
`src/engine/**` (worker, protocol parsing, public API).

## Out of scope
Batch pipeline (T008); any UI.

## Completion notes

Built the full `src/engine/` module:

- `uciProtocol.ts` — pure parsing: `parseInfoLine`, `parseBestMoveLine`, `uciLineToSan` (chess.js-based UCI→SAN conversion, stops cleanly on illegal/unparsable moves), and `normalizeToSideToMove` (documents + tests the perspective invariant: because this module always issues `position fen <fen>` immediately before every `go`, the engine's raw `score cp`/`score mate` is already reported from the side-to-move's perspective in that FEN — no sign flip needed. Kept as an explicit named function, not inlined, so the invariant has a single documented seam if a future caller ever searches after applying moves).
- `errors.ts` — `EngineCrashError`, `EngineTimeoutError`, `EngineDisposedError`.
- `stockfishAssets.ts` — picks the "lite" multi-thread or single-thread Stockfish 18 build (per the `stockfish` package's own recommendation: lite is far smaller (~7MB vs >100MB) and still much stronger than any human) based on `crossOriginIsolated`, resolved via Vite `?url` imports from `node_modules/stockfish/bin/*` (nothing binary committed to the repo, per AGENTS.md guardrail; reproducible via `npm install`).
- `stockfishWorker.ts` — `StockfishWorkerManager`: boots a `Worker`, does the `uci`→`uciok`→`isready`→`readyok` handshake, serializes searches (one in flight, rest queued), per-search timeout with typed rejection + automatic restart, and crash handling (worker `error` event rejects the in-flight and all queued searches, then restarts and re-pumps the queue once the new worker's handshake completes).
- `index.ts` — public `Engine` class / `createEngine()` factory matching the ARCHITECTURE.md contract: `evaluate(fen, opts) -> { cp, mate?, bestLine, depth }`. `dispose()` is idempotent.

Gotcha (real, would have broken production): the emscripten-generated Stockfish scripts fetch their `.wasm` binary relative to their own script URL by default (`self.location.pathname` + default filename `stockfish.wasm`), which breaks the moment Vite hashes/relocates the JS asset independently of the wasm — a bundler build would boot the worker and then fail to load the wasm at runtime with no compile-time signal. The scripts support overriding this via a `#<wasmUrl>,worker` suffix appended to their own worker URL (they parse `self.location.hash` at startup); `stockfishAssets.ts` builds the worker URL with that hash, pointing at the wasm's own `?url`-resolved asset path. Verified by building an isolated probe HTML entry (not committed) with `vite build` and confirming both the `.js` and matching `.wasm` land in `dist/assets/` with the hash correctly threaded into the bundled code — plain `npm run build` didn't catch this because nothing in the app yet imports `src/engine` (T008 will wire it up), so the engine code isn't in the current build graph at all.

Testing: `uciProtocol.test.ts` uses info/bestmove lines recorded from a real run of `stockfish-18-lite-single` (see `stockfish.integration.test.ts` output) rather than hand-simplified strings. `stockfishWorker.test.ts` uses a hand-rolled `FakeWorker` test double (jsdom has no real `Worker`) to drive the handshake/queue/timeout/crash/dispose paths deterministically, including fake timers for the timeout path. `stockfish.integration.test.ts` boots the actual WASM binary via the `stockfish` npm package's Node-compatible loader (not a Worker — jsdom can't run one) and round-trips its real output through our own parsers; skippable via `SKIP_ENGINE_INTEGRATION=1` per the acceptance criterion.

While fixing the crash/restart test, found and fixed a real bug: after a crash-triggered restart, the manager only called `init()` and never re-`pump()`ed the queue, so any search queued during the brief down/restart window would hang forever instead of eventually being served or rejected. Fixed by calling `pump()` after a successful restart in `stockfishWorker.ts`.

Files touched: `src/engine/index.ts`, `src/engine/uciProtocol.ts`, `src/engine/uciProtocol.test.ts`, `src/engine/errors.ts`, `src/engine/stockfishAssets.ts`, `src/engine/stockfishWorker.ts`, `src/engine/stockfishWorker.test.ts`, `src/engine/stockfish.integration.test.ts`, `package.json`, `package-lock.json` (added `stockfish@18.0.8`, `chess.js@1.4.0`, both already named in ADR-0002/task context).

`npm run check` and `npm run build` both pass. Note for T008: `createEngine()` / `Engine.evaluate()` is the entry point to build the two-pass pipeline on top of.
