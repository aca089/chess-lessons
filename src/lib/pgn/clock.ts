// Clock and time-control parsing helpers for Chess.com PGNs.
// No React imports in this module (see AGENTS.md conventions).
import type { TimeControl } from './types'

/** Matches a `%clk` comment like `[%clk 0:09:58.7]`, capturing H:MM:SS(.S) or H:MM:SS. */
const CLK_RE = /\[%clk\s+(\d+):(\d{2}):(\d{2}(?:\.\d+)?)\]/

/**
 * Extract the clock value (seconds, 0.1s precision) from a move's trailing comment block.
 * Returns undefined if no `%clk` comment is present.
 */
export function parseClockComment(comment: string): number | undefined {
  const match = CLK_RE.exec(comment)
  if (!match) return undefined
  const [, hours, minutes, seconds] = match
  const totalSecs = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
  // Round to 0.1s precision to avoid float noise from division/parsing.
  return Math.round(totalSecs * 10) / 10
}

/**
 * Parse a Chess.com `time_control` string ("600" or "600+5") into base + increment seconds.
 * Falls back to 0/0 for unrecognized or non-standard forms (e.g. daily "1/259200").
 */
export function parseTimeControl(raw: string): TimeControl {
  const plusMatch = /^(\d+)\+(\d+)$/.exec(raw)
  if (plusMatch) {
    const [, base, inc] = plusMatch
    return { baseSecs: Number(base), incrementSecs: Number(inc) }
  }
  const plainMatch = /^(\d+)$/.exec(raw)
  if (plainMatch) {
    const [, base] = plainMatch
    return { baseSecs: Number(base), incrementSecs: 0 }
  }
  return { baseSecs: 0, incrementSecs: 0 }
}

/**
 * Compute time spent on a move from the previous and current clock readings plus increment.
 * Clamped to >= 0 to absorb clock-sync noise (e.g. server rounding making a move look "free").
 */
export function computeTimeSpent(
  prevClockSecs: number,
  currClockSecs: number,
  incrementSecs: number,
): number {
  const spent = prevClockSecs - currClockSecs + incrementSecs
  return Math.max(0, Math.round(spent * 10) / 10)
}
