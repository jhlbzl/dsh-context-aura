import type { VisualMapping } from '../animation/mapping.ts'
import type { AuraConfig, AuraThemeId } from '../config/defaults.ts'
import type { AuraPalette } from './color.ts'
import type { CornerRadii } from './geometry.ts'

export interface EffectMetrics {
  /** Number of primary geometric/particle primitives active on this frame. */
  primitiveCount: number
  /** Whether a static offscreen cache or layout was rebuilt on this frame. */
  cacheRebuild: boolean
}

export interface EffectFrame {
  readonly width: number
  readonly height: number
  readonly radii: CornerRadii
  /** Seconds of ambient time that only advance while continuous flow is active. */
  readonly time: number
  /** Stable deterministic seed for procedural generation. */
  readonly seed: number
  readonly mapping: VisualMapping
  readonly config: AuraConfig
  readonly palette: AuraPalette
  readonly dark: boolean
  readonly metrics?: EffectMetrics
}

export interface EffectRenderer {
  readonly id: AuraThemeId
  render(ctx: CanvasRenderingContext2D, frame: EffectFrame): void
  dispose(): void
}

export function isVisibleFrame(frame: EffectFrame): boolean {
  return frame.width > 0 && frame.height > 0
    && frame.mapping.ratio > 0
    && frame.mapping.progress > 0
    && frame.mapping.opacity > 0.0005
    && Math.max(frame.mapping.depthX, frame.mapping.depthY) > 0.05
}
