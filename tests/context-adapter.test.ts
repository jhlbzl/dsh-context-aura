import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  modelIdentityKey,
  modelIdentityOf,
  normalizeContextPressure,
  normalizeTokenUsage,
  visualRatioOf,
} from '../src/context/adapter.ts'

describe('Context Adapter — contextPressure & tokenUsage normalization', () => {
  it('prefers projectedTokens and marks it as estimated (dsh-projected)', () => {
    const reading = normalizeContextPressure({
      pressureTokens: 30_000,
      projectedTokens: 32_000,
      contextWindow: 128_000,
    })
    assert.equal(reading.status, 'known')
    assert.equal(reading.usedTokens, 32_000)
    assert.equal(reading.contextWindow, 128_000)
    assert.equal(reading.usageRatio, 0.25)
    assert.equal(reading.source, 'dsh-projected')
    assert.equal(reading.estimated, true)
    assert.equal(reading.rawPressureTokens, 30_000)
    assert.equal(reading.rawProjectedTokens, 32_000)
  })

  it('falls back to provider-reported pressureTokens and marks estimated=false', () => {
    const reading = normalizeContextPressure({
      pressureTokens: 64_000,
      contextWindow: 128_000,
    })
    assert.equal(reading.status, 'known')
    assert.equal(reading.usedTokens, 64_000)
    assert.equal(reading.usageRatio, 0.5)
    assert.equal(reading.source, 'provider-reported')
    assert.equal(reading.estimated, false)
    assert.equal(reading.rawPressureTokens, 64_000)
    assert.equal(reading.rawProjectedTokens, null)
  })

  it('returns explicit unknown states instead of faking 0% when data is missing', () => {
    assert.deepEqual(normalizeContextPressure(undefined), {
      status: 'unknown',
      reason: 'missing-projection',
    })
    assert.deepEqual(normalizeContextPressure({ contextWindow: 128_000 }), {
      status: 'unknown',
      reason: 'missing-provider-usage',
    })
    assert.deepEqual(normalizeContextPressure({ pressureTokens: 12_000 }), {
      status: 'unknown',
      reason: 'missing-context-window',
    })
    assert.deepEqual(normalizeContextPressure({ pressureTokens: 12_000, contextWindow: 0 }), {
      status: 'unknown',
      reason: 'invalid-context-window',
    })
    assert.equal(visualRatioOf({ status: 'unknown', reason: 'missing-provider-usage' }), null)
  })

  it('preserves raw ratio > 1 in reading while clamping visualRatioOf to [0, 1]', () => {
    const reading = normalizeContextPressure({
      projectedTokens: 140_800,
      contextWindow: 128_000,
    })
    assert.equal(reading.status, 'known')
    assert.ok(reading.usageRatio > 1.09)
    assert.equal(visualRatioOf(reading), 1)
  })

  it('never accepts cumulative tokenUsage fields as contextPressure', () => {
    const reading = normalizeContextPressure({
      uncachedInputTokens: 500_000,
      outputTokens: 100_000,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 50_000,
      contextWindow: 128_000,
    })
    assert.deepEqual(reading, {
      status: 'unknown',
      reason: 'missing-provider-usage',
    })

    const billing = normalizeTokenUsage({
      uncachedInputTokens: 50_000,
      outputTokens: 10_000,
      cacheReadTokens: 120_000,
      cacheWriteTokens: 5_000,
    })
    assert.deepEqual(billing, {
      uncachedInputTokens: 50_000,
      outputTokens: 10_000,
      cacheReadTokens: 120_000,
      cacheWriteTokens: 5_000,
      totalTokens: 185_000,
    })
  })

  it('computes distinct modelIdentityKey when provider, model, or window changes', () => {
    const r128 = normalizeContextPressure({ pressureTokens: 32_000, contextWindow: 128_000 })
    const r200 = normalizeContextPressure({ pressureTokens: 32_000, contextWindow: 200_000 })
    const mA = modelIdentityOf({ provider: 'deepseek', model: 'deepseek-chat', contextWindow: 128_000 })
    const mB = modelIdentityOf({ provider: 'deepseek', model: 'deepseek-reasoner', contextWindow: 200_000 })
    assert.notEqual(modelIdentityKey(mA, r128), modelIdentityKey(mB, r200))
  })
})
