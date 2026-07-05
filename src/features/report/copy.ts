// Plain-language names and one-line descriptions for all 8 taxonomy leak
// types (docs/reference/diagnosis-taxonomy.md), keyed off the exact
// `LeakType` strings `src/lib/diagnosis/leaks.ts` produces. Centralized here
// (not duplicated in report/detail UI) so wording is consistent app-wide —
// this task's acceptance criterion. No React imports (pure copy + lookup
// logic); consumed by the report screen component.
import type { LeakType } from '../../lib/diagnosis/leaks'
import type { Motif } from '../../lib/diagnosis/motifs/types'

export interface LeakCopy {
  /** Plain-language leak name, e.g. "Fast-move blunders". */
  name: string
  /** One-line description of what the leak means for the player. */
  description: string
}

/** Human-readable label for each motif, used inside leak #4's per-motif copy. */
const MOTIF_LABELS: Record<Motif, string> = {
  'mate-pattern': 'missed mates',
  'back-rank': 'back-rank mates',
  fork: 'forks',
  'pin-skewer': 'pins and skewers',
  'discovered-attack': 'discovered attacks',
  'trapped-piece': 'trapped pieces',
  'material-capture': 'tactical shots',
}

/** Base copy for the 8 taxonomy leak numbers (v1) that don't carry a dynamic suffix. */
const BASE_COPY: Record<string, LeakCopy> = {
  'fast-move-blunders': {
    name: 'Fast-move blunders',
    description: 'Blunders played in under 10 seconds with plenty of clock left — moving on instinct instead of checking.',
  },
  'time-pressure-errors': {
    name: 'Time-pressure errors',
    description: 'Mistakes and blunders that pile up once the clock gets low, including games lost on time from winning positions.',
  },
  'hanging-pieces': {
    name: 'Hanging pieces',
    description: 'Blunders that leave a piece undefended or underdefended for a single free capture.',
  },
  'conversion-failure': {
    name: "Conversion failure",
    description: 'Games reached a clearly winning position but were not converted into a win.',
  },
  tilt: {
    name: 'Tilt after losses',
    description: 'Games started soon after a loss show a higher rate of mistakes than your usual baseline.',
  },
}

function missedTacticsCopy(motif: Motif): LeakCopy {
  const label = MOTIF_LABELS[motif]
  return {
    name: `Missed ${label}`,
    description: `Your opponent left a tactic on the board (${label}) and you did not find it.`,
  }
}

function openingLeakCopy(ecoFamily: string): LeakCopy {
  return {
    name: `Opening leak: ${ecoFamily}`,
    description: `Games in the ${ecoFamily} opening family score worse than your other openings, or fall behind by move 20.`,
  }
}

const MATERIAL_SIGNATURE_LABELS: Record<string, string> = {
  'R-ending': 'rook endings',
  'pawn-ending': 'pawn endings',
  'minor-piece': 'minor-piece endings',
  'Q-ending': 'queen endings',
}

function endgameLeakCopy(signature: string): LeakCopy {
  const label = MATERIAL_SIGNATURE_LABELS[signature] ?? signature
  return {
    name: `Endgame leak: ${label}`,
    description: `You reach ${label} with a winning advantage but don't close the game out.`,
  }
}

/**
 * Resolves plain-language copy for any `LeakType`, including the dynamic
 * per-motif (`missed-tactics:*`), per-ECO-family (`opening-leak:*`), and
 * per-material-signature (`endgame-leak:*`) variants leak aggregation emits.
 * Falls back to a generic label rather than throwing — an unrecognized
 * dynamic suffix should never blank the report (conservative, per
 * implementation-notes.md's deviation rule).
 */
export function copyForLeakType(leakType: LeakType | string): LeakCopy {
  const base = BASE_COPY[leakType]
  if (base) return base

  if (leakType.startsWith('missed-tactics:')) {
    const motif = leakType.slice('missed-tactics:'.length) as Motif
    return missedTacticsCopy(motif)
  }
  if (leakType.startsWith('opening-leak:')) {
    return openingLeakCopy(leakType.slice('opening-leak:'.length))
  }
  if (leakType.startsWith('endgame-leak:')) {
    return endgameLeakCopy(leakType.slice('endgame-leak:'.length))
  }

  return { name: leakType, description: 'A recurring pattern found in your games.' }
}
