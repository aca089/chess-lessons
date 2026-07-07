import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from './store'

const { syncUserMock, getProfileMock } = vi.hoisted(() => ({
  syncUserMock: vi.fn(),
  getProfileMock: vi.fn(),
}))

vi.mock('../lib/sync', () => ({
  syncUser: syncUserMock,
}))

vi.mock('../lib/db', () => ({
  getProfile: getProfileMock,
}))

const fakeDb = {} as never

beforeEach(() => {
  syncUserMock.mockReset()
  getProfileMock.mockReset()
  useAppStore.setState({
    username: null,
    hydrated: false,
    syncing: false,
    lastSyncAt: undefined,
    newGamesCount: undefined,
    syncError: false,
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('sync slice (T041)', () => {
  it('runSync sets syncing true during the call and reflects the result on success', async () => {
    let resolveSync: (v: { username: string; newGamesCount: number; parseFailures: number; syncedAt: number }) => void = () => {}
    syncUserMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSync = resolve
        }),
    )

    const promise = useAppStore.getState().runSync(fakeDb, 'alice')
    expect(useAppStore.getState().syncing).toBe(true)

    resolveSync({ username: 'alice', newGamesCount: 3, parseFailures: 0, syncedAt: 999 })
    await promise

    const state = useAppStore.getState()
    expect(state.syncing).toBe(false)
    expect(state.lastSyncAt).toBe(999)
    expect(state.newGamesCount).toBe(3)
    expect(state.syncError).toBe(false)
  })

  it('runSync sets syncError on failure without throwing', async () => {
    syncUserMock.mockRejectedValue(new Error('network down'))

    await useAppStore.getState().runSync(fakeDb, 'bob')

    const state = useAppStore.getState()
    expect(state.syncing).toBe(false)
    expect(state.syncError).toBe(true)
  })

  it('in-flight guard: a second runSync call while one is in progress is a no-op', async () => {
    let resolveSync: (v: { username: string; newGamesCount: number; parseFailures: number; syncedAt: number }) => void = () => {}
    syncUserMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSync = resolve
        }),
    )

    const first = useAppStore.getState().runSync(fakeDb, 'carol')
    const second = useAppStore.getState().runSync(fakeDb, 'carol') // should be a same-tick no-op

    resolveSync({ username: 'carol', newGamesCount: 1, parseFailures: 0, syncedAt: 1 })
    await Promise.all([first, second])

    expect(syncUserMock).toHaveBeenCalledTimes(1)
  })

  it('a successful sync clears a previous error', async () => {
    useAppStore.setState({ syncError: true })
    syncUserMock.mockResolvedValue({ username: 'dave', newGamesCount: 0, parseFailures: 0, syncedAt: 5 })

    await useAppStore.getState().runSync(fakeDb, 'dave')

    expect(useAppStore.getState().syncError).toBe(false)
  })

  it('hydrateLastSyncAt seeds lastSyncAt from the persisted profile only if not already set', async () => {
    getProfileMock.mockResolvedValue({ username: 'erin', lastSyncAt: 42 })

    await useAppStore.getState().hydrateLastSyncAt(fakeDb, 'erin')
    expect(useAppStore.getState().lastSyncAt).toBe(42)

    // A later, fresher in-session value must not be clobbered by a stale hydrate call.
    useAppStore.setState({ lastSyncAt: 100 })
    getProfileMock.mockResolvedValue({ username: 'erin', lastSyncAt: 42 })
    await useAppStore.getState().hydrateLastSyncAt(fakeDb, 'erin')
    expect(useAppStore.getState().lastSyncAt).toBe(100)
  })
})
