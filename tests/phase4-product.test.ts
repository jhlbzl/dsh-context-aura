import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { Script } from 'node:vm'
import { build as esbuild } from 'esbuild'
import { mapVisual } from '../src/animation/mapping.ts'
import {
  COLOR_PRESETS,
  CONFIG_SCHEMA_VERSION,
  DEFAULT_CONFIG,
  INTENSITY_PRESET_IDS,
  THEME_IDS,
  migrateLegacyConfig,
  resolveAuraConfig,
} from '../src/config/defaults.ts'
import {
  normalizeContextPressure,
  parseCustomThresholds,
  resolveEffectiveVisualRatio,
} from '../src/context/adapter.ts'
import {
  INTENSITY_PRESETS,
  applyIntensityPreset,
  detectIntensityPreset,
  exportVisualConfig,
  parseVisualConfig,
} from '../src/visual/presets.ts'
import { UnifiedVisualRenderer } from '../src/visual/renderer.ts'

function createMockCanvasContext(): CanvasRenderingContext2D {
  const noop = () => {}
  const gradient = { addColorStop: noop }
  const ctx = {
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    clearRect: noop,
    fillRect: noop,
    drawImage: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4),
    }),
    putImageData: noop,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowBlur: 0,
    shadowColor: 'transparent',
  }
  return ctx as unknown as CanvasRenderingContext2D
}

