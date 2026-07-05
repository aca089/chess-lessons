# Deployment

Governed by ADR-0001 (no backend), ADR-0003 (Stockfish two-pass, multi-thread needs cross-origin
isolation), and ADR-0006 (scale by staying static — any static HTTPS host works; headers are a
performance enhancement, never a functional requirement).

## Portable requirements (works on any host)

The app is a static build (`npm run build` → `dist/`). Any host that can:

1. Serve static files over **HTTPS**, and
2. Serve `index.html` for unknown paths (SPA fallback — the app uses `react-router`'s
   `createBrowserRouter`, so `/analyze`, `/report`, `/drills` must resolve client-side, not 404)

...can run the full app, single-threaded. Two response headers are an **optional** enhancement:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Setting these makes `self.crossOriginIsolated === true`, which unlocks the multi-threaded
Stockfish WASM build (faster analysis). `src/engine/stockfishAssets.ts` detects this at runtime
and falls back to the single-threaded build when the headers are absent — there is no separate
build or config flag; the same static `dist/` works everywhere.

The Chess.com API is fetched with `Access-Control-Allow-Origin: *` (see
`docs/reference/chesscom-api.md`), which is a real CORS response and works fine under
`Cross-Origin-Embedder-Policy: require-corp` — COEP only blocks cross-origin subresources that
*don't* opt in via CORS or CORP; a `cors`-mode `fetch()` against an ACAO:* endpoint is unaffected.

## Primary host: Netlify

Chosen by the product owner. Config committed at the repo root:

- [`netlify.toml`](../netlify.toml) — build command (`npm run build`), publish dir (`dist`), and
  the SPA fallback redirect (`/*` → `/index.html`, status 200).
- [`public/_headers`](../public/_headers) — Netlify's header-rules file, copied into `dist/` by
  Vite as a plain static asset. Sets COOP/COEP on every path and long-lived immutable caching on
  `/assets/*` (Vite content-hashes every JS/WASM/CSS filename per build, so caching them forever is
  safe — a new deploy always ships new filenames; `index.html` itself is left at Netlify's default,
  short-lived cache so new deploys are picked up promptly).

### One-time setup (manual — requires a Netlify account)

1. `npx netlify login` (opens a browser to authenticate; needs a Netlify account — this step
   cannot be done non-interactively/headlessly and was not completed by an agent in this repo).
2. `npx netlify init` from the repo root, or connect the GitHub repo via the Netlify dashboard
   ("Add new site" → "Import an existing project"). Either path picks up `netlify.toml`
   automatically for build command/publish dir/redirects.
3. Deploy: `npx netlify deploy --prod` (CLI) or push to the connected branch (Git-based deploys).
4. Verify `self.crossOriginIsolated === true` in the deployed site's devtools console, and check
   response headers on the deployed URL (`curl -I https://<site>.netlify.app/`) for the COOP/COEP
   pair.

**Manual step required, not completed by this task:** deploying an actual live site needs a
Netlify account/login (browser-based OAuth or a personal access token), neither of which is
available in this sandboxed environment. Everything short of that — build config, headers, SPA
redirect, and the no-header local fallback check — has been built and verified locally (see
`## Completion notes` in `tasks/T019-deploy.md`). Once the product owner runs the steps above, drop
the resulting URL into this doc and the README.

**Deployed URL:** _not yet deployed — see manual step above._

## Alternative hosts

The same `dist/` build works unmodified on any of these; only the header recipe differs.

### Cloudflare Pages

Cloudflare Pages reads a `_headers` file in the same syntax as Netlify's, so
[`public/_headers`](../public/_headers) (copied into `dist/` by the build) works as-is — no
separate config needed. Build command `npm run build`, output directory `dist`. For the SPA
fallback, Cloudflare Pages auto-serves `index.html` on 404 for projects without a matching static
file when "Single Page Application" mode is enabled in the dashboard, or add a `dist/_redirects`
file with:

```
/*  /index.html  200
```

(Netlify's `_redirects` syntax; Cloudflare Pages also honors it.)

### Vercel

Add a `vercel.json` at the repo root:

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
      ]
    },
    {
      "source": "/assets/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    }
  ],
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

Not committed to the repo (Netlify is primary; this repo doesn't carry unused hosts' config files
beyond documentation) — copy this into `vercel.json` if switching hosts.

### GitHub Pages (no-header host — the any-host guarantee)

GitHub Pages cannot set custom response headers, so `self.crossOriginIsolated` stays `false` and
the app runs single-threaded Stockfish only — this is the fallback path the architecture is
designed around (ADR-0006), not a degraded/broken mode. Deploy `dist/` to the `gh-pages` branch (or
via GitHub Actions) and add a `dist/404.html` that's a copy of `index.html` for the SPA-fallback
behavior GitHub Pages supports natively.

## Verifying the no-header fallback locally

This does not require any host — it's the same check regardless of where you eventually deploy:

```
npm run build
npm run preview
```

`vite preview` serves the production build over plain HTTP with no COOP/COEP headers. Confirmed
2026-07-05: `curl -I http://localhost:<port>/` shows no `Cross-Origin-*` headers, the app loads and
renders, and `selectStockfishBuild()` (in `src/engine/stockfishAssets.ts`) correctly falls back to
the single-threaded Stockfish build (`detectCrossOriginIsolated()` returns `false`). This is the
"any static host works" guarantee from ADR-0006 exercised end-to-end without needing a live deploy.

## Lighthouse (mobile, onboard screen)

Run against the local production preview (`npm run build && npm run preview`), since a deployed
URL was not available in this environment — network conditions (CDN, TLS, real mobile radio) will
differ from `localhost`, so re-run this against the deployed URL once live and update the number
below:

```
npx lighthouse http://localhost:<port>/ --preset=perf --form-factor=mobile --screenEmulation.mobile --only-categories=performance --chrome-flags="--headless"
```

**Local result (2026-07-05, `vite preview`, onboard screen):** Performance score **96/100** (FCP
2.1s, LCP 2.2s, TBT 0ms, CLS 0.007, Speed Index 2.1s) — comfortably above the ≥80 acceptance bar.
Caveat: this is `localhost`, not the deployed URL; re-measure once deployed per the acceptance
criteria in `tasks/T019-deploy.md`.
