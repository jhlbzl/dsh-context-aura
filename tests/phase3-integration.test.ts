import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { DisplayRatioAnimator } from '../src/animation/lifecycle.ts'
import { retargetDuration } from '../src/animation/interpolation.ts'
import {
  DEFAULT_CONFIG,
  DEFAULT_VISUAL_SEED,
  migrateLegacyConfig,
  resolveAuraConfig,
} from '../src/config/defaults.ts'
import {
  buildContextSnapshot,
  modelIdentityKey,
  modelIdentityOf,
  normalizeContextPressure,
} from '../src/context/adapter.ts'
import { applySignalWindowChange, foldSignalEntries } from '../src/context/signals.ts'
import { ContextStateEngine } from '../src/context/state.ts'
import { EMPTY_SESSION_SIGNALS } from '../src/context/types.ts'
import { AuraDebugStore, buildTelemetryFromSession } from '../src/debug/debugStore.ts'

describe('Phase 3 Integration — Real Context Lifecycle, Providers, Stale & Config Migration', () => {
  it('handles 0/25/50/75/90/100% occupancy and invalid token values without faking 0%', () => {
    const windowSize = 100_000
    for (const pct of [0, 25, 50, 75, 90, 100]) {
      const reading = normalizeContextPressure({
        projectedTokens: Math.round((windowSize * pct) / 100),
        pressureTokens: Math.round((windowSize * pct) / 100),
        contextWindow: windowSize,
      })
      assert.equal(reading.status, 'known')
      assert.equal(reading.usageRatio, pct / 100)
    }

    // Negative, float, NaN, or missing window -> explicit unknown.
    for (const bad of [
      { projectedTokens: -10, contextWindow: 100_000 },
      { projectedTokens: 12.5, contextWindow: 100_000 },
      { projectedTokens: Number.NaN, contextWindow: 100_000 },
      { projectedTokens: 20_000, contextWindow: -1 },
    ]) {
      const r = normalizeContextPressure(bad)
      assert.equal(r.status, 'unknown')
    }

    const snap = buildContextSnapshot({
      sessionId: 'sess-empty',
      reading: normalizeContextPressure(undefined),
      model: modelIdentityOf({ provider: 'deepseek', model: 'deepseek-chat' }),
      updatedAt: 1000,
    })
    assert.equal(snap.status, 'unavailable')
    assert.equal(snap.usageRatio, null)
    assert.equal(snap.usedContextTokens, null)
  })

  it('supports WorkBuddy and third-party provider switching without falsely triggering compaction', () => {
    const engine = new ContextStateEngine()
    const t0 = 10_000

    // Session starts on DeepSeek (128k window, 40% occupancy).
    const r1 = engine.observe({
      sessionId: 'sess-wb',
      reading: normalizeContextPressure({ projectedTokens: 51_200, contextWindow: 128_000 }),
      modelKey: modelIdentityKey(
        modelIdentityOf({ provider: 'deepseek', model: 'deepseek-chat', contextWindow: 128_000 }),
        normalizeContextPressure({ projectedTokens: 51_200, contextWindow: 128_000 }),
      ),
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0,
    })
    assert.equal(r1.kind, 'initial')
    assert.equal(r1.ratio, 0.4)

    // Switch provider to WorkBuddy with 200k budgeted contextWindow: occupancy recalculates to 25.6%, NOT compaction!
    const wbReading = normalizeContextPressure({ projectedTokens: 51_200, contextWindow: 200_000 })
    const r2 = engine.observe({
      sessionId: 'sess-wb',
      reading: wbReading,
      modelKey: modelIdentityKey(
        modelIdentityOf({ provider: 'workbuddy', model: 'claude-sonnet', contextWindow: 200_000 }),
        wbReading,
      ),
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 1_000,
    })
    assert.equal(r2.kind, 'model-change')
    assert.equal(r2.confirmedCompaction, false)
    assert.ok(Math.abs((r2.ratio ?? 0) - 0.256) < 1e-6)
  })

  it('retains last trusted reading marked stale during transient unavailable projection, without cross-session leakage', () => {
    const engine = new ContextStateEngine()
    const t0 = 20_000
    const mk = 'deepseek/deepseek-chat@128000'

    // Session A reaches 75%.
    const a1 = engine.observe({
      sessionId: 'session-A',
      reading: normalizeContextPressure({ projectedTokens: 96_000, contextWindow: 128_000 }),
      modelKey: mk,
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0,
    })
    assert.equal(a1.ratio, 0.75)
    assert.equal(a1.stale, false)

    // Transient missing-projection (e.g. reconnect / failed refresh) on Session A -> keeps 0.75 marked stale!
    const aStale = engine.observe({
      sessionId: 'session-A',
      reading: normalizeContextPressure(undefined),
      modelKey: mk,
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 500,
    })
    assert.equal(aStale.kind, 'stale')
    assert.equal(aStale.stale, true)
    assert.equal(aStale.ratio, 0.75)

    // Switch to brand-new Session B with no data -> MUST be null/unknown, NEVER Session A's 0.75!
    const b1 = engine.observe({
      sessionId: 'session-B',
      reading: normalizeContextPressure(undefined),
      modelKey: null,
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 900,
    })
    assert.equal(b1.ratio, null)
    assert.equal(b1.stale, false)

    // Returning to Session A while projection is still hydrating restores A's own trusted 0.75 (marked stale).
    const aBack = engine.observe({
      sessionId: 'session-A',
      reading: normalizeContextPressure(undefined),
      modelKey: mk,
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 1_200,
    })
    assert.equal(aBack.ratio, 0.75)
    assert.equal(aBack.stale, true)
  })

  it('distinguishes data-source change from compaction and distinguishes suspected drop from confirmed compaction', () => {
    const engine = new ContextStateEngine()
    const t0 = 30_000
    const mk = 'deepseek/deepseek-chat@100000'

    // Start with dsh-projected 85%
    engine.observe({
      sessionId: 's1',
      reading: normalizeContextPressure({ projectedTokens: 85_000, pressureTokens: 80_000, contextWindow: 100_000 }),
      modelKey: mk,
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0,
    })

    // Data source changes from dsh-projected to provider-reported with lower figure -> `source-change`, NOT compaction!
    const srcSwitch = engine.observe({
      sessionId: 's1',
      reading: normalizeContextPressure({ pressureTokens: 60_000, contextWindow: 100_000 }),
      modelKey: mk,
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 400,
    })
    assert.equal(srcSwitch.kind, 'source-change')
    assert.equal(srcSwitch.confirmedCompaction, false)

    // Large drop on same source WITHOUT official compaction event -> `suspected-compaction`, confirmedCompaction=false.
    const suspected = engine.observe({
      sessionId: 's1',
      reading: normalizeContextPressure({ pressureTokens: 25_000, contextWindow: 100_000 }),
      modelKey: mk,
      compactionToken: null,
      compactionAtMs: null,
      compactionActive: false,
      compactionConfirmed: false,
      nowMs: t0 + 900,
    })
    assert.equal(suspected.kind, 'suspected-compaction')
    assert.equal(suspected.confirmedCompaction, false)
    assert.equal(suspected.ratio, 0.25)

    // Failed compaction/end (with error) never sets compactionConfirmed=true.
    const failedSignals = foldSignalEntries(EMPTY_SESSION_SIGNALS, [
      { type: 'event', event: { seq: 5, time: t0 + 1_000, type: 'compaction/start', data: { compactionId: 'c-fail' } } },
      { type: 'event', event: { seq: 6, time: t0 + 1_100, type: 'compaction/end', data: { compactionId: 'c-fail', error: 'timeout' } } },
    ], t0 + 1_100)
    assert.equal(failedSignals.compactionActive, false)
    assert.equal(failedSignals.compactionConfirmed, false)

    // Incremental append window updates route identity cleanly.
    const appended = applySignalWindowChange(failedSignals, {
      kind: 'append',
      entries: [
        { type: 'event', event: { seq: 7, time: t0 + 1_200, type: 'request/context', data: { provider: 'workbuddy', model: 'gpt-5', contextWindow: 200_000 } } },
      ],
    })
    assert.equal(appended.model.provider, 'workbuddy')
    assert.equal(appended.model.model, 'gpt-5')
    assert.equal(appended.model.contextWindow, 200_000)
  })

  it('migrates v0.0.1-alpha configs safely and preserves existing saved fields', () => {
    const legacyV1 = {
      enabled: true,
      theme: 'tide',
      color: '#1e96a4',
      intensity: 70,
      penetration: 58, // legacy alias
      textureDensity: 60,
      animationSpeed: 50,
      startThreshold: 10,
      compactionAnimation: true,
      ambientAnimation: false,
      adaptiveTheme: true,
    }
    const migratedRaw = migrateLegacyConfig(legacyV1)
    assert.equal(migratedRaw.maxPenetration, 58)

    const resolved = resolveAuraConfig(legacyV1)
    assert.equal(resolved.theme, 'tide')
    assert.equal(resolved.color, '#1E96A4')
    assert.equal(resolved.maxPenetration, 58)
    assert.equal(resolved.ambientAnimation, false)
    // Newly introduced v0.3.0 fields default cleanly.
    assert.equal(resolved.showDiagnostics, false)
    assert.equal(resolved.seed, DEFAULT_VISUAL_SEED)
    assert.equal(DEFAULT_CONFIG.showDiagnostics, false)
  })

  it('keeps displayedRatio accurate in diagnostics and handles rapid mid-animation reversals', () => {
    const store = new AuraDebugStore()
    store.publishTelemetry(buildTelemetryFromSession({
      sessionId: 'sess-live',
      reading: normalizeContextPressure({ projectedTokens: 85_000, contextWindow: 100_000 }),
      tokenUsage: null,
      signals: EMPTY_SESSION_SIGNALS,
      running: true,
      visual: {
        sessionId: 'sess-live',
        ratio: 0.85,
        serial: 1,
        kind: 'growth',
        confirmedCompaction: false,
        stale: false,
        deltaTokens: 20_000,
      },
      theme: 'crystal',
      displayedRatio: 0.62,
      overlayMounted: true,
    }))
    assert.equal(store.getSnapshot().telemetry?.theme, 'crystal')
    assert.equal(store.getSnapshot().telemetry?.displayedRatio, 0.62)
    assert.equal(store.getSnapshot().telemetry?.overlayMounted, true)

    store.updateDisplayedRatio('sess-live', 0.85)
    assert.equal(store.getSnapshot().telemetry?.displayedRatio, 0.85)

    // Ignored stale update from another session
    store.updateDisplayedRatio('sess-old', 0.12)
    assert.equal(store.getSnapshot().telemetry?.displayedRatio, 0.85)

    // Mid-retreat new target arrival
    const anim = new DisplayRatioAnimator(0.85)
    const d1 = retargetDuration('compaction', 0.60, 50, false, 'crystal')
    anim.retarget(0.25, 0, d1, 'compaction', 'crystal')
    const halfway = anim.valueAt(d1 * 0.45)
    assert.ok(halfway < 0.85 && halfway > 0.25)
    const d2 = retargetDuration('growth', 0.70 - halfway, 50, false, 'crystal')
    anim.retarget(0.70, d1 * 0.45, d2, 'growth', 'crystal')
    assert.ok(Math.abs(anim.valueAt(d1 * 0.45) - halfway) < 1e-6)
    assert.equal(anim.valueAt(d1 * 0.45 + d2 + 5), 0.70)
  })
})