describe('Phase 4 Product Polish — Nonlinear Mapping, Presets, Reference Thresholds & Config IO', () => {
  it('applies responseGamma nonlinear curve monotonically across 0/10/25/50/75/90/100%', () => {
    const levels = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0]
    const balanced = resolveAuraConfig({ startThreshold: 5, responseGamma: 1.25 })
    const quietCurve = resolveAuraConfig({ startThreshold: 5, responseGamma: 2.0 })
    const eagerCurve = resolveAuraConfig({ startThreshold: 5, responseGamma: 0.75 })

    let prevOpacity = -1
    let prevDepth = -1
    for (const r of levels) {
      const m = mapVisual(r, balanced, 680, 122)
      assert.ok(m.opacity >= prevOpacity, `opacity should not decrease at ${r}`)
      assert.ok(m.depthY >= prevDepth, `depthY should not decrease at ${r}`)
      prevOpacity = m.opacity
      prevDepth = m.depthY
    }

    assert.equal(mapVisual(0, balanced, 680, 122).opacity, 0)
    // Higher gamma keeps 25% visibly quieter than lower gamma.
    const quiet25 = mapVisual(0.25, quietCurve, 680, 122)
    const eager25 = mapVisual(0.25, eagerCurve, 680, 122)
    assert.ok(quiet25.opacity < eager25.opacity)
    assert.ok(quiet25.depthY < eager25.depthY)

    // Differentiated visual attributes at 50%: not all equal to a single linear factor.
    const mid = mapVisual(0.5, balanced, 680, 122)
    assert.notEqual(Number(mid.visibility.toFixed(4)), Number(mid.penetration.toFixed(4)))
    assert.notEqual(Number(mid.contrast.toFixed(4)), Number(mid.coverage.toFixed(4)))

    // Safe central readability ceiling at 100%.
    const full = mapVisual(1.0, balanced, 680, 122)
    assert.ok(full.depthY <= 122 * 0.42, 'depthY must preserve readable center band')
  })

  it('calibrates Minimal / Balanced / Immersive presets per theme and detects custom edits', () => {
    for (const theme of THEME_IDS) {
      const base = resolveAuraConfig({ theme, color: '#1D9699' })
      const minimal = applyIntensityPreset(base, 'minimal')
      const balanced = applyIntensityPreset(base, 'balanced')
      const immersive = applyIntensityPreset(base, 'immersive')

      // Preserves user color and theme independently.
      assert.equal(minimal.theme, theme)
      assert.equal(minimal.color, '#1D9699')
      assert.equal(balanced.color, '#1D9699')
      assert.equal(immersive.color, '#1D9699')

      // Strict progression Minimal < Balanced < Immersive.
      assert.ok(minimal.intensity < balanced.intensity)
      assert.ok(balanced.intensity < immersive.intensity)
      assert.ok(minimal.maxPenetration < balanced.maxPenetration)
      assert.ok(balanced.maxPenetration < immersive.maxPenetration)
      assert.equal(minimal.ambientAnimation, false)
      assert.equal(balanced.ambientAnimation, true)
      assert.equal(immersive.ambientAnimation, true)

      assert.equal(detectIntensityPreset(minimal), 'minimal')
      assert.equal(detectIntensityPreset(balanced), 'balanced')
      assert.equal(detectIntensityPreset(immersive), 'immersive')

      // Any manual tweak transitions cleanly to 'custom'.
      assert.equal(detectIntensityPreset({ ...balanced, intensity: balanced.intensity + 3 }), 'custom')
      assert.equal(detectIntensityPreset({ ...balanced, responseGamma: 1.8 }), 'custom')
    }

    assert.deepEqual(INTENSITY_PRESET_IDS, ['minimal', 'balanced', 'immersive'])
    assert.ok(INTENSITY_PRESETS.balanced.ink.intensity > 0)
  })

  it('parses and resolves optional per-provider/model custom visual reference thresholds without mutating real stats', () => {
    const parsed = parseCustomThresholds([
      '# personal reference rules',
      'workbuddy = 25000',
      'workbuddy/claude-sonnet-4 = 32000',
      'deepseek/deepseek-reasoner = 64000',
      'bad-line-without-equals',
      'emptyprovider = 50',
    ].join('\n'))

    assert.equal(parsed.rules.length, 3)
    assert.equal(parsed.errors.length, 2)

    const reading = normalizeContextPressure({ projectedTokens: 20_000, contextWindow: 200_000 })
    assert.equal(reading.status, 'known')
    if (reading.status !== 'known') return
    assert.equal(reading.usageRatio, 0.1)
    assert.equal(reading.contextWindow, 200_000)

    const wbModel = { provider: 'workbuddy', model: 'claude-sonnet-4', contextWindow: 200_000 }

    // Disabled -> uses model window strictly.
    const disabledEff = resolveEffectiveVisualRatio(reading, wbModel, false, parsed.rules)
    assert.equal(disabledEff.metricMode, 'model-window')
    assert.equal(disabledEff.ratio, 0.1)
    assert.equal(disabledEff.appliedRule, null)

    // Enabled -> exact provider/model rule wins over provider wildcard.
    const exactEff = resolveEffectiveVisualRatio(reading, wbModel, true, parsed.rules)
    assert.equal(exactEff.metricMode, 'custom-reference')
    assert.equal(exactEff.appliedRule?.limitTokens, 32_000)
    assert.equal(exactEff.ratio, 20_000 / 32_000)
    // Real reading remains completely untouched!
    assert.equal(reading.contextWindow, 200_000)
    assert.equal(reading.usageRatio, 0.1)

    // Provider wildcard match when model has no exact rule.
    const wildcardReading = normalizeContextPressure({ projectedTokens: 12_500, contextWindow: 128_000 })
    const wildcardEff = resolveEffectiveVisualRatio(
      wildcardReading,
      { provider: 'workbuddy', model: 'gpt-4.1', contextWindow: 128_000 },
      true,
      parsed.rules,
    )
    assert.equal(wildcardEff.metricMode, 'custom-reference')
    assert.equal(wildcardEff.appliedRule?.limitTokens, 25_000)
    assert.equal(wildcardEff.ratio, 0.5)

    // Unmatched provider falls back cleanly to model window.
    const otherReading = normalizeContextPressure({ projectedTokens: 32_000, contextWindow: 128_000 })
    const fallbackEff = resolveEffectiveVisualRatio(
      otherReading,
      { provider: 'openai', model: 'gpt-5', contextWindow: 128_000 },
      true,
      parsed.rules,
    )
    assert.equal(fallbackEff.metricMode, 'model-window')
    assert.equal(fallbackEff.ratio, 0.25)

    // Unknown reading never fakes 0%.
    const unknownReading = normalizeContextPressure(undefined)
    const unknownEff = resolveEffectiveVisualRatio(unknownReading, wbModel, true, parsed.rules)
    assert.equal(unknownEff.ratio, null)
  })

  it('exports sanitized v2 visual config JSON, supports v1/v2 import, rejects unknown versions, and migrates legacy configs', () => {
    const dirtyConfig = resolveAuraConfig({
      theme: 'tide',
      color: '#1D9699',
      intensity: 74,
      maxPenetration: 62,
      responseGamma: 1.35,
      reducedMotion: true,
      showContextBadge: true,
      customThresholdsEnabled: true,
      customThresholds: 'workbuddy=25000',
    })

    const exported = exportVisualConfig(dirtyConfig)
    const raw = JSON.parse(exported) as Record<string, unknown>
    assert.equal(raw.version, CONFIG_SCHEMA_VERSION)
    assert.equal(raw.schema, 'dsh-context-aura/visual-config')

    // Sensitive / non-visual fields must NEVER appear in exported visual config JSON.
    assert.equal(exported.includes('customThresholds'), false)
    assert.equal(exported.includes('workbuddy=25000'), false)
    assert.equal(exported.includes('sessionId'), false)
    assert.equal(exported.includes('apiKey'), false)

    // Roundtrip import succeeds.
    const importedV2 = parseVisualConfig(exported)
    assert.equal(importedV2.ok, true)
    if (importedV2.ok) {
      assert.equal(importedV2.config.theme, 'tide')
      assert.equal(importedV2.config.responseGamma, 1.35)
      assert.equal(importedV2.config.reducedMotion, true)
      assert.equal(importedV2.config.showContextBadge, true)
    }

    // Legacy v1 envelope imports cleanly with safe defaults for new v2 fields.
    const importedV1 = parseVisualConfig(JSON.stringify({
      schema: 'dsh-context-aura/visual-config',
      version: 1,
      seed: 424242,
      config: { theme: 'gravity', color: '#7C5CC8', intensity: 70 },
    }))
    assert.equal(importedV1.ok, true)
    if (importedV1.ok) {
      assert.equal(importedV1.config.theme, 'gravity')
      assert.equal(importedV1.config.responseGamma, DEFAULT_CONFIG.responseGamma)
      assert.equal(importedV1.seed, 424242)
    }

    // Unsupported future version rejected clearly.
    const futureRes = parseVisualConfig(JSON.stringify({
      schema: 'dsh-context-aura/visual-config',
      version: 99,
      config: { theme: 'ink' },
    }))
    assert.equal(futureRes.ok, false)

    // Out-of-range responseGamma rejected.
    const badGamma = parseVisualConfig(JSON.stringify({ responseGamma: 9.9 }))
    assert.equal(badGamma.ok, false)

    // v0.0.1-alpha & v0.3.0 migration preserves saved user fields when resolved.
    const migratedAlpha = resolveAuraConfig(migrateLegacyConfig({
      enabled: true,
      color: '#3574B8',
      intensity: 68,
      maxPenetration: 52,
    }))
    assert.equal(migratedAlpha.color, '#3574B8')
    assert.equal(migratedAlpha.intensity, 68)
    assert.equal(migratedAlpha.responseGamma, DEFAULT_CONFIG.responseGamma)
    assert.equal(migratedAlpha.customThresholdsEnabled, false)
  })

  it('validates all 6 calibrated color presets and renders all 4 themes across 7 levels in light & dark modes', () => {
    assert.equal(COLOR_PRESETS.length, 6)
    for (const c of COLOR_PRESETS) {
      assert.match(c.value, /^#[0-9A-F]{6}$/)
    }

    const renderer = new UnifiedVisualRenderer()
    const ctx = createMockCanvasContext()
    const levels = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0]

    for (const theme of THEME_IDS) {
      for (const darkMode of [false, true]) {
        for (const r of levels) {
          const metrics = renderer.render(ctx, {
            usageRatio: r,
            displayedRatio: r,
            width: 680,
            height: 122,
            borderRadius: 20,
            theme,
            color: COLOR_PRESETS[0]!.value,
            intensity: DEFAULT_CONFIG.intensity,
            penetration: DEFAULT_CONFIG.maxPenetration,
            textureDensity: DEFAULT_CONFIG.textureDensity,
            animationSpeed: DEFAULT_CONFIG.animationSpeed,
            startThreshold: DEFAULT_CONFIG.startThreshold,
            responseGamma: DEFAULT_CONFIG.responseGamma,
            ambientAnimation: true,
            compactionAnimation: true,
            adaptiveTheme: true,
            darkMode,
            seed: DEFAULT_CONFIG.seed,
            reducedMotion: false,
            time: 1.5,
          })
          if (r === 0) {
            assert.equal(metrics.primitiveCount, 0)
          } else if (r >= 0.25) {
            assert.ok(metrics.primitiveCount > 0, `expected visible draw for ${theme} dark=${darkMode} at ${r}`)
          }
        }
      }
    }
    renderer.dispose()
  })

  it('never reads uninjected Cordis services on root ctx (prevents configForms Proxy throw)', async () => {
    const built = await esbuild({
      entryPoints: ['src/client.ts'],
      bundle: true,
      write: false,
      format: 'cjs',
      platform: 'browser',
      target: ['es2022'],
      external: ['react', 'react/jsx-runtime'],
      jsx: 'automatic',
      logLevel: 'silent',
    })
    const code = built.outputFiles[0]!.text
    const mod: { exports: { inject?: string[]; apply?: (ctx: unknown, cfg?: unknown) => void } } = { exports: {} }
    const fakeReact = {
      createElement: () => null,
      Fragment: 'Fragment',
      useState: (v: unknown) => [v, () => {}],
      useEffect: () => {},
      useMemo: (f: () => unknown) => f(),
      useRef: (v: unknown) => ({ current: v }),
      useCallback: (f: unknown) => f,
      useSyncExternalStore: (_sub: unknown, get: () => unknown) => get(),
    }
    const fakeJsx = { jsx: () => null, jsxs: () => null, Fragment: 'Fragment' }
    const req = createRequire(import.meta.url)
    const sandboxRequire = (id: string) => {
      if (id === 'react') return fakeReact
      if (id === 'react/jsx-runtime') return fakeJsx
      return req(id)
    }
    const fn = new Script(`(function(require, module, exports){${code}\n})`).runInThisContext() as (
      r: (id: string) => unknown,
      m: typeof mod,
      e: typeof mod.exports,
    ) => void
    fn(sandboxRequire, mod, mod.exports)

    const clientMod = mod.exports
    assert.equal(typeof clientMod.apply, 'function')
    const allowed = new Set(['effect', 'inject', ...(clientMod.inject ?? [])])
    const registeredSlots: string[] = []
    let injectedConfigFormsCalled = false

    const makeStrictProxy = (extraAllowed: readonly string[] = []) => {
      const scopeAllowed = new Set([...allowed, ...extraAllowed])
      const target: Record<string, unknown> = {
        effect: (_cb: () => unknown) => {},
        locale: { register: () => () => {} },
        sessions: { retain: () => ({ eventSource: null, release: () => {} }) },
        theme: {},
        slots: {
          inject: (_name: string, setup: () => () => void) => setup(),
          register: (entry: { name: string; inject?: unknown }) => {
            assert.equal(typeof entry.inject, 'function', `slot ${entry.name} inject must be a function`)
            registeredSlots.push(entry.name)
            return () => {}
          },
        },
        configForms: {
          get: () => undefined,
        },
        inject: (deps: readonly string[], cb: (subCtx: unknown) => void) => {
          if (deps.includes('configForms')) injectedConfigFormsCalled = true
          cb(makeStrictProxy(deps))
        },
      }
      return new Proxy(target, {
        get(obj, prop, receiver) {
          if (typeof prop === 'string' && !scopeAllowed.has(prop)) {
            throw new Error(`cannot get property "${prop}" without inject`)
          }
          return Reflect.get(obj, prop, receiver)
        },
      })
    }

    const prevDoc = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = {
      createElement: () => ({ setAttribute: () => {}, textContent: '', remove: () => {} }),
      head: { appendChild: () => {} },
    }
    try {
      clientMod.apply!(makeStrictProxy(), {})
    } finally {
      if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document?: unknown }).document = prevDoc
    }

    assert.equal(injectedConfigFormsCalled, true)
    assert.deepEqual(registeredSlots, [
      'conversation.input.overlay',
      'plugins.bundle.config',
      'plugins.row.config',
    ])
  })

  it('positions canvas at (0px, 0px) when DSH SlotOutlet wraps it in display:contents divs', async () => {
    const { AuraEngine } = await import('../src/renderer/AuraEngine.ts')
    const card = {
      clientLeft: 0,
      clientTop: 0,
      parentElement: null,
      getBoundingClientRect: () => ({ left: 240, top: 690, width: 840, height: 112 }),
    }
    const overlayAnchor = {
      clientLeft: 0,
      clientTop: 0,
      parentElement: card,
      getBoundingClientRect: () => ({ left: 240, top: 690, width: 840, height: 0 }),
    }
    // DSH SlotOutlet wraps entries in `<div style="display: contents">` whose rect is (0,0,0,0)!
    const slotItemWrapper = {
      clientLeft: 0,
      clientTop: 0,
      parentElement: overlayAnchor,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
    }
    const canvas = {
      width: 0,
      height: 0,
      style: { width: '', height: '', left: '', top: '' },
      parentElement: slotItemWrapper,
      offsetParent: overlayAnchor,
      closest: () => card,
      getContext: () => createMockCanvasContext(),
    }

    const prevGetComputedStyle = (globalThis as { getComputedStyle?: unknown }).getComputedStyle
    const prevWindow = (globalThis as { window?: unknown }).window
    ;(globalThis as { window?: unknown }).window = {
      devicePixelRatio: 2,
      addEventListener: () => {},
      removeEventListener: () => {},
    }
    ;(globalThis as { getComputedStyle?: unknown }).getComputedStyle = (el: unknown) => {
      if (el === slotItemWrapper) return { display: 'contents', position: 'static' }
      if (el === overlayAnchor) return { display: 'block', position: 'absolute' }
      return {
        display: 'flex',
        position: 'relative',
        borderTopLeftRadius: '20px',
        borderTopRightRadius: '20px',
        borderBottomRightRadius: '20px',
        borderBottomLeftRadius: '20px',
      }
    }

    let engine: InstanceType<typeof AuraEngine> | null = null
    try {
      engine = new AuraEngine(canvas as unknown as HTMLCanvasElement)
      assert.equal(canvas.style.left, '0px')
      assert.equal(canvas.style.top, '0px')
      assert.equal(canvas.style.width, '840px')
      assert.equal(canvas.style.height, '112px')
    } finally {
      engine?.dispose()
      if (prevGetComputedStyle === undefined) delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle
      else (globalThis as { getComputedStyle?: unknown }).getComputedStyle = prevGetComputedStyle
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window
      else (globalThis as { window?: unknown }).window = prevWindow
    }
  })
})
