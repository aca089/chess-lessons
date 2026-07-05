// Integration smoke test: runs the real Stockfish WASM binary (via the `stockfish` npm package's
// Node loader, not a Worker — jsdom has no Worker implementation) against the start position, and
// feeds its real output lines through our own UCI parsers. This is the one test in this module
// that talks to the actual engine binary rather than a fixture/mock; keep it minimal.
//
// Skippable in CI: set SKIP_ENGINE_INTEGRATION=1 (slow: loads a real WASM binary, ~7MB).
import { describe, expect, it } from 'vitest'
import { parseBestMoveLine, parseInfoLine, uciLineToSan } from './uciProtocol'

// Vitest transforms `require` fine in this Node-environment test file, but the package has no
// ESM entry point, so `require` (not `import`) is the correct way to load it here.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- stockfish package is CJS-only
const initStockfish = require('stockfish') as (
  variant: string,
) => Promise<{ sendCommand: (cmd: string) => void; listener?: (line: string) => void }>

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const skip = process.env.SKIP_ENGINE_INTEGRATION === '1'

describe.skipIf(skip)('Stockfish WASM integration smoke test', () => {
  it(
    'boots the real engine, searches the start position, and produces a parseable bestmove + pv',
    async () => {
      const engine = await initStockfish('lite-single')

      const lines: string[] = []
      const bestMove = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('engine did not respond in time')), 15_000)
        engine.listener = (line: string) => {
          lines.push(line)
          const trimmed = line.trim()
          if (trimmed === 'uciok') {
            engine.sendCommand('isready')
          } else if (trimmed === 'readyok') {
            engine.sendCommand(`position fen ${START_FEN}`)
            engine.sendCommand('go movetime 200')
          } else if (trimmed.startsWith('bestmove')) {
            clearTimeout(timeout)
            const parsed = parseBestMoveLine(trimmed)
            if (parsed) resolve(parsed.bestMove)
            else reject(new Error(`unparseable bestmove line: ${trimmed}`))
          }
        }
        engine.sendCommand('uci')
      })

      // The move itself is a legal opening move (engine choice may vary by version/build).
      expect(bestMove).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/)

      // At least one real `info depth ... score cp ... pv ...` line should have been parseable by
      // our own protocol module, and its pv should convert cleanly to SAN.
      const parsedInfos = lines.map(parseInfoLine).filter((info): info is NonNullable<typeof info> => info !== null)
      expect(parsedInfos.length).toBeGreaterThan(0)
      const withPv = parsedInfos.find((info) => info.pv && info.pv.length > 0)
      expect(withPv).toBeDefined()
      expect(typeof withPv?.cp === 'number' || typeof withPv?.mate === 'number').toBe(true)

      const san = uciLineToSan(START_FEN, withPv!.pv!)
      expect(san.length).toBeGreaterThan(0)
    },
    20_000,
  )
})
