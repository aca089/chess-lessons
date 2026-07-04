---
id: T019
title: Deployment with COOP/COEP headers
phase: 6
status: todo
owner: ""
depends_on: [T013]
---

## Goal
Ship the app to a static host with cross-origin isolation so multi-threaded Stockfish works.

## Context
ADR-0001/0003. Headers required on all responses: `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp` (verify chess.com API fetches still work under COEP — they should as plain fetch, but confirm; if COEP breaks anything, document the fallback of shipping without isolation on single-thread engine). Host: Cloudflare Pages or Netlify (owner has no stated preference — pick one, record in completion notes).

## Acceptance criteria
- [ ] Production build deployed and reachable over HTTPS; URL in completion notes and README
- [ ] `self.crossOriginIsolated === true` in production; engine reports multi-thread mode on capable devices
- [ ] Full flow verified on the deployed URL from a real phone: onboard → analyze ≥25 games → report → one drill
- [ ] Deploy config committed (headers file / config in repo), deploy command documented in README
- [ ] Lighthouse mobile performance ≥ 80 on the onboard screen (record score)

## Files
Host config files, README updates.

## Out of scope
Custom domain, CI/CD automation (manual deploy fine for MVP), PWA/offline.
