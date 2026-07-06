// Regression coverage for T034's root-cause fix: the worker script URL hash must never carry a
// trailing `,worker` field, since the vendored Stockfish build's own bootstrap tail treats
// `self.location.hash.split(",")[1] === "worker"` as a short-circuit that skips its real
// onmessage/wasm-fetch setup entirely (see the doc comment on selectStockfishBuild for the full
// trace). This is a pure string-shape assertion; the actual browser behavior (worker never
// answers `uci` with the old suffix, does with the fix) was verified against a real Chrome
// instance via Playwright during this task and is recorded in the task's completion notes.
import { describe, expect, it } from 'vitest'
import { selectStockfishBuild } from './stockfishAssets'

describe('selectStockfishBuild', () => {
  it('builds a single-threaded worker script URL with a wasm hash and no trailing ",worker" field', () => {
    const build = selectStockfishBuild(false)
    expect(build.threaded).toBe(false)
    expect(build.workerScriptUrl).toContain('#')
    const hash = build.workerScriptUrl.split('#')[1]
    expect(hash).toBeDefined()
    // The critical regression check: splitting the hash on "," must never yield "worker" as the
    // second field, or the vendored script's own bootstrap silently no-ops (T034 root cause).
    expect(hash?.split(',')[1]).not.toBe('worker')
    expect(hash?.split(',').length).toBe(1)
  })

  it('builds a multi-threaded worker script URL with a wasm hash and no trailing ",worker" field when cross-origin isolated', () => {
    const build = selectStockfishBuild(true)
    expect(build.threaded).toBe(true)
    const hash = build.workerScriptUrl.split('#')[1]
    expect(hash?.split(',')[1]).not.toBe('worker')
    expect(hash?.split(',').length).toBe(1)
  })

  it('the wasm URL embedded in the hash round-trips via decodeURIComponent to a .wasm path', () => {
    const build = selectStockfishBuild(false)
    const hash = build.workerScriptUrl.split('#')[1] ?? ''
    const decoded = decodeURIComponent(hash)
    expect(decoded).toMatch(/\.wasm$/)
  })
})
