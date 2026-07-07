// Drill screen (T016): the daily training experience. Card flow per this
// task's AC — board + side-to-move + provenance line + prompt + progress —
// with drag/tap move input, hint, "show solution", and an end-of-queue
// summary. Provenance line is a product principle (docs/PRODUCT.md: "Never
// drop the provenance line") so it's rendered on every card, unconditionally.
// T039: the badge is visually distinct for game-sourced vs. curated-library
// cards (this screen is the only card view that exists today — there is no
// separate browsable drill "list" screen yet, see implementation-notes.md's
// T039 deviation entry).
import { useCallback, useMemo, useState } from 'react'
import { Screen } from '../../app/Screen'
import { useAppStore } from '../../app/store'
import { db } from '../../lib/db'
import { createEngine } from '../../engine'
import { ExplanationPanel } from './ExplanationPanel'
import { InteractiveBoard } from './InteractiveBoard'
import { ProvenanceBadge } from './ProvenanceBadge'
import {
  attemptMove,
  gradeSession,
  hintSquare as computeHintSquare,
  isOriginalMistake,
  markHintUsed,
  remainingLinePositions,
  showSolution,
  type DrillGrade,
} from './session'
import { useCardExplanation } from './useCardExplanation'
import { useDrillSession } from './useDrillSession'

const GRADE_LABEL: Record<DrillGrade, string> = {
  failed: 'Needed the solution',
  'with-hints': 'Solved with a hint',
  clean: 'Solved cleanly',
}

const GRADE_BADGE_CLASS: Record<DrillGrade, string> = {
  failed: 'bg-rose-500/20 text-rose-300',
  'with-hints': 'bg-amber-500/20 text-amber-300',
  clean: 'bg-emerald-500/20 text-emerald-300',
}

type FeedbackKind = 'wrong' | 'own-mistake' | undefined

function EmptyState() {
  return (
    <>
      <h1 className="text-xl font-semibold">Drills</h1>
      <p className="mt-2 text-slate-400">
        No drills are due right now. Keep playing and analyzing — new cards come from your own mistakes.
      </p>
    </>
  )
}

