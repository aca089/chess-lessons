// Hook driving the drill screen (T016): loads today's due queue, tracks the
// active card's session state, and reports each finished card's result to an
// SRS "result hook" — a placeholder here since the real scheduler is T017's
// scope ("Wired into the T016 result hook" is T017's own acceptance
// criterion, i.e. T017 plugs into this shape once it merges). Per this task's
// Context ("until T017 merges, use dueAt ordering directly"), the queue is
// ordered by `getDailyQueue` in session.ts using `srs.dueAt` as-is — no SM-2
// interval math lives here.
//
// UI-lifecycle glue (DB reads + React state), same pattern as
// report/useReport.ts and report/detail/useLeakDetail.ts — no diagnosis/db
// internals invented here.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChessLeakDatabase } from '../../lib/db/schema'
import { getDrillCards, getGame, putDrillCard } from '../../lib/db'
import type { DrillCard } from '../../lib/db/types'
import { generateDrillsForUser } from '../../lib/drills/generate'
import { getDailyQueue, gradeSession, startCardSession, type CardSessionState, type DrillGrade } from './session'

export interface DrillProvenance {
  opponent: string
  playedAt: number
  gameUrl?: string
}

export interface SessionSummaryEntry {
  cardId: string
  grade: DrillGrade
}

export interface DrillSessionState {
  loading: boolean
  /** Cards in today's queue that haven't been completed yet. */
  queue: DrillCard[]
  /** The card currently being solved, if any. */
  current: CardSessionState | undefined
  /** Provenance (opponent/date) for the current card's source game, if loaded. */
  provenance: DrillProvenance | undefined
  /** Results so far this session, for the end-of-queue summary. */
  results: SessionSummaryEntry[]
  totalInSession: number
}

/**
 * Default SRS update applied until T017 merges: bumps `dueAt` forward by a
 * fixed, conservative amount per grade so a card doesn't loop infinitely in
 * the same session, without inventing SM-2 interval math (T017's scope).
 * Failed cards come back soonest, clean cards latest — same ordering
 * direction the real scheduler will have, just without ease/interval fields.
 */
const PLACEHOLDER_REVIEW_DELAY_MS: Record<DrillGrade, number> = {
  failed: 10 * 60 * 1000, // 10 minutes — come back soon, same session possible
  'with-hints': 24 * 60 * 60 * 1000, // 1 day
  clean: 2 * 24 * 60 * 60 * 1000, // 2 days, matching T017's documented initial clean interval
}

/** The result hook signature T017 will replace: given a finished card + grade, returns its updated `srs`. */
export type SrsResultHook = (card: DrillCard, grade: DrillGrade, now: number) => DrillCard['srs']

/** Placeholder result hook — see `PLACEHOLDER_REVIEW_DELAY_MS` doc comment above. */
export const defaultSrsResultHook: SrsResultHook = (card, grade, now) => ({
  ...card.srs,
  reps: card.srs.reps + 1,
  dueAt: now + PLACEHOLDER_REVIEW_DELAY_MS[grade],
})

async function loadProvenance(db: ChessLeakDatabase, card: DrillCard, username: string): Promise<DrillProvenance> {
  const record = await getGame(db, card.gameId)
  if (!record) return { opponent: 'unknown opponent', playedAt: card.playedAt }
  const isWhite = record.white.username.toLowerCase() === username.toLowerCase()
  const opponent = isWhite ? record.black.username : record.white.username
  return { opponent, playedAt: card.playedAt, gameUrl: record.url }
}

export interface UseDrillSessionOptions {
  now?: number
  cap?: number
  resultHook?: SrsResultHook
}

