// Provenance badge (T039): renders a drill card's "Never drop the provenance line" text
// (docs/PRODUCT.md) distinctly for game-sourced vs. curated-library cards — the two "must be
// visually distinct at a glance" per this task's AC. Game-sourced keeps the pre-T039 wording
// ("From your game vs {opponent} · {date} — you played {move} here and lost ground"); library
// cards get "Practice position · {theme}" with no user-move callout (there is none to reference).
import type { DrillProvenance } from './useDrillSession'

function formatDate(endTimeSecs: number): string {
  return new Date(endTimeSecs * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export interface ProvenanceBadgeProps {
  provenance: DrillProvenance
  /** The user's own mistake move from the source game — only meaningful for game-sourced cards. */
  userMove: string
}

export function ProvenanceBadge({ provenance, userMove }: ProvenanceBadgeProps) {
  if (provenance.source === 'library') {
    return (
      <p
        data-testid="provenance-badge"
        data-provenance-source="library"
        className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/40 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300"
      >
        <span aria-hidden="true">&#9819;</span> Practice position &middot; {provenance.opponent}
      </p>
    )
  }

  return (
    <p data-testid="provenance-badge" data-provenance-source="game" className="text-xs text-slate-500">
      From your game vs {provenance.opponent} &middot; {formatDate(provenance.playedAt)} — you played{' '}
      <span className="font-semibold text-rose-300">{userMove}</span> here and lost ground.
    </p>
  )
}
