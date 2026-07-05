// Serial fetch queue for the Chess.com API. Chess.com asks for no parallel
// fetching — parallel bursts get 429s — so every request in the app flows
// through this single queue, one at a time, with retry-with-backoff.
import { ChessComRequestError, UserNotFound } from './errors'

const USER_AGENT = 'chess-leak-finder/0.1 (contact: https://github.com/chess-leak-finder)'

const MAX_ATTEMPTS = 3
const BASE_DELAY_MS = 300

/** Retryable: 429 (rate limit) and any 5xx server error. */
function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// Every call to `enqueue` is chained onto this promise so requests run
// strictly one-at-a-time, regardless of how many callers invoke it concurrently.
let tail: Promise<unknown> = Promise.resolve()

/**
 * Enqueue a GET request against the given URL. Runs after all previously
 * queued requests complete. Retries up to MAX_ATTEMPTS on 429/5xx/network
 * errors with exponential backoff. A 404 is never retried and, for profile
 * lookups, is surfaced by the caller as UserNotFound.
 */
export function enqueue<T>(url: string, opts?: { treat404AsUserNotFound?: string }): Promise<T> {
  const run = async (): Promise<T> => {
    let lastError: unknown

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent': USER_AGENT,
          },
        })

        if (response.status === 404) {
          if (opts?.treat404AsUserNotFound) {
            throw new UserNotFound(opts.treat404AsUserNotFound)
          }
          throw new ChessComRequestError(`Not found: ${url}`, url, 404)
        }

        if (!response.ok) {
          if (isRetryableStatus(response.status) && attempt < MAX_ATTEMPTS) {
            lastError = new ChessComRequestError(
              `Chess.com API error ${response.status} for ${url}`,
              url,
              response.status,
            )
            await delay(BASE_DELAY_MS * 2 ** (attempt - 1))
            continue
          }
          throw new ChessComRequestError(
            `Chess.com API error ${response.status} for ${url}`,
            url,
            response.status,
          )
        }

        return (await response.json()) as T
      } catch (err) {
        if (err instanceof UserNotFound || (err instanceof ChessComRequestError && err.status === 404)) {
          throw err
        }
        lastError = err
        if (attempt < MAX_ATTEMPTS) {
          await delay(BASE_DELAY_MS * 2 ** (attempt - 1))
          continue
        }
      }
    }

    if (lastError instanceof ChessComRequestError || lastError instanceof UserNotFound) {
      throw lastError
    }
    throw new ChessComRequestError(
      `Chess.com API request failed after ${MAX_ATTEMPTS} attempts: ${url}`,
      url,
    )
  }

  const result = tail.then(run, run)
  // Keep the chain alive even if this request fails, so later requests
  // still get their turn; swallow here, the real error propagates via `result`.
  tail = result.catch(() => undefined)
  return result
}
