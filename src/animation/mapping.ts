import type { AuraConfig } from '../config/defaults.ts'
import { ambientSpeedFactor } from './interpolation.ts'
import { clamp, clamp01, smoothstep } from '../utils/math.ts'

/**
 * Edge bands never meet in the middle: together they use less than half of each
 * axis so the central typing region remains completely clear even at 100%.
 */
export const SAFE_HORIZONTAL_BAND = 0.22
export const SAFE_VERTICAL_BAND = 0.34

export interface VisualMapping {
  readonly ratio: number
  readonly threshold: number
  /** Normalized progress past the start threshold, in [0, 1]. */
  readonly progress: number
  /** Nonlinear response-curve strength `progress^gamma`, in [0, 1]. */
  readonly strength: number
  /** Overall visibility curve (restraint at low usage, clear presence mid-high). */
  readonly visibility: number
  /** Inward reach growth curve (arrives gently, deepens at higher occupancy). */
  readonly penetration: number
  /** Texture contrast & fine-detail prominence curve. */
  readonly contrast: number
  /** Perimeter coverage fraction curve (reaches full perimeter smoothly). */
  readonly coverage: number
  /** Fine detail density scaled by user textureDensity. */
  readonly texture: number
  /** Particle reveal fraction for Gravity Field. */
  readonly particleAmount: number
  /** Rim & capillary edge emphasis curve. */
  readonly edge: number
  /** Combined opacity/intensity factor. Strictly 0 when intensity is 0 or progress is 0. */
  readonly opacity: number
  /** Current active inward depth along X and Y in CSS pixels. */
  readonly depthX: number
  readonly depthY: number
  /** Maximum safe band along X and Y in CSS pixels (independent of current ratio). */
  readonly bandX: number
  readonly bandY: number
  readonly density: number
  /** Positive speed multiplier from animationSpeed (higher = faster). */
  readonly speedFactor: number
}

/**
 * Multi-curve nonlinear visual mapping driven by `startThreshold` and `responseGamma`.
 *
 * `normalizedRatio = clamp01((usageRatio - threshold) / (1 - threshold))`
 * Distinct visual attributes derive from differentiated exponents around `gamma`
 * so low occupancy (10–25%) stays restrained, mid occupancy (50%) signals growth,
 * 75% penetrates visibly inward, and 100% stays strictly inside safe central bounds.
 */
export function mapVisual(
  ratio: number,
  config: AuraConfig,
  width: number,
  height: number,
): VisualMapping {
  const safeRatio = Number.isFinite(ratio) ? clamp01(ratio) : 0
  const threshold = clamp01(config.startThreshold / 100)
  const span = Math.max(1e-9, 1 - threshold)
  const progress = clamp01((safeRatio - threshold) / span)
  const gamma = clamp(Number.isFinite(config.responseGamma) ? config.responseGamma : 1.25, 0.6, 2.4)
  const density = clamp01(config.textureDensity / 100)
  const intensity = clamp01(config.intensity / 100)
  const penetrationSetting = clamp01(config.maxPenetration / 100)

  const strength = Math.pow(progress, gamma)
  const visibility = Math.pow(progress, gamma * 0.80)
  const penetration = Math.pow(progress, gamma * 1.04)
  const contrast = 0.22 * strength + 0.78 * smoothstep(0.06, 0.94, strength)
  const coverage = smoothstep(0.0, 0.52, progress)
  const texture = Math.pow(progress, gamma * 0.78) * density
  const edge = Math.pow(progress, gamma * 0.92)
  const particleAmount = clamp01(
    Math.pow(progress, gamma * 0.96) * (0.18 + 0.82 * density) * (0.65 + 0.35 * intensity),
  )
  const opacity = visibility * Math.pow(intensity, 0.84)

  // Balanced safe interior clearance: keeps horizontal & vertical edge bands
  // harmonious (bandX <= 1.55 * bandY) so corners remain C1-smooth and center stays clear.
  const rawBandY = Math.min(Math.max(0, height) * SAFE_VERTICAL_BAND, 92)
  const bandY = Math.max(0, rawBandY)
  const bandX = Math.min(Math.max(0, width) * SAFE_HORIZONTAL_BAND, Math.max(bandY * 1.55, 24), 132)
  const depthX = bandX * penetrationSetting * penetration
  const depthY = bandY * penetrationSetting * penetration
  const speedFactor = ambientSpeedFactor(config.animationSpeed)

  return {
    ratio: safeRatio,
    threshold,
    progress,
    strength,
    visibility,
    penetration,
    contrast,
    coverage,
    texture,
    particleAmount,
    edge,
    opacity,
    depthX,
    depthY,
    bandX,
    bandY,
    density,
    speedFactor,
  }
}
