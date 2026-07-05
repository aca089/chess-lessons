import { describe, expect, it } from 'vitest'
import { classifyMotif } from './classify'
import { NEGATIVE_FIXTURES, POSITIVE_FIXTURES } from './fixtures'

describe('classifyMotif — positive fixtures', () => {
  for (const fixture of POSITIVE_FIXTURES) {
    it(`classifies "${fixture.name}" as ${fixture.expected}`, () => {
      expect(classifyMotif(fixture.fenBefore, fixture.bestLine)).toBe(fixture.expected)
    })
  }
})

describe('classifyMotif — near-miss negative fixtures', () => {
  for (const fixture of NEGATIVE_FIXTURES) {
    it(`does NOT classify "${fixture.name}" as ${fixture.expected}`, () => {
      expect(classifyMotif(fixture.fenBefore, fixture.bestLine)).not.toBe(fixture.expected)
    })
  }
})

describe('classifyMotif — fallback behavior', () => {
  it('returns material-capture for an empty best line', () => {
    expect(classifyMotif('4k3/8/8/8/8/8/8/4K3 w - - 0 1', [])).toBe('material-capture')
  })

  it('returns material-capture for an unparseable best line', () => {
    expect(classifyMotif('4k3/8/8/8/8/8/8/4K3 w - - 0 1', ['Zz9'])).toBe('material-capture')
  })

  it('returns material-capture for a malformed fenBefore', () => {
    expect(classifyMotif('not-a-fen', ['e4'])).toBe('material-capture')
  })
})
