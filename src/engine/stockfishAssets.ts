// Resolves which prebuilt Stockfish WASM engine script to load.
//
// The `stockfish` npm package ships several flavors as plain worker-entry scripts (they detect
// they're running as a Worker and self-attach `onmessage`/`postMessage` to speak UCI — see
// node_modules/stockfish/README.md). We use the "lite" builds: strong enough for this app's
// analysis depths and far smaller than the full builds (~7MB vs >100MB), per the package's own
// recommendation. The multi-threaded build requires crossOriginIsolated (COOP/COEP headers, see
// ADR-0006 and docs/ARCHITECTURE.md); we fall back to the single-threaded build otherwise so the
// app works on hosts that cannot set those headers.
//
// Importing with `?url` makes Vite emit these files as build assets and resolve them from
// node_modules at build time, so nothing binary is committed to the repo (AGENTS.md guardrail).
import stockfishMultiThreadUrl from 'stockfish/bin/stockfish-18-lite.js?url'
import stockfishMultiThreadWasmUrl from 'stockfish/bin/stockfish-18-lite.wasm?url'
import stockfishSingleThreadUrl from 'stockfish/bin/stockfish-18-lite-single.js?url'
import stockfishSingleThreadWasmUrl from 'stockfish/bin/stockfish-18-lite-single.wasm?url'

export interface StockfishBuild {
  /** URL to the worker-entry script, suitable for `new Worker(url)`. */
  workerScriptUrl: string
  /** Whether this build can use multiple threads (requires crossOriginIsolated at runtime). */
  threaded: boolean
}

/**
 * Pick the best available Stockfish build for the current page.
 * Multi-threaded build requires `self.crossOriginIsolated` (COOP/COEP); otherwise single-thread.
 *
 * The emscripten-generated engine scripts fetch their `.wasm` binary relative to their own script
 * URL by default, which breaks once Vite hashes/relocates assets independently. The script
 * supports overriding this via a `#<wasmUrl>` suffix on its own URL (see
 * node_modules/stockfish/bin/*.js: `self.location.hash.substr(1).split(",")`), so we build the
 * worker script URL with that hash pointing at the co-resolved `.wasm` asset URL.
 *
 * T034: do NOT append a `,worker` second field to the hash. The script's own bootstrap tail is,
 * unminified, roughly:
 *   ("worker" === self.location.hash.split(",")[1])
 *     || (node worker_threads check)
 *     || (browser-dedicated-worker check ? <node setup> : <THE REAL BROWSER WORKER SETUP,
 *         including fetching the wasm and assigning self.onmessage>)
 * i.e. `self.location.hash.split(",")[1] === "worker"` short-circuits the whole `||` chain to
 * `true` *without ever reaching the real worker setup* — it reads like a leftover/internal
 * signal for a different embedding, not something callers are meant to opt into. Appending
 * `,worker` (as this file previously did, believing it was required to select "worker mode")
 * silently disabled the script's own onmessage handler and wasm fetch: the Worker loads and sits
 * there forever, never answering `uci`, with no error event — exactly the "0 of N games analyzed
 * / Estimating…" browser stall reported against a fresh profile (StrictMode's dispose-during-
 * handshake race, fixed separately in stockfishWorker.ts, was a real but secondary bug; this is
 * the one that reproduced with a single, ordinary mount too). Confirmed by reading
 * self.location.hash inside the actual worker via Playwright/CDP and observing `self.onmessage`
 * stayed `typeof "object"` (i.e. never assigned a function) with the old `,worker` suffix, and
 * became a real handshake (`uciok`/`readyok`) once the suffix was removed.
 */
export function selectStockfishBuild(isCrossOriginIsolated: boolean = detectCrossOriginIsolated()): StockfishBuild {
  if (isCrossOriginIsolated) {
    return {
      workerScriptUrl: withWasmHash(stockfishMultiThreadUrl, stockfishMultiThreadWasmUrl),
      threaded: true,
    }
  }
  return {
    workerScriptUrl: withWasmHash(stockfishSingleThreadUrl, stockfishSingleThreadWasmUrl),
    threaded: false,
  }
}

function withWasmHash(scriptUrl: string, wasmUrl: string): string {
  return `${scriptUrl}#${encodeURIComponent(wasmUrl)}`
}

function detectCrossOriginIsolated(): boolean {
  return typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated === true
}
