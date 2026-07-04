# ADR-0006: Scale by staying static; multi-user via per-browser isolation

- Status: accepted
- Date: 2026-07-04
- Author: Atul + Fable 5 (planning)

## Context

The app will be deployed publicly and used by people other than the owner. In a conventional architecture, multi-user support means accounts, a database, and per-user compute — the things ADR-0001 excluded. But this app's expensive resources (engine analysis, storage) are naturally per-user, and its data source (Chess.com API) is public and callable from each user's own browser.

## Decision

Multi-user support and scalability come from the client-side architecture itself, and this property is protected explicitly:

1. **Hosting is static-file only.** Any host that serves files over HTTPS works. Scale = CDN scale; per-user marginal cost ≈ 0. The only host-specific concern is two response headers (COOP/COEP) that unlock multi-threaded WASM — a performance enhancement, never a functional requirement. The app must run correctly (single-threaded engine) on hosts that cannot set headers.
2. **Each user's browser is their own backend.** Analysis runs on their device against their games fetched from their IP. No shared state exists between users; there is nothing to shard, queue, or protect.
3. **Local data is username-scoped.** `games`/`moveEvals` are player-agnostic (keyed by game uuid/ply). Per-player derived data (`leaks`, `drillCards`) and profile metadata carry a `username` key, with `meta.activeUsername` selecting the current profile. Multiple profiles on one device coexist without collision.

## Consequences

Deployable to effectively any provider; T019 documents header recipes for several and verifies the no-header fallback. No accounts, no server-side PII, nothing to secure beyond serving files. The forbidden move: introducing any server-side per-user state (sessions, stored games, queues) without a superseding ADR — that is the single change that would convert "free at any scale" into an ops-and-cost problem. Cross-device sync remains impossible until that day, which is accepted.
