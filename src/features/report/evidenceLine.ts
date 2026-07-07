// Formats the "specific evidence line" the report card shows per leak, e.g.
// "14 blunders in under 10 seconds with 5+ minutes left · 100 games, Mar-Jul"
// (docs/PRODUCT.md screen 3 / this task's Context note). Pure formatting, no
// React imports — kept separate from copy.ts since this depends on the
// scored `Leak` (event/game counts, date range), not just the leak type.
import type { Leak } from '../../lib/diagnosis/rank'

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const

function monthLabel(epochSeconds: number): string {
  return MONTHS[new Date(epochSeconds * 1000).getUTCMonth()] as string
}

/** "Mar-Jul" for a range, or a single month if the leak's evidence spans one month only. */
export function dateRangeLabel(earliestEndTime: number, latestEndTime: number): string {
  const start = monthLabel(earliestEndTime)
  const end = monthLabel(latestEndTime)
  return start === end ? start : `${start}-${end}`
}

/** "14 events · 100 games, Mar-Jul" — always-auditable evidence line for a leak card. */
export function evidenceLine(leak: Leak): string {
  const eventWord = leak.events.length === 1 ? 'event' : 'events'
  const gameWord = leak.gamesAffected === 1 ? 'game' : 'games'
  const range = dateRangeLabel(leak.earliestEndTime, leak.latestEndTime)
  return `${leak.events.length} ${eventWord} · ${leak.gamesAffected} ${gameWord}, ${range}`
}

/**
 * "early signal — 2 games" / "early signal — 2 events" label for a leak below its full-confidence
 * minimum but at or above the reporting floor (docs/reference/diagnosis-taxonomy.md's "Reporting
 * floor"; docs/PRODUCT.md's "Confidence, not silence"). Uses `sampleSize` (the same count gated
 * against `minSample`/the floor) so the exact number always matches what actually qualified the
 * leak, whether that's raw events (leaks 1-4) or games affected (leaks 5-8).
 */
export function earlySignalLabel(leak: Leak): string {
  const singular = leak.sampleUnit === 'games' ? 'game' : 'event'
  const word = leak.sampleSize === 1 ? singular : `${singular}s`
  return `Early signal — ${leak.sampleSize} ${word}`
}