function SessionSummary({ results }: { results: { cardId: string; grade: DrillGrade }[] }) {
  const counts = { failed: 0, 'with-hints': 0, clean: 0 } as Record<DrillGrade, number>
  for (const r of results) counts[r.grade]++

  return (
    <>
      <h1 className="text-xl font-semibold">Session complete</h1>
      <p className="mt-2 text-slate-400">
        You solved {results.length} card{results.length === 1 ? '' : 's'} today.
      </p>
      <ul className="mt-4 space-y-2">
        {(['clean', 'with-hints', 'failed'] as DrillGrade[]).map((grade) => (
          <li key={grade} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-800/50 px-4 py-2">
            <span className="text-sm text-slate-200">{GRADE_LABEL[grade]}</span>
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${GRADE_BADGE_CLASS[grade]}`}>
              {counts[grade]}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

export default function DrillsScreen() {
  const username = useAppStore((s) => s.username)
  const { state, setCurrent, finishCurrentCard, empty, sessionComplete } = useDrillSession(db, username)
  const [feedback, setFeedback] = useState<FeedbackKind>(undefined)
  const [wrongSquare, setWrongSquare] = useState<string | undefined>(undefined)
  /** FEN being shown mid-animation for "show solution"; overrides `current.fen` while stepping through the line. */
  const [animatingFen, setAnimatingFen] = useState<string | undefined>(undefined)

  const current = state.current
  const orientation = current ? (current.card.sideToMove === 'w' ? 'white' : 'black') : 'white'
  const hint = current ? computeHintSquare(current) : undefined
  const boardFen = animatingFen ?? current?.fen

  const grade = current ? gradeSession(current) : undefined
  const showExplanation = !!current?.complete && !animatingFen
  const { best, worst, worstStartFen, loadingWorst } = useCardExplanation(
    db,
    username ?? '',
    current?.card,
    showExplanation,
    grade === 'failed',
    createEngine,
  )

  const handleContinue = useCallback(() => {
    void finishCurrentCard()
  }, [finishCurrentCard])

  const handleUserMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      if (!current) return false
      const attempt = { from, to, ...(promotion ? { promotion } : {}) }

      // Check "that's what you played" up front — attemptMove validates
      // legality against the expected line's position, so an
      // illegal-for-this-position move is rejected below regardless.
      if (isOriginalMistake(current, attempt)) {
        setFeedback('own-mistake')
        setWrongSquare(to)
        setTimeout(() => {
          setFeedback(undefined)
          setWrongSquare(undefined)
        }, 1200)
        return false
      }

      const { state: nextCardState, outcome } = attemptMove(current, attempt)

      if (outcome.kind === 'illegal') {
        return false
      }

      if (outcome.kind === 'wrong-move') {
        setFeedback('wrong')
        setWrongSquare(to)
        setTimeout(() => {
          setFeedback(undefined)
          setWrongSquare(undefined)
        }, 600)
        return false
      }

      setFeedback(undefined)
      setWrongSquare(undefined)
      setCurrent(() => nextCardState)
      // Completion no longer immediately advances to the next card — the
      // explanation panel below (rendered while `current.complete` is true)
      // holds the finished card on screen until the user taps "Continue"
      // (T038: "Teach, don't just grade" — the board must stay put long
      // enough to actually explain the position).
      return true
    },
    [current, setCurrent],
  )

  const handleHint = useCallback(() => {
    setCurrent((s) => markHintUsed(s))
  }, [setCurrent])

  const ANIMATION_STEP_MS = 500

  const handleShowSolution = useCallback(() => {
    if (!current) return
    const positions = remainingLinePositions(current)

    // Step through each remaining ply's position before landing on the
    // final state — this task's AC calls for "show solution (animate the
    // line)" rather than jumping straight to the end.
    positions.forEach((fen, i) => {
      setTimeout(() => setAnimatingFen(fen), (i + 1) * ANIMATION_STEP_MS)
    })

    setTimeout(
      () => {
        setAnimatingFen(undefined)
        setCurrent((s) => showSolution(s))
        // Falls through to the explanation panel (current.complete is now
        // true) rather than advancing immediately — same "Continue" gate as
        // a normal solve.
      },
      (positions.length + 1) * ANIMATION_STEP_MS,
    )
  }, [current, setCurrent])

  const progressLabel = useMemo(() => {
    if (!current || state.totalInSession === 0) return undefined
    const doneCount = state.totalInSession - state.queue.length + 1
    return `${doneCount} of ${state.totalInSession}`
  }, [current, state.totalInSession, state.queue.length])

  if (state.loading) {
    return (
      <Screen title="Drills">
        <p className="mt-6 text-slate-400">Loading…</p>
      </Screen>
    )
  }

  if (!username) {
    return (
      <Screen title="Drills">
        <h1 className="text-xl font-semibold">Drills</h1>
        <p className="mt-2 text-slate-400">
          No active profile yet. Head to Start and enter a Chess.com username to begin.
        </p>
      </Screen>
    )
  }

  if (empty) {
    return (
      <Screen title="Drills">
        <EmptyState />
      </Screen>
    )
  }

  if (sessionComplete) {
    return (
      <Screen title="Drills">
        <SessionSummary results={state.results} />
      </Screen>
    )
  }

  if (!current) {
    return (
      <Screen title="Drills">
        <p className="mt-6 text-slate-400">Loading…</p>
      </Screen>
    )
  }

  return (
    <Screen title="Drills">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Drills</h1>
        {progressLabel && <span className="text-sm text-slate-400">{progressLabel}</span>}
      </div>

      <p className="mt-2 text-sm text-slate-300">
        {current.card.sideToMove === 'w' ? 'White' : 'Black'} to move — find the better move.
      </p>

      <div className="mt-4">
        <InteractiveBoard
          fen={boardFen ?? current.fen}
          orientation={orientation}
          hintSquare={animatingFen ? undefined : hint}
          shakeSquare={wrongSquare}
          onUserMove={animatingFen ? () => false : handleUserMove}
        />
      </div>

      {feedback === 'wrong' && (
        <p className="mt-3 text-center text-sm font-medium text-rose-300" role="alert">
          Not quite — try again.
        </p>
      )}
      {feedback === 'own-mistake' && (
        <p className="mt-3 text-center text-sm font-medium text-amber-300" role="alert">
          That's what you played in the game — and it lost. Try something else.
        </p>
      )}

      <div className="mt-3">
        {state.provenance ? (
          <ProvenanceBadge provenance={state.provenance} userMove={current.card.userMove} />
        ) : (
          <p className="text-xs text-slate-500">…</p>
        )}
      </div>

      {!showExplanation && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleHint}
            disabled={!!animatingFen}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:border-amber-500/50 disabled:opacity-50"
          >
            Hint
          </button>
          <button
            type="button"
            onClick={handleShowSolution}
            disabled={!!animatingFen}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:border-rose-500/50 disabled:opacity-50"
          >
            Show solution
          </button>
        </div>
      )}

      {current.usedHelp && !showExplanation && grade && (
        <p className="mt-3 text-xs text-slate-500" data-testid="grade-preview">
          This card will be graded as "{GRADE_LABEL[grade]}".
        </p>
      )}

      {showExplanation && grade && (
        <>
          <p className="mt-3 text-sm font-semibold" data-testid="grade-result">
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${GRADE_BADGE_CLASS[grade]}`}
            >
              {GRADE_LABEL[grade]}
            </span>
          </p>

          {best && (
            <ExplanationPanel
              title="Why this works"
              explanation={best}
              startFen={current.card.fen}
              orientation={orientation}
              accentClassName="text-emerald-300"
            />
          )}

          {grade === 'failed' && (
            <>
              {loadingWorst && <p className="mt-3 text-xs text-slate-500">Checking why your move fails…</p>}
              {worst && worstStartFen && (
                <ExplanationPanel
                  title="Why your move doesn't work"
                  explanation={worst}
                  startFen={worstStartFen}
                  orientation={orientation}
                  accentClassName="text-rose-300"
                />
              )}
            </>
          )}

          <button
            type="button"
            onClick={handleContinue}
            className="mt-4 w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            Continue
          </button>
        </>
      )}
    </Screen>
  )
}
