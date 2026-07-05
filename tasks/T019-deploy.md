---
id: T019
title: Deployment with COOP/COEP headers
phase: 6
status: blocked
owner: implementer/sonnet/2026-07-05
depends_on: [T013]
---

## Goal
Ship the app to a static host with cross-origin isolation so multi-threaded Stockfish works.

## Context
ADR-0001/0003/0006. The app must be deployable to any static host. The only host-specific enhancement is the header pair `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp` (unlocks multi-threaded WASM; verify chess.com API fetches still work under COEP). Hosts that cannot set headers (e.g. GitHub Pages) must still get a fully working single-threaded app. Primary host: Cloudflare Pages or Netlify (owner has no stated preference — pick one, record in completion notes).

## Acceptance criteria
- [ ] Production build deployed and reachable over HTTPS; URL in completion notes and README — **blocked, see below**
- [ ] `self.crossOriginIsolated === true` on the primary host; engine reports multi-thread mode on capable devices — **blocked on live deploy**
- [x] No-header fallback verified: serve the build without COOP/COEP locally (`vite preview` or plain static server) and confirm the full flow works single-threaded — this is the any-host guarantee
- [x] `docs/deployment.md`: the portable requirements (static files + HTTPS; headers optional) and header recipes for Cloudflare Pages, Netlify (`_headers`), and Vercel (`vercel.json`); primary host's config committed in the repo
- [ ] Hashed build assets (JS/WASM) served with long-lived immutable cache headers on the primary host — rule is written and committed (`public/_headers`), but "served" needs a live host to actually check response headers
- [ ] Full flow verified on the deployed URL from a real phone with a username other than the owner's: onboard → analyze ≥25 games → report → one drill — **blocked on live deploy**
- [x] Lighthouse mobile performance ≥ 80 on the onboard screen (record score) — 96/100 measured locally against `vite preview`; re-measure against the deployed URL once live (network conditions differ from localhost)

## Files
Host config files, README updates.

## Out of scope
Custom domain, CI/CD automation (manual deploy fine for MVP), PWA/offline.

## Blocked

Netlify was chosen as the primary host per product-owner decision (not this agent's pick). Everything
buildable/verifiable without a live account is done: `netlify.toml`, `public/_headers` (COOP/COEP +
immutable asset caching), `docs/deployment.md` (portable requirements + Netlify/Cloudflare
Pages/Vercel/GitHub Pages recipes), README updates, the no-header fallback verified locally via
`vite preview` (confirmed no COOP/COEP headers present and the app still loads/runs, exercising
`selectStockfishBuild()`'s single-thread fallback path in `src/engine/stockfishAssets.ts`), and a
local Lighthouse mobile-performance run on the onboard screen (96/100).

**What's missing and why it's a genuine blocker, not a deviation:** deploying to Netlify requires
either interactive browser OAuth (`netlify login`) or a personal access token — an actual Netlify
account belonging to the product owner. Neither exists in this sandboxed environment, and no such
credential was provided. Without a live deployment there is no URL to: check response headers for
COOP/COEP, confirm `crossOriginIsolated` on a real host, run Lighthouse against production network
conditions, or test the full flow from a real phone. Fabricating a URL or claiming these were
verified would violate the instruction not to invent a live deployment.

**Manual steps needed from the product owner** (detailed in `docs/deployment.md`
under "One-time setup (manual — requires a Netlify account)"):
1. `npx netlify login` (or create a Netlify account via the dashboard) and `npx netlify init` /
   connect the GitHub repo, from the repo root — `netlify.toml` is already there and will be
   picked up automatically.
2. `npx netlify deploy --prod` (or push to the connected branch for Git-based deploys).
3. Confirm `self.crossOriginIsolated === true` in the deployed site's devtools console and that
   `curl -I https://<site>.netlify.app/` shows the COOP/COEP headers and immutable cache headers
   on `/assets/*`.
4. Run Lighthouse (mobile, onboard screen) against the live URL and record the score.
5. Load the deployed URL on a real phone under a non-owner Chess.com username and walk the full
   flow: onboard → analyze ≥25 games → report → one drill.
6. Paste the resulting URL and numbers into `docs/deployment.md` and the README's "Live URL" line,
   and flip the remaining acceptance-criteria checkboxes above.

Once those manual steps are done, this task can be reopened (owner unchanged, status back to
`in-progress`) to finish the remaining checkboxes and close it — no further code changes are
expected to be needed unless the live check surfaces an actual bug (e.g. a header not applying as
expected on Netlify's edge, or a COEP-blocked subresource not caught by local testing).
