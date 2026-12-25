import { mapVisual } from '../animation/mapping.ts'
import { resolveAuraConfig, type AuraConfig, type AuraThemeId } from '../config/defaults.ts'
import { isVisibleFrame, type EffectFrame, type EffectMetrics, type EffectRenderer } from '../effects/base.ts'
import { createAuraPalette, type AuraPalette } from '../effects/color.ts'
import { normalizeRadii, traceRoundedRect, type CornerRadii } from '../effects/geometry.ts'
import { createEffectRenderer } from '../effects/registry.ts'
import type { VisualState } from './types.ts'

export function radiiFromInput(radius: number | CornerRadii): CornerRadii {
  if (typeof radius === 'number') {
    const r = Number.isFinite(radius) ? Math.max(0, radius) : 18
    return [r, r, r, r]
  }
  return radius
}

export function configFromVisualState(state: VisualState): AuraConfig {
  return resolveAuraConfig({
    enabled: true,
    theme: state.theme,
    color: state.color,
    intensity: state.intensity,
    maxPenetration: state.penetration,
    textureDensity: state.textureDensity,
    animationSpeed: state.animationSpeed,
    startThreshold: state.startThreshold,
    responseGamma: state.responseGamma,
    ambientAnimation: state.ambientAnimation,
    compactionAnimation: state.compactionAnimation,
    adaptiveTheme: state.adaptiveTheme,
    reducedMotion: state.reducedMotion,
    seed: state.seed,
  })
}

/**
 * Reusable stateless/pooled renderer facade driven purely by standardized `VisualState`.
 * Can be called directly by Context Aura Lab, automated tests, or `AuraEngine`.
 */
export class UnifiedVisualRenderer {
  private readonly renderers = new Map<AuraThemeId, EffectRenderer>()
  private paletteKey = ''
  private palette: AuraPalette = createAuraPalette('#D75155', false, true)

  render(ctx: CanvasRenderingContext2D, state: VisualState): EffectMetrics {
    const metrics: EffectMetrics = { primitiveCount: 0, cacheRebuild: false }
    if (state.width < 1 || state.height < 1) return metrics

    const config = configFromVisualState(state)
    const radii = normalizeRadii(state.width, state.height, radiiFromInput(state.borderRadius))
    const pKey = `${config.color}|${state.darkMode}|${config.adaptiveTheme}`
    if (pKey !== this.paletteKey) {
      this.paletteKey = pKey
      this.palette = createAuraPalette(config.color, state.darkMode, config.adaptiveTheme)
    }
    const mapping = mapVisual(state.displayedRatio, config, state.width, state.height)
    const frame: EffectFrame = {
      width: state.width,
      height: state.height,
      radii,
      time: state.reducedMotion ? 0 : state.time,
      seed: state.seed,
      mapping,
      config,
      palette: this.palette,
      dark: state.darkMode,
      metrics,
    }
    if (!isVisibleFrame(frame)) return metrics

    const renderer = this.rendererFor(state.theme)
    ctx.save()
    traceRoundedRect(ctx, state.width, state.height, radii)
    ctx.clip()
    renderer.render(ctx, frame)
    ctx.restore()
    return metrics
  }

  private rendererFor(theme: AuraThemeId): EffectRenderer {
    let renderer = this.renderers.get(theme)
    if (renderer === undefined) {
      renderer = createEffectRenderer(theme)
      this.renderers.set(theme, renderer)
    }
    return renderer
  }

  dispose(): void {
    for (const renderer of this.renderers.values()) renderer.dispose()
    this.renderers.clear()
  }
}
