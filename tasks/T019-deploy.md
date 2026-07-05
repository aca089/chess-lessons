---
id: T019
title: Deployment with COOP/COEP headers
phase: 6
status: in-progress
owner: implementer/sonnet/2026-07-05
depends_on: [T013]
---

## Goal
Ship the app to a static host with cross-origin isolation so multi-threaded Stockfish works.

## Context
ADR-0001/0003/0006. The app must be deployable to any static host. The only host-specific enhancement is the header pair `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp` (unlocks multi-threaded WASM; verify chess.com API fetches still work under COEP). Hosts that cannot set headers (e.g. GitHub Pages) must still get a fully working single-threaded app. Primary host: Cloudflare Pages or Netlify (owner has no stated preference — pick one, record in completion notes).

## Acceptance criteria
- [ ] Production build deployed and reachable over HTTPS; URL in completion notes and README
- [ ] `self.crossOriginIsolated === true` on the primary host; engine reports multi-thread mode on capable devices
- [ ] No-header fallback verified: serve the build without COOP/COEP locally (`vite preview` or plain static server) and confirm the full flow works single-threaded — this is the any-host guarantee
- [ ] `docs/deployment.md`: the portable requirements (static files + HTTPS; headers optional) and header recipes for Cloudflare Pages, Netlify (`_headers`), and Vercel (`vercel.json`); primary host's config committed in the repo
- [ ] Hashed build assets (JS/WASM) served with long-lived immutable cache headers on the primary host
- [ ] Full flow verified on the deployed URL from a real phone with a username other than the owner's: onboard → analyze ≥25 games → report → one drill
- [ ] Lighthouse mobile performance ≥ 80 on the onboard screen (record score)

## Files
Host config files, README updates.

## Out of scope
Custom domain, CI/CD automation (manual deploy fine for MVP), PWA/offline.
