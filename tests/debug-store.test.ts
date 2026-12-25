import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeContextPressure, normalizeTokenUsage } from '../src/context/adapter.ts'
import { EMPTY_SESSION_SIGNALS } from '../src/context/types.ts'
import {
  AuraDebugStore,
  SIMULATION_PRESETS,
  buildTelemetryFromSession,
} from '../src/debug/debugStore.ts'

describe('AuraDebugStore — real/simulated isolation', () => {
  it('supports all Phase 1 preset levels (0, 25, 50, 75, 100) and 85% -> 25% drop', () => {
    assert.deepEqual([...SIMULATION_PRESETS], [0, 25, 50, 75, 100])
    const store = new AuraDebugStore()

    const realTelemetry = buildTelemetryFromSession({
      sessionId: 'sess-real-1',
      reading: normalizeContextPressure({ projectedTokens: 48_000, contextWindow: 128_000 }),
      tokenUsage: normalizeTokenUsage({
        uncachedInputTokens: 20_000,
        outputTokens: 5_000,
        cacheReadTokens: 80_000,
        cacheWriteTokens: 2_000,
      }),
      signals: EMPTY_SESSION_SIGNALS,
      running: false,
      visual: {
        sessionId: 'sess-real-1',
        ratio: 0.375,
        serial: 1,
        kind: 'initial',
        confirmedCompaction: false,
        stale: false,
        deltaTokens: null,
      },
    })
    store.publishTelemetry(realTelemetry)

    // Enable simulation and walk through presets.
    for (const preset of SIMULATION_PRESETS) {
      store.setSimulatedPercent(preset)
      const snap = store.getSnapshot()
      assert.equal(snap.simulation.mode, 'simulated')
      assert.equal(snap.simulation.percent, preset)
      // Real session telemetry must remain completely untouched.
      assert.equal(snap.telemetry?.sessionId, 'sess-real-1')
      assert.equal(snap.telemetry?.reading.status, 'known')
      if (snap.telemetry?.reading.status === 'known') {
        assert.equal(snap.telemetry.reading.usedTokens, 48_000)
        assert.equal(snap.telemetry.reading.usageRatio, 0.375)
      }
    }

    // Immediate drop test (delayMs = 0 for synchronous unit verification).
    store.simulateCompactionDrop(85, 25, 0)
    const afterDrop = store.getSnapshot()
    assert.equal(afterDrop.simulation.mode, 'simulated')
    assert.equal(afterDrop.simulation.percent, 25)
    assert.equal(afterDrop.simulation.kind, 'compaction')

    const simVisual = AuraDebugStore.visualTargetForSimulation('__simulated__:sess-real-1', afterDrop.simulation)
    assert.equal(simVisual.ratio, 0.25)
    assert.equal(simVisual.kind, 'compaction')
    assert.equal(simVisual.confirmedCompaction, true)

    // Returning to real mode preserves untouched real telemetry.
    store.setMode('real')
    assert.equal(store.getSnapshot().simulation.mode, 'real')
    assert.equal(store.getSnapshot().telemetry?.visual.ratio, 0.375)

    // Plugin unload cleanup resets everything.
    store.reset()
    assert.equal(store.getSnapshot().telemetry, null)
    assert.equal(store.getSnapshot().simulation.mode, 'real')
  })
})
