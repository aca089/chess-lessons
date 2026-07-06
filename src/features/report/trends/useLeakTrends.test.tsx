import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { createDatabase, type ChessLeakDatabase } from '../../../lib/db/schema'
import { useLeakTrends } from './useLeakTrends'

const { buildGameLeakInputsForUserMock } = vi.hoisted(() => ({
  buildGameLeakInputsForUserMock: vi.fn(),
}))

vi.mock('../../../lib/diagnosis/wire', () => ({
  buildGameLeakInputsForUser: buildGameLeakInputsForUserMock,
}))

let db: ChessLeakDatabase

function Harness({ username, leakTypes }: { username: string | null; leakTypes: string[] }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test harness passes through arbitrary leak type strings
  const state = useLeakTrends(db, username, leakTypes as any)
  return (
    <div>
      <span data-testid="loading">{String(state.loading)}</span>
      <span data-testid="trendCount">{state.trends.length}</span>
      <span data-testid="bucketCounts">{state.trends.map((t) => t.buckets.length).join(',')}</span>
    </div>
  )
}

beforeEach(async () => {
  db = createDatabase(`test-useleaktrends-${Math.random()}`)
  await db.open()
  buildGameLeakInputsForUserMock.mockReset()
  buildGameLeakInputsForUserMock.mockResolvedValue([])
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('useLeakTrends', () => {
  it('does nothing when there is no active username', async () => {
    render(<Harness username={null} leakTypes={['fast-move-blunders']} />)
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'))
    expect(screen.getByTestId('trendCount')).toHaveTextContent('0')
    expect(buildGameLeakInputsForUserMock).not.toHaveBeenCalled()
  })

  it('does nothing when leakTypes is empty', async () => {
    render(<Harness username="alice" leakTypes={[]} />)
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'))
    expect(buildGameLeakInputsForUserMock).not.toHaveBeenCalled()
  })

  it('loads games and computes one trend series per requested leak type', async () => {
    const games = Array.from({ length: 20 }, (_, i) => ({
      gameId: `g${i}`,
      endTime: 1000 + i,
      baseSecs: 600,
      lostOnTime: false,
      errors: {
        gameId: `g${i}`,
        events: [],
        acplEquivalent: 5,
        reachedWinning: false,
        result: 'win',
        startedWithinMinutesOfPreviousLoss: false,
      },
    }))
    buildGameLeakInputsForUserMock.mockResolvedValue(games)

    render(<Harness username="alice" leakTypes={['fast-move-blunders', 'hanging-pieces']} />)

    await waitFor(() => expect(screen.getByTestId('trendCount')).toHaveTextContent('2'))
    // 20 games at the default bucketSize of 10 -> 2 buckets per leak type.
    expect(screen.getByTestId('bucketCounts')).toHaveTextContent('2,2')
  })
})
