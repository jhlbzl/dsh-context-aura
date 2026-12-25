import type { AuraThemeId } from '../config/defaults.ts'
import { clamp, clamp01 } from '../utils/math.ts'

export type Easing = (t: number) => number

export const easeOutCubic: Easing = t => 1 - Math.pow(1 - t, 3)
export const easeOutQuart: Easing = t => 1 - Math.pow(1 - t, 4)
export const easeInOutQuad: Easing = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
export const easeInOutCubic: Easing = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
export const easeInOutSine: Easing = t => 0.5 - 0.5 * Math.cos(Math.PI * t)

export type RatioAnimationMode = 'growth' | 'decrease' | 'compaction' | 'suspected-compaction'

export function easingFor(mode: RatioAnimationMode, theme?: AuraThemeId): Easing {
  if (mode === 'compaction') {
    // Subtle theme-specific retreat feels: ink & tide ebb smoothly, crystal melts with a slight pause then clears.
    if (theme === 'crystal') return easeInOutCubic
    if (theme === 'gravity') return easeOutQuart
    return easeInOutSine
  }
  switch (mode) {
    case 'growth':
      return theme === 'ink' ? easeOutQuart : easeOutCubic
    case 'decrease':
      return easeInOutQuad
    case 'suspected-compaction':
      return easeInOutCubic
  }
}

/**
 * Ambient phase speed multiplier.
 * 0% -> 0.35x (very slow), 50% -> 1.0x (authored baseline), 100% -> 1.65x.
 */
export function ambientSpeedFactor(animationSpeed: number): number {
  return 0.35 + 1.30 * (clamp(animationSpeed, 0, 100) / 100)
}

/** Transition duration multiplier: 0% -> 1.45x (slower), 50% -> 1.0x, 100% -> 0.55x (faster). */
export function transitionDurationFactor(animationSpeed: number): number {
  return 1.45 - 0.90 * (clamp(animationSpeed, 0, 100) / 100)
}

export function baseTransitionDuration(mode: RatioAnimationMode, theme?: AuraThemeId): number {
  switch (mode) {
    case 'growth':
      return theme === 'ink' ? 760 : theme === 'tide' ? 720 : 620
    case 'decrease':
      return 640
    case 'compaction':
      return theme === 'tide' ? 1_280 : theme === 'ink' ? 1_200 : 1_080
    case 'suspected-compaction':
      return 920
  }
}

/**
 * Retarget from the current displayed value.
 * Growth targets 400–1000ms for full swings; compaction targets 800–1600ms.
 * Small incremental updates get shorter remaining-distance durations so frequent
 * token updates never restart or stutter.
 */
export function retargetDuration(
  mode: RatioAnimationMode,
  distance: number,
  animationSpeed: number,
  reduceMotion: boolean,
  theme?: AuraThemeId,
): number {
  if (reduceMotion) return 0
  const size = clamp01(distance / 0.45)
  const distanceFactor = 0.36 + 0.64 * size
  const duration = baseTransitionDuration(mode, theme) * transitionDurationFactor(animationSpeed) * distanceFactor
  const maxMs = mode === 'compaction' ? 1_600 : 1_050
  return Math.round(clamp(duration, 110, maxMs))
}

export { clamp, clamp01 }
