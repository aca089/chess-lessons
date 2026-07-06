import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { useAppStore } from './store'
import { db } from '../lib/db'

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn())
  useAppStore.setState({ username: null, hydrated: false })
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/analyze']}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/analyze" element={<div>Analyze content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('AppLayout', () => {
  it('renders Analyze/Report/Drills but no "Start" destination in either nav', async () => {
    renderLayout()

    const navs = screen.getAllByRole('navigation', { name: /main/i })
    expect(navs.length).toBeGreaterThan(0)
    for (const nav of navs) {
      expect(within(nav).getByRole('link', { name: 'Analyze' })).toBeInTheDocument()
      expect(within(nav).getByRole('link', { name: 'Report' })).toBeInTheDocument()
      expect(within(nav).getByRole('link', { name: 'Drills' })).toBeInTheDocument()
      expect(within(nav).queryByRole('link', { name: /^start$/i })).not.toBeInTheDocument()
    }

    expect(screen.getByText('Analyze content')).toBeInTheDocument()
  })

  it('renders a profile menu trigger once a profile is active', async () => {
    await db.meta.put({ id: 'singleton', activeUsername: 'alice' })
    await db.profiles.put({ username: 'alice', rating: 1400 })

    renderLayout()

    expect((await screen.findAllByText('alice')).length).toBeGreaterThan(0)
  })
})
