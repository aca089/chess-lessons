// Leak detail screen (T014). Tapping a leak card on the report (T013) routes
// here with the leak type in the URL; this renders the evidence positions (or
// games, for game-level leaks) backing that diagnosis, so every claim in the
// report is auditable against the user's own games.
import { Link, useParams } from 'react-router-dom'
import { Screen } from '../../../app/Screen'
import { useAppStore } from '../../../app/store'
import { db } from '../../../lib/db'
import { Board } from '../../shared/Board'
import { copyForLeakType } from '../copy'
import { evidenceLine } from '../evidenceLine'
import { moveSquares, type EvidenceRow, type GameEvidence, type MoveEvidence } from './evidence'
import { useLeakDetail } from './useLeakDetail'

function formatDate(endTimeSecs: number): string {
  return new Date(endTimeSecs * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

const RESULT_LABEL: Record<string, string> = {
  win: 'Won',
  checkmated: 'Lost (checkmate)',
  timeout: 'Lost on time',
  resigned: 'Lost (resigned)',
  abandoned: 'Lost (abandoned)',
  agreed: 'Drew',
  repetition: 'Drew (repetition)',
  stalemate: 'Drew (stalemate)',
  insufficient: 'Drew (insufficient material)',
  timevsinsufficient: 'Drew (time vs. insufficient)',
  '50move': 'Drew (50-move rule)',
  lose: 'Lost',
}

function resultLabel(result: string): string {
  return RESULT_LABEL[result] ?? result
}

function ProvenanceLine({ opponent, endTime, gameUrl }: { opponent: string; endTime: number; gameUrl: string }) {
  return (
    <p className="mt-2 text-xs text-slate-500">
      vs {opponent} · {formatDate(endTime)} ·{' '}
      <a
        href={gameUrl}
        target="_blank"
        rel="noreferrer"
        className="text-emerald-400 underline underline-offset-2 hover:text-emerald-300"
      >
        view game on chess.com
      </a>
    </p>
  )
}

function MoveEvidenceCard({ row }: { row: MoveEvidence }) {
  const played = moveSquares(row.fenBefore, row.userMove)
  const best = row.bestMove ? moveSquares(row.fenBefore, row.bestMove) : undefined

  return (
    <li className="rounded-lg border border-slate-800 bg-slate-800/50 p-4">
      <Board
        fen={row.fenBefore}
        orientation={row.playerColor === 'w' ? 'white' : 'black'}
        highlightSquares={
          played
            ? [
                { square: played.from, color: 'rgba(244, 63, 94, 0.35)' },
                { square: played.to, color: 'rgba(244, 63, 94, 0.35)' },
              ]
            : []
        }
        arrows={best ? [[best.from as never, best.to as never]] : []}
      />
      <div className="mt-3 space-y-1 text-sm">
        <p className="text-slate-200">
          You played <span className="font-semibold text-rose-300">{row.userMove}</span>
          {row.bestMove && (
            <>
              {' '}
              · best was <span className="font-semibold text-emerald-300">{row.bestMove}</span>
            </>
          )}
        </p>
        <p className="text-slate-400">Cost ≈{Math.round(row.winPDrop)} win-probability points</p>
      </div>
      <ProvenanceLine opponent={row.opponent} endTime={row.endTime} gameUrl={row.gameUrl} />
    </li>
  )
}

function GameEvidenceCard({ row }: { row: GameEvidence }) {
  return (
    <li className="rounded-lg border border-slate-800 bg-slate-800/50 p-4">
      <p className="text-sm font-medium text-slate-200">{resultLabel(row.result)}</p>
      <ProvenanceLine opponent={row.opponent} endTime={row.endTime} gameUrl={row.gameUrl} />
    </li>
  )
}

function EvidenceList({ rows }: { rows: EvidenceRow[] }) {
  if (rows.length === 0) {
    return <p className="mt-6 text-sm text-slate-400">No evidence positions available yet.</p>
  }
  return (
    <ul className="mt-6 space-y-4">
      {rows.map((row) =>
        row.kind === 'move' ? (
          <MoveEvidenceCard key={`${row.gameId}:${row.ply}`} row={row} />
        ) : (
          <GameEvidenceCard key={row.gameId} row={row} />
        ),
      )}
    </ul>
  )
}

export default function LeakDetailScreen() {
  const { leakType } = useParams<{ leakType: string }>()
  const decodedLeakType = leakType ? decodeURIComponent(leakType) : undefined
  const username = useAppStore((s) => s.username)
  const { loading, leak, evidence } = useLeakDetail(db, username, decodedLeakType)

  if (loading) {
    return (
      <Screen title="Leak detail">
        <p className="mt-6 text-slate-400">Loading…</p>
      </Screen>
    )
  }

  if (!leak || !decodedLeakType) {
    return (
      <Screen title="Leak detail">
        <h1 className="text-xl font-semibold">Leak not found</h1>
        <p className="mt-2 text-slate-400">
          This leak isn't in your current report — it may not have enough evidence yet.
        </p>
        <Link to="/report" className="mt-4 inline-block text-emerald-400 underline underline-offset-2">
          Back to report
        </Link>
      </Screen>
    )
  }

  const copy = copyForLeakType(leak.leakType)

  return (
    <Screen title={copy.name}>
      <Link to="/report" className="text-xs text-slate-500 underline underline-offset-2 hover:text-slate-300">
        ← Back to report
      </Link>
      <h1 className="mt-2 text-xl font-semibold">{copy.name}</h1>
      <p className="mt-2 text-sm text-slate-400">{copy.description}</p>
      <p className="mt-1 text-xs text-slate-500">{evidenceLine(leak)}</p>

      <EvidenceList rows={evidence} />
    </Screen>
  )
}
