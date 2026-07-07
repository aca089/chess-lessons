import { describe, expect, it } from 'vitest'
import { LIBRARY_POSITIONS } from './positions'
import { libraryCardId, toLibraryCard } from './loader'

describe('toLibraryCard', () => {
  const position = LIBRARY_POSITIONS.find((p) => p.id === 'fork-1')!

  it('builds a fresh, due-now card tagged as a library card', () => {
    const now = 1_700_000_000_000
    const card = toLibraryCard(position, 'alice', now)!
    expect(card.id).toBe('library:fork-1')
    expect(card.username).toBe('alice')
    expect(card.fen).toBe(position.fen)
    expect(card.solutionLine).toEqual(position.solutionLine)
    expect(card.source).toBe('library')
    expect(card.theme).toBe(position.theme)
    expect(card.userMove).toBe('')
    expect(card.gameId).toBe('')
    expect(card.srs.dueAt).toBe(now)
    expect(card.srs.reps).toBe(0)
  })

  it('derives sideToMove from the FEN', () => {
    const card = toLibraryCard(position, 'alice', 0)!
    expect(card.sideToMove).toBe('w')
  })

  it('returns undefined for an unparseable FEN', () => {
    const broken = { ...position, fen: 'not-a-fen' }
    expect(toLibraryCard(broken, 'alice', 0)).toBeUndefined()
  })
})

describe('libraryCardId', () => {
  it('namespaces the id so it never collides with a game-sourced gameId:ply id', () => {
    expect(libraryCardId('fork-1')).toBe('library:fork-1')
  })
})
