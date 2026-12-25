import { clamp01 } from '../utils/math.ts'
import { easingFor, type Easing, type RatioAnimationMode } from './interpolation.ts'
import type { AuraThemeId } from '../config/defaults.ts'

/**
 * Pure display-ratio animator. Callers own requestAnimationFrame, visibility,
 * reduced-motion and cleanup; this class only turns timestamps into a smooth value.
 */
export class DisplayRatioAnimator {
  private value = 0
  private from = 0
  private to = 0
  private startedAt = 0
  private duration = 0
  private easing: Easing = easingFor('growth')
  private running = false
  private currentMode: RatioAnimationMode = 'growth'

  constructor(initial = 0) {
    this.value = clamp01(initial)
    this.from = this.value
    this.to = this.value
  }

  get displayValue(): number {
    return this.value
  }

  get targetValue(): number {
    return this.to
  }

  get active(): boolean {
    return this.running
  }

  get mode(): RatioAnimationMode {
    return this.currentMode
  }

  reset(value: number): void {
    this.value = clamp01(value)
    this.from = this.value
    this.to = this.value
    this.duration = 0
    this.startedAt = 0
    this.running = false
  }

  /**
   * Start or replace a transition. The start point is always the value visible at
   * `now`, never an older from-value, so mid-flight retargets and reversals cannot jump.
   */
  retarget(
    target: number,
    now: number,
    duration: number,
    mode: RatioAnimationMode,
    theme?: AuraThemeId,
  ): void {
    const next = clamp01(target)
    const current = this.valueAt(now)
    this.from = current
    this.to = next
    this.currentMode = mode
    this.easing = easingFor(mode, theme)
    if (duration <= 0 || Math.abs(next - current) < 1e-6) {
      this.value = next
      this.from = next
      this.running = false
      this.duration = 0
      return
    }
    this.startedAt = now
    this.duration = duration
    this.running = true
  }

  /** Advance the displayed value to the given timestamp. */
  valueAt(now: number): number {
    if (!this.running) return this.value
    const progress = this.duration <= 0 ? 1 : clamp01((now - this.startedAt) / this.duration)
    const eased = this.easing(progress)
    this.value = clamp01(this.from + (this.to - this.from) * eased)
    if (progress >= 1) {
      this.value = this.to
      this.running = false
    }
    return this.value
  }

  /** Immediate finish, used for prefers-reduced-motion and teardown. */
  finish(): void {
    if (this.running) this.value = this.to
    this.from = this.to
    this.running = false
    this.duration = 0
  }

  isActiveAt(now: number): boolean {
    if (!this.running) return false
    if (now - this.startedAt >= this.duration) {
      this.valueAt(now)
      return false
    }
    return true
  }
}
