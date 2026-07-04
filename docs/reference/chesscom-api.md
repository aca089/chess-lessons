# Chess.com public API — verified facts

Verified live on 2026-07-04. Implement against this file, not memory. If the API contradicts this doc, update the doc and note it in your task's completion notes.

## Endpoints

- `GET https://api.chess.com/pub/player/{username}/games/archives` → `{ archives: string[] }`, one URL per month the player has games.
- `GET https://api.chess.com/pub/player/{username}/games/{YYYY}/{MM}` → `{ games: Game[] }` for that month.
- `GET https://api.chess.com/pub/player/{username}` → profile (exists check, avatar).
- `GET https://api.chess.com/pub/player/{username}/stats` → per-time-class ratings (`chess_rapid.last.rating`).

No auth. CORS is open (`Access-Control-Allow-Origin: *`) — fetch directly from the browser.

## Game object fields (verified)

`uuid`, `url`, `pgn`, `time_class` (`"rapid"` — our filter), `time_control` (e.g. `"600"` or `"600+5"` base+increment seconds), `rated`, `rules` (keep only `"chess"` — excludes variants like chess960/bughouse), `eco`, `end_time` (epoch), `fen` (final position), `white`/`black` (`{ username, rating, result }`), `accuracies` (**only present when someone ran game review — do not rely on it; we compute our own evals**).

## PGN specifics

- Every move carries a clock comment at 0.1s precision: `1. e4 {[%clk 0:09:58.7]}`. This powers all time-based diagnosis. Parse it; never discard it.
- Headers include `ECO`, `ECOUrl` (names the exact variation), `Termination` (human string: "X won by resignation" / "on time" / "by checkmate", or draw reason), `TimeControl`, `UTCDate`/`UTCTime`, `WhiteElo`/`BlackElo`, `CurrentPosition` (final FEN).
- Result per player is also in the JSON `white.result`/`black.result` (`win`, `checkmated`, `timeout`, `resigned`, `stalemate`, `agreed`, `repetition`, `insufficient`, `abandoned`, ...). Prefer these enums over parsing the Termination string.

## Etiquette and gotchas

- Send a descriptive `User-Agent` header identifying the app.
- **Serial requests only** — Chess.com asks for no parallel fetching; parallel bursts get 429s. All fetches go through the single client in `src/lib/chesscom/` with a queue.
- Usernames in URLs are lowercase; the API treats them case-insensitively but returns canonical casing in the profile.
- Archives are month-granular: incremental sync = refetch current month (and any month after `lastSyncAt`), then dedupe by `uuid`.
- Monthly responses can be large (a heavy player: 700+ games/month). Filter to `time_class === "rapid" && rules === "chess"` before persisting.
- 404 on profile = username does not exist; distinguish this from network failure in the UI.
- Responses include `Last-Modified`/`ETag`; sending `If-None-Match` on refetch of the current month is a cheap win (304).
