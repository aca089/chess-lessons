import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createDatabase, type ChessLeakDatabase } from '../../lib/db/schema'
import { useAppStore } from '../../app/store'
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
  useAppStore.setState({
    syncing: false,
    lastSyncAt: undefined,
    newGamesCount: undefined,
    syncError: false,
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('useSyncStatus', () => {
  it('reflects the shared store state (no mount-sync of its own — that is useSyncControl’s job)', async () => {
    render(<Harness username="alice" />)

    await waitFor(() => expect(screen.getByTestId('deltaCount')).toHaveTextContent('0'))
    expect(syncUserMock).not.toHaveBeenCalled()
    expect(screen.getByTestId('syncing')).toHaveTextContent('false')

    // Simulate the shell's SyncControl completing a sync via the shared store.
    act(() => {
      useAppStore.setState({ syncing: true, syncError: false })
    })
    act(() => {
      useAppStore.setState({ syncing: false, lastSyncAt: 12345, newGamesCount: 4, syncError: false })
    })

    await waitFor(() => expect(screen.getByTestId('lastSyncAt')).toHaveTextContent('12345'))
    expect(screen.getByTestId('newGamesCount')).toHaveTextContent('4')
    expect(screen.getByTestId('error')).toHaveTextContent('false')
    expect(buildGameLeakInputsForUserMock).toHaveBeenCalled()
  })

  it('surfaces the shared error state without throwing', async () => {
    render(<Harness username="bob" />)

    act(() => {
      useAppStore.setState({ syncing: true, syncError: false })
    })
    act(() => {
      useAppStore.setState({ syncing: false, syncError: true })
    })

    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('true'))
    expect(screen.getByTestId('syncing')).toHaveTextContent('false')
  })

  it('manual refresh() invokes the shared runSync action', async () => {
    syncUserMock.mockResolvedValue({
      username: 'dave',
      newGamesCount: 0,
      parseFailures: 0,
      syncedAt: 1,
    })

    render(<Harness username="dave" />)

    fireEvent.click(screen.getByRole('button', { name: /refresh/i }))
    await waitFor(() => expect(syncUserMock).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByTestId('lastSyncAt')).toHaveTextContent('1'))
  })

  it('does nothing when there is no active username', async () => {
    render(<Harness username={null} />)
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }))
    await waitFor(() => expect(screen.getByTestId('syncing')).toHaveTextContent('false'))
    expect(syncUserMock).not.toHaveBeenCalled()
  })
})
