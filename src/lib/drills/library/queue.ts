// DB-touching wiring for the practice-library top-up (T039): the seam analogous to
// generate.ts's `generateDrillsForUser` — loads what the pure queue-policy function
// (srs.ts's `getMixedDailyQueue`) needs from the DB, and persists any newly-picked library card
// so it "joins SRS on first attempt like any card" (this task's AC).

import type { LeakType } from '../../diagnosis'
import type { ChessLeakDatabase } from '../../db/schema'
import { getDrillCards, getLeaks, putDrillCard } from '../../db'
import type { DrillCard } from '../../db/types'
import { DEFAULT_QUEUE_CAP, getMixedDailyQueue } from '../srs'
import { libraryCategoriesForLeak } from './match'
import { toLibraryCard } from './loader'
import { LIBRARY_POSITIONS, type LibraryPosition } from './positions'

/**
 * Orders the library by "the player's current reported leaks, highest-ranked leak first" (this
 * task's AC): ranks leak records by their persisted `eloCost` (already weighted per
 * `docs/reference/diagnosis-taxonomy.md`'s ranking formula — the same number the report screen
 * sorts by) descending, then yields library positions in each matched category in turn.
 * Categories with no matching leak (or no leaks at all — a brand-new profile with zero analyzed
 * games) fall back to the full library in its natural declaration order, so the queue is never
 * empty even before any leak has been diagnosed.
 */
function orderLibraryByLeaks(leaks: { leakType: string; eloCost: number }[]): LibraryPosition[] {
  const ranked = [...leaks].sort((a, b) => b.eloCost - a.eloCost)
  const orderedCategories: string[] = []
  const seen = new Set<string>()
  for (const leak of ranked) {
    for (const category of libraryCategoriesForLeak(leak.leakType as LeakType)) {
      if (!seen.has(category)) {
        seen.add(category)
        orderedCategories.push(category)
      }
    }
  }
  // Any category not matched by a current leak still needs to be reachable (leak-free profiles,
  // or leaks with no library analogue) — append the rest in declaration order.
  for (const position of LIBRARY_POSITIONS) {
    if (!seen.has(position.category)) {
      seen.add(position.category)
      orderedCategories.push(position.category)
    }
  }

  const byCategory = new Map<string, LibraryPosition[]>()
  for (const position of LIBRARY_POSITIONS) {
    const list = byCategory.get(position.category) ?? []
    list.push(position)
    byCategory.set(position.category, list)
  }

  const out: LibraryPosition[] = []
  for (const category of orderedCategories) {
    out.push(...(byCategory.get(category) ?? []))
  }
  return out
}

/**
 * The full daily queue for `username`: due game-sourced cards first, then library cards matching
 * the player's current leaks (highest-ranked leak first), unseen-before-repeats, up to `cap`.
 * A picked library card is persisted immediately (bulkPut of one) so it "joins SRS on first
 * attempt like any card" — subsequent calls see it via `getDrillCards` and skip re-picking it
 * (the "unseen before repeats" rule), letting its own `srs.dueAt` govern whether it shows up
 * again via the ordinary due-card path above.
 */
export async function getDailyQueueForUser(
  db: ChessLeakDatabase,
  username: string,
  now: number = Date.now(),
  cap: number = DEFAULT_QUEUE_CAP,
): Promise<DrillCard[]> {
  const [existingCards, leaks] = await Promise.all([getDrillCards(db, username), getLeaks(db, username)])
  // Every already-persisted card (game-sourced *and* previously-seen library cards) participates
  // in the ordinary due-queue check below — a library card's own srs.dueAt governs its resurfacing
  // exactly like a game-sourced one, once it has been seen. Only *never-seen* library positions
  // are candidates for the separate top-up pool.
  const seenLibraryIds = new Set(existingCards.filter((c) => c.source === 'library').map((c) => c.id))

  const orderedPositions = orderLibraryByLeaks(leaks)
  const picked: DrillCard[] = []

  function pickLibraryTopUp(remainingSlots: number): DrillCard[] {
    for (const position of orderedPositions) {
      if (picked.length >= remainingSlots) break
      const card = toLibraryCard(position, username, now)
      if (!card) continue
      if (seenLibraryIds.has(card.id)) continue
      picked.push(card)
      seenLibraryIds.add(card.id)
    }
    return picked
  }

  const queue = getMixedDailyQueue(existingCards, pickLibraryTopUp, now, cap)

  // Persist newly-picked library cards so a repeat call (or a later session) sees them as
  // "already seen" and — once solved — lets their own srs.dueAt (not this top-up logic) decide
  // when they resurface, exactly like a game-sourced card.
  await Promise.all(picked.map((card) => putDrillCard(db, card)))

  return queue
}
