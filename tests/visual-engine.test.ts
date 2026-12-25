import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { DisplayRatioAnimator } from '../src/animation/lifecycle.ts'
import { ambientSpeedFactor, retargetDuration } from '../src/animation/interpolation.ts'
import { mapVisual } from '../src/animation/mapping.ts'
import { DEFAULT_CONFIG, resolveAuraConfig, THEME_IDS } from '../src/config/defaults.ts'
import { isVisibleFrame } from '../src/effects/base.ts'
import { createAuraPalette } from '../src/effects/color.ts'
import {
  normalizedBandDepth,
  reachAlongNormal,
  RoundedPerimeter,
  roundedRectSdf,
} from '../src/effects/geometry.ts'
import { fbm2D, flowVector2D, mulberry32, valueNoise2D, warpedFbm2D } from '../src/effects/noise.ts'
import {
  DEFAULT_SEED,
  VISUAL_PRESETS,
  configForPreset,
  exportVisualConfig,
  parseVisualConfig,
} from '../src/visual/presets.ts'
import { UnifiedVisualRenderer } from '../src/visual/renderer.ts'

function createMockCanvasContext(): { ctx: CanvasRenderingContext2D; drawOps: number } {
  let drawOps = 0
  const grad = { addColorStop() {} }
  const noop = () => { drawOps += 1 }
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc: noop,
    quadraticCurveTo() {},
    clip() {},
    fill: noop,
    stroke: noop,
    drawImage: noop,
    clearRect() {},
    setTransform() {},
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
  } as unknown as CanvasRenderingContext2D
  return {
    ctx,
    get drawOps() { return drawOps },
  }
}

