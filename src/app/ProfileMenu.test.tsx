// Tests for T040's destructive data-management actions (delete profile /
// erase all data). Switch-user/re-sync are covered by AppLayout.test.tsx;
// this file focuses on the new confirmation-dialog flows.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProfileMenu } from './ProfileMenu'
import { useAppStore } from './store'
import { db as initialDb, setSharedDatabase } from '../lib/db'

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn())
  useAppStore.setState({ username: 'alice', hydrated: true })
  setSharedDatabase(initialDb)
  await initialDb.delete()
  await initialDb.open()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderMenu() {
  return render(
    <MemoryRouter initialEntries={['/report']}>
      <Routes>
        <Route path="/report" element={<ProfileMenu username="alice" rating={1400} variant="block" />} />
        <Route path="/" element={<div>Onboarding landing</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProfileMenu — delete this profile', () => {
  it('shows a confirmation naming the username and game count before deleting anything', async () => {
    const { db } = await import('../lib/db')
    await db.profiles.put({ username: 'alice', rating: 1400 })
    await db.games.put({
      id: 'game-1',
      url: 'https://chess.com/game/1',
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      endTime: 1000,
      white: { username: 'alice', rating: 1400, result: 'win' },
      black: { username: 'nobody-else', rating: 1000, result: 'resigned' },
      moves: [],
    })

    renderMenu()

    fireEvent.click(screen.getByRole('button', { name: /alice/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /delete this profile/i }))

    const dialog = await screen.findByRole('dialog', { name: /delete this profile/i })
    expect(dialog).toHaveTextContent('alice')
    expect(dialog).toHaveTextContent('1')

    // No destructive action yet — profile still exists.
    expect(await db.profiles.get('alice')).toBeDefined()
  })

  it('deletes the profile only after explicit confirm, then lands on onboarding', async () => {
    const { db } = await import('../lib/db')
    await db.profiles.put({ username: 'alice', rating: 1400 })
    await db.meta.put({ id: 'singleton', activeUsername: 'alice' })

    renderMenu()

    fireEvent.click(screen.getByRole('button', { name: /alice/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /delete this profile/i }))
    await screen.findByRole('dialog', { name: /delete this profile/i })

    fireEvent.click(screen.getByRole('button', { name: /^delete profile$/i }))

    await waitFor(async () => {
      expect(await db.profiles.get('alice')).toBeUndefined()
    })
    await screen.findByText('Onboarding landing')
  })

  it('cancel leaves everything untouched', async () => {
    const { db } = await import('../lib/db')
    await db.profiles.put({ username: 'alice', rating: 1400 })

    renderMenu()

    fireEvent.click(screen.getByRole('button', { name: /alice/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /delete this profile/i }))
    await screen.findByRole('dialog', { name: /delete this profile/i })

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await db.profiles.get('alice')).toBeDefined()
  })
})

describe('ProfileMenu — erase all data', () => {
  it('shows a confirmation before erasing, then lands on onboarding with a working fresh db', async () => {
    const { db } = await import('../lib/db')
    await db.profiles.put({ username: 'alice', rating: 1400 })
    await db.meta.put({ id: 'singleton', activeUsername: 'alice' })

    renderMenu()

    fireEvent.click(screen.getByRole('button', { name: /alice/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /erase all data/i }))

    const dialog = await screen.findByRole('dialog', { name: /erase all data/i })
    expect(dialog).toHaveTextContent(/permanently deletes every local profile/i)

    fireEvent.click(screen.getByRole('button', { name: /erase everything/i }))

    await screen.findByText('Onboarding landing')

    // The fresh instance must be immediately usable (Dexie delete->reopen).
    const { db: freshDb } = await import('../lib/db')
    await freshDb.profiles.put({ username: 'newuser' })
    expect(await freshDb.profiles.get('newuser')).toEqual({ username: 'newuser' })
  })
})
