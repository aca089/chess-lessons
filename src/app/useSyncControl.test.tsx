import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createDatabase } from '../lib/db/schema'
import { useAppStore } from './store'
import { useSyncControl } from './useSyncControl'

const { syncUserMock, getProfileMock } = vi.hoisted(() => ({
  syncUserMock: vi.fn(),
  getProfileMock: vi.fn(),
}))

vi.mock('../lib/sync', () => ({
  syncUser: syncUserMock,
}))

vi.mock('../lib/db', async () => {
  const actual = await vi.importActual<typeof import('../lib/db')>('../lib/db')
  return {
    ...actual,
    getProfile: getProfileMock,
    db: {},
  }
})

function Consumer({ label }: { label: string }) {
  const status = useSyncControl('alice')
  return (
    <div>
      <span data-testid={`${label}-syncing`}>{String(status.syncing)}</span>
      <span data-testid={`${label}-lastSyncAt`}>{String(status.lastSyncAt)}</span>
      <span data-testid={`${label}-newGamesCount`}>{String(status.newGamesCount)}</span>
      <button onClick={() => void status.refresh()}>{`Refresh ${label}`}</button>
    </div>
  )
}

beforeEach(async () => {
  await createDatabase(`test-usesynccontrol-${Math.random()}`).open()
  syncUserMock.mockReset()
  getProfileMock.mockReset()
  getProfileMock.mockResolvedValue(undefined)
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

describe('useSyncControl (T041 shared state)', () => {
  it('mounting two consumers for the same username only triggers one mount sync, and both see the same result', async () => {
    syncUserMock.mockResolvedValue({
      username: 'alice',
      newGamesCount: 2,
      parseFailures: 0,
      syncedAt: 555,
    })

    render(
      <>
        <Consumer label="shell" />
        <Consumer label="report" />
      </>,
    )

    await waitFor(() => expect(screen.getByTestId('shell-lastSyncAt')).toHaveTextContent('555'))
    expect(screen.getByTestId('report-lastSyncAt')).toHaveTextContent('555')
    expect(screen.getByTestId('report-newGamesCount')).toHaveTextContent('2')
    expect(syncUserMock).toHaveBeenCalledTimes(1)
  })

  it('a manual refresh from one consumer updates the state seen by the other', async () => {
    syncUserMock.mockResolvedValueOnce({
      username: 'alice',
      newGamesCount: 0,
      parseFailures: 0,
      syncedAt: 1,
    })

    render(
      <>
        <Consumer label="shell" />
        <Consumer label="report" />
      </>,
    )

    await waitFor(() => expect(syncUserMock).toHaveBeenCalledTimes(1))

    syncUserMock.mockResolvedValueOnce({
      username: 'alice',
      newGamesCount: 7,
      parseFailures: 0,
      syncedAt: 2,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Refresh shell' }))

    await waitFor(() => expect(screen.getByTestId('report-lastSyncAt')).toHaveTextContent('2'))
    expect(screen.getByTestId('report-newGamesCount')).toHaveTextContent('7')
    expect(syncUserMock).toHaveBeenCalledTimes(2)
  })
})
