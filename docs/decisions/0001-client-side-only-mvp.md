# ADR-0001: Fully client-side MVP, no backend

- Status: accepted
- Date: 2026-07-04
- Author: Atul + Fable 5 (planning)

## Context

The Chess.com public API is keyless and CORS-open (verified 2026-07-04), and Stockfish runs as WASM in browsers at depths sufficient for club-level diagnosis. A backend would add cost, auth, and ops burden before the core thesis (does the diagnosis feel true?) is validated. The known costs of client-side: analysis only runs while the tab is open and foregrounded; a ~100-game backfill takes 15–25 min single-threaded on a laptop (mitigated by progressive analysis, early report unlock, and IndexedDB resumability); no cross-device sync or push.

## Decision

The MVP ships with no backend of any kind. Data fetching, engine analysis, diagnosis, and persistence all happen in the browser. IndexedDB is the only store; all data is recomputable from the public API, so data loss is acceptable.

## Consequences

Deploy target is any static host that can set COOP/COEP headers (needed for multi-threaded WASM). No accounts, no secrets, no server code, no analytics SDKs — introducing any of these requires a superseding ADR. The future trigger for adding a server is freshness (background analysis of new games, notifications), not compute.
