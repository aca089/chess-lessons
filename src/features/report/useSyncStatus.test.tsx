import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createDatabase, type ChessLeakDatabase } from '../../lib/db/schema'
import { upsertProfile } from '../../lib/db'
import { useSyncStatus } from './useSyncStatus'

const { syncUserMock, buildGameLeakInputsForUserMock, computeDeltasMock } = vi.hoisted(() => ({
  syncUserMock: vi.fn(),
  buildGameLeakInputsForUserMock: vi.fn(),
  computeDeltasMock: vi.fn(),
}))

vi.mock('../../lib/sync', () => ({
  syncUser: syncUserMock,
}))

vi.mock('../../lib/diagnosis/wire', () => ({
  buildGameLeakInputsForUser: buildGameLeakInputsForUserMock,
}))

vi.mock('../../lib/diagnosis/deltas', () => ({
  computeDeltas: computeDeltasMock,
}))

let db: ChessLeakDatabase

function Harness({ username }: { username: string | null }) {
  const status = useSyncStatus(db, username)
  return (
    <div>
      <span data-testid="syncing">{String(status.syncing)}</span>
      <span data-testid="lastSyncAt">{String(status.lastSyncAt)}</span>
      <span data-testid="newGamesCount">{String(status.newGamesCount)}</span>
      <span data-testid="error">{String(status.error)}</span>
      <span data-testid="deltaCount">{status.deltas.length}</span>
      <button onClick={() => void status.refresh()}>Refresh</button>
    </div>
  )
}

beforeEach(async () => {
  db = createDatabase(`test-usesyncstatus-${Math.random()}`)
  await db.open()
  syncUserMock.mockReset()
  buildGameLeakInputsForUserMock.mockReset()
  buildGameLeakInputsForUserMock.mockResolvedValue([])
  computeDeltasMock.mockReset()
  computeDeltasMock.mockReturnValue([])
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('useSyncStatus', () => {
  it('syncs on mount and reflects the result', async () => {
    syncUserMock.mockResolvedValue({
      username: 'alice',
      newGamesCount: 4,
      parseFailures: 0,
      syncedAt: 12345,
    })

    render(<Harness username="alice" />)

    await waitFor(() => expect(screen.getByTestId('lastSyncAt')).toHaveTextContent('12345'))
    expect(screen.getByTestId('syncing')).toHaveTextContent('false')
    expect(screen.getByTestId('newGamesCount')).toHaveTextContent('4')
    expect(screen.getByTestId('error')).toHaveTextContent('false')
    expect(syncUserMock).toHaveBeenCalledTimes(1)
  })

  it('surfaces an error state when sync fails, without throwing', async () => {
    syncUserMock.mockRejectedValue(new Error('network down'))

    render(<Harness username="bob" />)

    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('true'))
    expect(screen.getByTestId('syncing')).toHaveTextContent('false')
  })

  it('loads the previously-persisted lastSyncAt before the sync completes', async () => {
    await upsertProfile(db, { username: 'carol', lastSyncAt: 999 })
    // Never resolves during this assertion window, to inspect the pre-sync-completion state.
    syncUserMock.mockImplementation(() => new Promise(() => {}))

    render(<Harness username="carol" />)

    await waitFor(() => expect(screen.getByTestId('lastSyncAt')).toHaveTextContent('999'))
  })

  it('manual refresh() re-invokes syncUser', async () => {
    syncUserMock.mockResolvedValue({
      username: 'dave',
      newGamesCount: 0,
      parseFailures: 0,
      syncedAt: 1,
    })

    render(<Harness username="dave" />)
    await waitFor(() => expect(syncUserMock).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: /refresh/i }))
    await waitFor(() => expect(syncUserMock).toHaveBeenCalledTimes(2))
  })

  it('does nothing when there is no active username', async () => {
    render(<Harness username={null} />)
    await waitFor(() => expect(screen.getByTestId('syncing')).toHaveTextContent('false'))
    expect(syncUserMock).not.toHaveBeenCalled()
  })
})
