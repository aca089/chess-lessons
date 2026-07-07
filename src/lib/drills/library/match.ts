// Maps a taxonomy `LeakType` (src/lib/diagnosis/leaks.ts) to the library categories that best
// address it, for the queue's leak-matched top-up (task AC: "library cards matching the player's
// current reported leaks"). No React/DB imports (see AGENTS.md).

import type { LeakType, Motif } from '../../diagnosis'
import type { LibraryCategory } from './positions'

/** Motif tag (leak #4's `missed-tactics:${Motif}` suffix) -> the matching library category. */
const MOTIF_TO_CATEGORY: Partial<Record<Motif, LibraryCategory>> = {
  fork: 'fork',
  'pin-skewer': 'pin-skewer',
  'back-rank': 'back-rank',
  'discovered-attack': 'discovered-attack',
  'trapped-piece': 'trapped-piece',
  // 'mate-pattern' and 'material-capture' have no single dedicated library category of their
  // own — mate-pattern is covered by back-rank's mating-pattern practice, and material-capture
  // (the motif classifier's fallback bucket) is covered by hanging-piece practice, the closest
  // "spot the free/undefended material" analogue in the library.
  'mate-pattern': 'back-rank',
  'material-capture': 'hanging-piece',
}

/**
 * Library categories that address a given leak type, ordered best-match-first. Returns an empty
 * array for leak types with no library analogue (leaks 1/2/6/8 — fast-move blunders, time-pressure
 * errors, opening leaks, and tilt are about timing/context, not a tactical pattern a static
 * curated position can drill).
 */
export function libraryCategoriesForLeak(leakType: LeakType): LibraryCategory[] {
  if (leakType === 'hanging-pieces') return ['hanging-piece']
  if (leakType === 'conversion-failure') return ['conversion-technique']
  if (leakType.startsWith('endgame-leak:')) return ['endgame-technique']
  if (leakType.startsWith('missed-tactics:')) {
    const motif = leakType.slice('missed-tactics:'.length) as Motif
    const category = MOTIF_TO_CATEGORY[motif]
    return category ? [category] : []
  }
  return []
}
