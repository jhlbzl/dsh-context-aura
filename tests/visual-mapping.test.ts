import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CONFIG } from '../src/config/defaults.ts'
import { SAFE_HORIZONTAL_BAND, SAFE_VERTICAL_BAND, mapVisual } from '../src/animation/mapping.ts'

describe('Visual mapping — 0% / 25% / 50% / 75% / 100% progression', () => {
  it('produces zero visibility at 0% and strictly increasing intensity/depth through 100%', () => {
    const width = 680
    const height = 120
    const levels = [0, 0.25, 0.5, 0.75, 1]
    const results = levels.map(ratio => mapVisual(ratio, DEFAULT_CONFIG, width, height))

    // 0% has zero visual effect.
    assert.equal(results[0]!.opacity, 0)
    assert.equal(results[0]!.depthX, 0)
    assert.equal(results[0]!.depthY, 0)

    // 25% is already clearly visible (> 0) with restrained edge depth.
    assert.ok(results[1]!.opacity > 0.15, `expected 25% opacity > 0.15, got ${results[1]!.opacity}`)
    assert.ok(results[1]!.depthX > 4, `expected 25% depthX > 4px, got ${results[1]!.depthX}`)

    // Strictly monotonic growth from 0% -> 25% -> 50% -> 75% -> 100%.
    for (let i = 1; i < results.length; i++) {
      assert.ok(results[i]!.opacity > results[i - 1]!.opacity)
      assert.ok(results[i]!.depthX > results[i - 1]!.depthX)
      assert.ok(results[i]!.depthY > results[i - 1]!.depthY)
    }

    // 100% stays strictly inside safe edge bands so center text remains clear.
    const full = results[4]!
    assert.ok(full.depthX <= width * SAFE_HORIZONTAL_BAND + 1e-6)
    assert.ok(full.depthY <= height * SAFE_VERTICAL_BAND + 1e-6)
    assert.ok(full.depthX * 2 < width * 0.5)
    assert.ok(full.depthY * 2 < height * 0.55)
  })
})
