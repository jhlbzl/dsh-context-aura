import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeContextPressure } from '../src/context/adapter.ts'
import { foldSignalEntries } from '../src/context/signals.ts'
import { BoundedDisplayRegistry, ContextStateEngine } from '../src/context/state.ts'
import { EMPTY_SESSION_SIGNALS } from '../src/context/types.ts'

describe('ContextStateEngine & session signals', () => {
  it('isolates sessions so switching sessions never triggers cross-session compaction', () => {
    const engine = new ContextStateEngine()
    const t0 = 1_000_000

    const s1 = engine.observe({
      sessionId: 'session-high',
      reading: normalizeContextPressure({ projectedTokens: 102_400, contextWindow: 128_000 }),
      modelKey: 'deepseek/deepseek-chat@128000',
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0,
    })
    assert.equal(s1.kind, 'initial')
    assert.equal(s1.ratio, 0.8)

    // Switch to a fresh session with lower occupancy: must be `initial`, not `compaction`.
    const s2 = engine.observe({
      sessionId: 'session-fresh',
      reading: normalizeContextPressure({ projectedTokens: 12_800, contextWindow: 128_000 }),
      modelKey: 'deepseek/deepseek-chat@128000',
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 100,
    })
    assert.equal(s2.kind, 'initial')
    assert.equal(s2.ratio, 0.1)
    assert.equal(s2.confirmedCompaction, false)

    // Switch back to the historical session: `session-change`, still independent.
    const back = engine.observe({
      sessionId: 'session-high',
      reading: normalizeContextPressure({ projectedTokens: 102_400, contextWindow: 128_000 }),
      modelKey: 'deepseek/deepseek-chat@128000',
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 200,
    })
    assert.equal(back.kind, 'session-change')
    assert.equal(back.ratio, 0.8)
  })

  it('recalculates capacity as model-change without misclassifying as compaction', () => {
    const engine = new ContextStateEngine()
    const t0 = 2_000_000
    engine.observe({
      sessionId: 's1',
      reading: normalizeContextPressure({ projectedTokens: 64_000, contextWindow: 64_000 }),
      modelKey: 'deepseek/model-a@64000',
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0,
    })

    const switched = engine.observe({
      sessionId: 's1',
      reading: normalizeContextPressure({ projectedTokens: 64_000, contextWindow: 256_000 }),
      modelKey: 'deepseek/model-b@256000',
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 500,
    })
    assert.equal(switched.kind, 'model-change')
    assert.equal(switched.ratio, 0.25)
    assert.equal(switched.confirmedCompaction, false)
  })

  it('tracks growth and confirmed official compaction retreat from durable event signals', () => {
    const t0 = 3_000_000
    const signals = foldSignalEntries(EMPTY_SESSION_SIGNALS, [
      {
        type: 'event',
        event: {
          seq: 1,
          time: t0,
          type: 'request/context',
          data: { provider: 'deepseek', model: 'deepseek-chat', contextWindow: 128_000 },
        },
      },
      {
        type: 'event',
        event: {
          seq: 12,
          time: t0 + 500,
          type: 'compaction/start',
          data: { compactionId: 'cmp-1' },
        },
      },
      {
        type: 'event',
        event: {
          seq: 13,
          time: t0 + 1_200,
          type: 'compaction/end',
          data: { compactionId: 'cmp-1' },
        },
      },
    ], t0 + 1_200)

    assert.equal(signals.model.provider, 'deepseek')
    assert.equal(signals.model.model, 'deepseek-chat')
    assert.equal(signals.model.contextWindow, 128_000)
    assert.equal(signals.compactionActive, false)
    assert.equal(signals.compactionConfirmed, true)

    const engine = new ContextStateEngine()
    engine.observe({
      sessionId: 's1',
      reading: normalizeContextPressure({ projectedTokens: 108_800, contextWindow: 128_000 }),
      modelKey: 'deepseek/deepseek-chat@128000',
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0,
    })

    const compacted = engine.observe({
      sessionId: 's1',
      reading: normalizeContextPressure({ projectedTokens: 32_000, contextWindow: 128_000 }),
      modelKey: 'deepseek/deepseek-chat@128000',
      compactionToken: signals.compactionToken,
      compactionAtMs: signals.compactionAtMs,
      compactionActive: signals.compactionActive,
      compactionConfirmed: signals.compactionConfirmed,
      nowMs: t0 + 1_500,
    })
    assert.equal(compacted.kind, 'compaction')
    assert.equal(compacted.confirmedCompaction, true)
    assert.equal(compacted.ratio, 0.25)
  })

  it('evicts oldest entries in BoundedDisplayRegistry and clears on unload', () => {
    const registry = new BoundedDisplayRegistry(2)
    registry.write('a', 0.2)
    registry.write('b', 0.5)
    registry.write('c', 0.8)
    assert.equal(registry.size, 2)
    assert.equal(registry.peek('a'), undefined)
    assert.equal(registry.read('b'), 0.5)
    registry.clear()
    assert.equal(registry.size, 0)
  })
})