export function useDrillSession(
  db: ChessLeakDatabase,
  username: string | null,
  options: UseDrillSessionOptions = {},
) {
  // `now` must stay stable across re-renders when the caller doesn't supply
  // one — `options.now ?? Date.now()` recomputed on every render would feed
  // a new value into the load effect's deps below every time, re-querying
  // `getDrillCards` (and re-filtering by dueAt) after every state change,
  // including right after `finishCurrentCard` pushes a card's `dueAt` into
  // the future — which would flip the queue back to "empty" the instant a
  // card is finished. Captured once per mount via useState's lazy initializer.
  const [fallbackNow] = useState(() => Date.now())
  const now = options.now ?? fallbackNow
  const cap = options.cap ?? 6
  const resultHook = options.resultHook ?? defaultSrsResultHook

  const [state, setState] = useState<DrillSessionState>({
    loading: true,
    queue: [],
    current: undefined,
    provenance: undefined,
    results: [],
    totalInSession: 0,
  })

  // Mirrors `state` synchronously so `finishCurrentCard` (an async callback)
  // can read the card it's finishing without racing a stale closure over
  // `state` captured at the time the callback was created.
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    if (!username) {
      setState((prev) => ({ ...prev, loading: false }))
      return
    }
    let disposed = false

    async function load() {
      // A user who goes straight to /drills without ever visiting /report
      // must still get cards (this task's AC) — /report's useReport hook
      // triggers generation after leak recompute, but that's not guaranteed
      // to have run yet for this session. Best-effort: generation failure
      // (e.g. no analyzed games yet) shouldn't block showing whatever cards
      // already exist. `now` (this hook's own stable clock) is passed
      // through explicitly so a freshly generated card's `dueAt` lines up
      // with the same clock `getDailyQueue` filters by below — using
      // `Date.now()` internally here would stamp `dueAt` a tick *after* the
      // `now` already captured at mount, making a brand-new card look "not
      // yet due" and silently disappear from its own first queue.
      try {
        await generateDrillsForUser(db, username as string, now)
      } catch {
        // best-effort, see comment above
      }
      if (disposed) return
      const allCards = await getDrillCards(db, username as string)
      const queue = getDailyQueue(allCards, now, { cap })
      if (disposed) return
      const first = queue[0]
      const provenance = first ? await loadProvenance(db, first, username as string) : undefined
      if (disposed) return
      setState({
        loading: false,
        queue,
        current: first ? startCardSession(first) : undefined,
        provenance,
        results: [],
        totalInSession: queue.length,
      })
    }

    void load()
    return () => {
      disposed = true
    }
  }, [db, username, now, cap])

  const setCurrent = useCallback((updater: (s: CardSessionState) => CardSessionState) => {
    setState((prev) => (prev.current ? { ...prev, current: updater(prev.current) } : prev))
  }, [])

  /**
   * Finishes the current card: persists its SRS update, records the result,
   * and advances to the next card. The DB write happens here (awaited by the
   * caller), not inside the `setState` updater — updater functions must stay
   * pure/side-effect-free since React may invoke them more than once for the
   * same commit, which would otherwise risk a duplicate or out-of-order write.
   */
  const finishCurrentCard = useCallback(async () => {
    const currentAtCallTime = stateRef.current.current
    if (!currentAtCallTime) return

    const grade = gradeSession(currentAtCallTime)
    const updatedSrs = resultHook(currentAtCallTime.card, grade, now)
    const updatedCard: DrillCard = { ...currentAtCallTime.card, srs: updatedSrs }
    await putDrillCard(db, updatedCard)

    setState((prev) => {
      if (!prev.current || prev.current.card.id !== currentAtCallTime.card.id) return prev
      const remaining = prev.queue.slice(1)
      const next = remaining[0]
      return {
        ...prev,
        queue: remaining,
        current: next ? startCardSession(next) : undefined,
        provenance: undefined, // reloaded by the effect below
        results: [...prev.results, { cardId: prev.current.card.id, grade }],
      }
    })
  }, [db, resultHook, now])

  // Load provenance for whichever card becomes current after `finishCurrentCard`.
  useEffect(() => {
    if (!state.current || !username) return
    let disposed = false
    void loadProvenance(db, state.current.card, username).then((p) => {
      if (!disposed) setState((prev) => ({ ...prev, provenance: p }))
    })
    return () => {
      disposed = true
    }
    // Only re-run when the current card identity changes, not on every session tweak.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.current?.card.id])

  // Cheap booleans derived every render — not worth memoizing, which avoids
  // the exhaustive-deps churn of depending on the nested `state.current`.
  const empty = !state.loading && state.totalInSession === 0
  const sessionComplete = !state.loading && state.totalInSession > 0 && !state.current

  return { state, setCurrent, finishCurrentCard, empty, sessionComplete }
}