describe('Phase 2 Visual Engine — SDF Geometry, Noise, Animation, Config & Renderer', () => {
  it('handles occupancy boundaries, zero intensity, and zero penetration cleanly', () => {
    for (const bad of [-0.5, 0, Number.NaN]) {
      const m = mapVisual(bad, DEFAULT_CONFIG, 680, 122)
      assert.equal(m.opacity, 0)
      assert.equal(m.depthX, 0)
      assert.equal(m.depthY, 0)
    }

    const over = mapVisual(1.8, DEFAULT_CONFIG, 680, 122)
    assert.equal(over.ratio, 1)
    assert.equal(over.progress, 1)

    const zeroIntensityCfg = { ...DEFAULT_CONFIG, intensity: 0 }
    const mZeroInt = mapVisual(0.9, zeroIntensityCfg, 680, 122)
    assert.equal(mZeroInt.opacity, 0)
    assert.equal(isVisibleFrame({
      width: 680,
      height: 122,
      radii: [20, 20, 20, 20],
      time: 0,
      seed: DEFAULT_SEED,
      mapping: mZeroInt,
      config: zeroIntensityCfg,
      palette: createAuraPalette(DEFAULT_CONFIG.color, false, true),
      dark: false,
    }), false)

    const zeroPenCfg = { ...DEFAULT_CONFIG, maxPenetration: 0 }
    const mZeroPen = mapVisual(0.9, zeroPenCfg, 680, 122)
    assert.equal(mZeroPen.depthX, 0)
    assert.equal(mZeroPen.depthY, 0)
    assert.equal(isVisibleFrame({
      width: 680,
      height: 122,
      radii: [20, 20, 20, 20],
      time: 0,
      seed: DEFAULT_SEED,
      mapping: mZeroPen,
      config: zeroPenCfg,
      palette: createAuraPalette(DEFAULT_CONFIG.color, false, true),
      dark: false,
    }), false)
  })

  it('produces continuous SDF & dual-SDF harmonic depth without corner discontinuities', () => {
    const w = 680
    const h = 122
    const radii = [20, 20, 20, 20] as const

    // Outside -> positive SDF; center -> negative SDF.
    assert.ok(roundedRectSdf(-5, 60, w, h, radii) > 0)
    assert.ok(roundedRectSdf(w / 2, h / 2, w, h, radii) < 0)

    // Outer perimeter has normalizedBandDepth ≈ 0; center is >= 1.
    const perim = new RoundedPerimeter(w, h, radii)
    for (const pt of perim.sampleEven(48)) {
      const dnEdge = normalizedBandDepth(pt.x + pt.nx * 0.5, pt.y + pt.ny * 0.5, w, h, radii, 62, 40)
      assert.ok(dnEdge >= 0 && dnEdge < 0.08, `expected edge depth near 0, got ${dnEdge}`)
    }
    const dnCenter = normalizedBandDepth(w / 2, h / 2, w, h, radii, 62, 40)
    assert.ok(dnCenter >= 1.0)

    // Ellipsoidal corner reach never bulges beyond max(depthX, depthY).
    const r45 = reachAlongNormal(Math.SQRT1_2, Math.SQRT1_2, 60, 40)
    assert.ok(r45 >= 40 && r45 <= 60)
  })

  it('maintains deterministic noise & PRNG outputs for identical seeds', () => {
    const a1 = mulberry32(42)
    const a2 = mulberry32(42)
    for (let i = 0; i < 10; i++) assert.equal(a1(), a2())

    assert.equal(valueNoise2D(1.3, 2.7, 999), valueNoise2D(1.3, 2.7, 999))
    assert.equal(fbm2D(0.5, 0.8, 999, 4), fbm2D(0.5, 0.8, 999, 4))
    assert.equal(warpedFbm2D(0.5, 0.8, 999), warpedFbm2D(0.5, 0.8, 999))
    assert.notEqual(warpedFbm2D(0.5, 0.8, 999), warpedFbm2D(0.5, 0.8, 1000))

    const [vx, vy] = flowVector2D(1.1, 2.2, 77)
    assert.ok(Number.isFinite(vx) && Number.isFinite(vy))
  })

  it('handles mid-flight target retargeting and lands accurately after compaction', () => {
    assert.ok(ambientSpeedFactor(100) > ambientSpeedFactor(50))
    assert.ok(ambientSpeedFactor(50) > ambientSpeedFactor(0))

    const animator = new DisplayRatioAnimator(0.1)
    const growDur = retargetDuration('growth', 0.75, 50, false, 'ink')
    assert.ok(growDur >= 400 && growDur <= 1050)

    animator.retarget(0.85, 0, growDur, 'growth', 'ink')
    const mid = animator.valueAt(growDur * 0.5)
    assert.ok(mid > 0.1 && mid < 0.85)

    // Mid-flight compaction reversal starts smoothly from `mid` without jumping!
    const compactDur = retargetDuration('compaction', mid - 0.25, 50, false, 'ink')
    animator.retarget(0.25, growDur * 0.5, compactDur, 'compaction', 'ink')
    assert.ok(Math.abs(animator.valueAt(growDur * 0.5) - mid) < 1e-6)

    // After full duration, lands accurately on 0.25 and stops running.
    const endTime = growDur * 0.5 + compactDur + 10
    assert.equal(animator.valueAt(endTime), 0.25)
    assert.equal(animator.active, false)

    // Reduced motion completes immediately.
    assert.equal(retargetDuration('compaction', 0.6, 50, true, 'tide'), 0)
  })

  it('strictly validates config JSON import/export and rejects malformed inputs', () => {
    assert.ok(VISUAL_PRESETS.length >= 4)
    const presetCfg = configForPreset('glacial-crystal')
    assert.equal(presetCfg.theme, 'crystal')

    const exported = exportVisualConfig(presetCfg, 123456)
    const imported = parseVisualConfig(exported)
    assert.equal(imported.ok, true)
    if (imported.ok) {
      assert.deepEqual(imported.config, { ...presetCfg, seed: 123456 })
      assert.equal(imported.seed, 123456)
    }

    assert.equal(parseVisualConfig('{bad json').ok, false)
    assert.equal(parseVisualConfig(JSON.stringify({ theme: 'snowflakes' })).ok, false)
    assert.equal(parseVisualConfig(JSON.stringify({ color: 'red' })).ok, false)
    assert.equal(parseVisualConfig(JSON.stringify({ intensity: 150 })).ok, false)
    assert.equal(parseVisualConfig(JSON.stringify({ ambientAnimation: 'yes' })).ok, false)

    // Fallback safety on resolveAuraConfig for untrusted Host config objects.
    const safe = resolveAuraConfig({ theme: 'invalid', intensity: -10, color: 'not-hex' })
    assert.equal(safe.theme, DEFAULT_CONFIG.theme)
    assert.equal(safe.intensity, DEFAULT_CONFIG.intensity)
    assert.equal(safe.color, DEFAULT_CONFIG.color)
  })

  it('renders all 4 themes across multiple composer sizes and disposes cleanly', () => {
    const renderer = new UnifiedVisualRenderer()
    const sizes: Array<[number, number, number]> = [
      [680, 122, 20],
      [680, 224, 20],
      [390, 136, 18],
      [900, 124, 22],
    ]
    for (const theme of THEME_IDS) {
      for (const [width, height, borderRadius] of sizes) {
        const mock = createMockCanvasContext()
        const metrics = renderer.render(mock.ctx, {
          usageRatio: 0.75,
          displayedRatio: 0.75,
          width,
          height,
          borderRadius,
          theme,
          color: '#C9444B',
          intensity: 80,
          penetration: 62,
          textureDensity: 65,
          animationSpeed: 50,
          startThreshold: 0,
          ambientAnimation: true,
          compactionAnimation: true,
          adaptiveTheme: true,
          darkMode: false,
          seed: DEFAULT_SEED,
          reducedMotion: false,
          time: 1.5,
        })
        assert.ok(metrics.primitiveCount > 0, `expected primitives for ${theme} at ${width}x${height}`)
      }
    }
    // Dispose is idempotent and releases cached renderers cleanly.
    renderer.dispose()
    renderer.dispose()
  })
})
