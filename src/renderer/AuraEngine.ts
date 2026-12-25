import { ambientSpeedFactor, retargetDuration, type RatioAnimationMode } from '../animation/interpolation.ts'
import { DisplayRatioAnimator } from '../animation/lifecycle.ts'
import {
  DEFAULT_CONFIG,
  sameAuraConfig,
  type AuraConfig,
  type AuraThemeId,
} from '../config/defaults.ts'
import type { DisplayRatioRegistry, VisualTarget } from '../context/types.ts'
import type { CornerRadii } from '../effects/geometry.ts'
import { DEFAULT_SEED } from '../visual/presets.ts'
import { UnifiedVisualRenderer } from '../visual/renderer.ts'
import type { RenderPerformanceSnapshot, VisualState } from '../visual/types.ts'
import { clamp01 } from '../utils/math.ts'

export type AuraActivity = 'running' | 'idle' | 'preview'

export interface AuraEngineOptions {
  readonly registry?: DisplayRatioRegistry | null
  readonly seed?: number
  readonly onFrameUpdate?: (displayedRatio: number, targetRatio: number) => void
}

interface AmbientRate {
  readonly running: number
  readonly idle: number
  readonly preview: number
}

/** Draw-rate caps during ambient idle. Transitions always run on every animation frame (60fps). */
const AMBIENT_RATES: Record<AuraThemeId, AmbientRate> = {
  ink: { running: 15, idle: 10, preview: 20 },
  crystal: { running: 14, idle: 9, preview: 18 },
  gravity: { running: 26, idle: 16, preview: 30 },
  tide: { running: 24, idle: 15, preview: 30 },
}

const DEFAULT_RADII: CornerRadii = [18, 18, 18, 18]

/**
 * One Canvas 2D surface for one mounted composer (either DSH live overlay or Context Aura Lab).
 *
 * All timers, animation frames, observers and media-query listeners are owned
 * by this object and released by `dispose()`. It never queries page-wide DOM,
 * never captures input and never reads conversation content.
 */
export class AuraEngine {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly registry: DisplayRatioRegistry | null
  private readonly onFrameUpdate: ((displayedRatio: number, targetRatio: number) => void) | null
  private readonly animator = new DisplayRatioAnimator(0)
  private readonly renderer = new UnifiedVisualRenderer()
  private config: AuraConfig = { ...DEFAULT_CONFIG }
  private dark = false
  private forceActive = false
  private activity: AuraActivity = 'preview'
  private enabled = false
  private seed = DEFAULT_SEED
  private sessionId: string | null = null
  private visual: VisualTarget | null = null
  private lastSerial = -1
  private host: HTMLElement | null = null
  private anchor: HTMLElement | null = null
  private resizeObserver: ResizeObserver | null = null
  private motionQuery: MediaQueryList | null = null
  private osReduceMotion = false
  private reduceMotionOverride: boolean | null = null
  private width = 0
  private height = 0
  private dpr = 1
  private radii: CornerRadii = DEFAULT_RADII
  private ambientSeconds = 0
  private lastFrameTime: number | null = null
  private lastDrawTime = Number.NEGATIVE_INFINITY
  private pendingRender = true
  private rafId = 0
  private resizeTimer: ReturnType<typeof setTimeout> | null = null
  private scheduled = false
  private destroyed = false

  // Lightweight performance telemetry (read by Lab / benchmark harness, zero overhead).
  private drawCount = 0
  private totalDrawMs = 0
  private lastDrawMs = 0
  private maxDrawMs = 0
  private lastPrimitiveCount = 0
  private cacheRebuilds = 0

  constructor(canvas: HTMLCanvasElement, options: AuraEngineOptions = {}) {
    this.canvas = canvas
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('Context Aura could not acquire a 2D canvas context')
    this.ctx = context
    this.registry = options.registry ?? null
    this.onFrameUpdate = options.onFrameUpdate ?? null
    if (options.seed !== undefined && Number.isFinite(options.seed)) {
      this.seed = Math.round(options.seed)
    }
    this.attachSurface()
    this.osReduceMotion = this.motionQuery?.matches ?? false
    if (this.motionQuery !== null) {
      this.motionQuery.addEventListener('change', this.onMotionPreference)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onWindowResize)
    }
    this.measureAndResize()
  }

  private get effectiveReduceMotion(): boolean {
    return this.reduceMotionOverride ?? (this.osReduceMotion || this.config.reducedMotion)
  }

  // ── Configuration and targets ────────────────────────────────────────────────

  setConfig(config: AuraConfig, dark: boolean, activity: AuraActivity, forceActive: boolean): void {
    if (this.destroyed) return
    const wasEnabled = this.enabled
    const changed = !sameAuraConfig(this.config, config) || this.dark !== dark
    this.config = config
    this.dark = dark
    this.activity = activity
    this.forceActive = forceActive
    this.enabled = config.enabled || forceActive

    if (wasEnabled && !this.enabled) {
      this.persistDisplay(0)
      this.animator.reset(0)
      this.stopLoop()
      this.clearCanvas()
      this.pendingRender = false
      return
    }
    if (!wasEnabled && this.enabled) {
      this.animator.reset(0)
      this.lastSerial = -1
      if (this.visual !== null) this.handleVisual(this.visual)
      else this.requestRender()
      return
    }
    if (!this.enabled) return
    if (changed) this.requestRender()
    else this.ensureLoop()
  }

  setSeed(seed: number): void {
    if (this.destroyed || !Number.isFinite(seed)) return
    const next = Math.round(seed)
    if (next === this.seed) return
    this.seed = next
    this.requestRender()
  }

  setReducedMotion(override: boolean | null): void {
    if (this.destroyed || this.reduceMotionOverride === override) return
    this.reduceMotionOverride = override
    if (this.effectiveReduceMotion) this.animator.finish()
    this.requestRender()
  }

  /** Jump immediately to a ratio without animation (useful for static comparison matrices). */
  setImmediateRatio(ratio: number): void {
    if (this.destroyed) return
    this.animator.reset(clamp01(ratio))
    this.requestRender()
  }

  /** Trigger a manual resize check (useful when Lab updates inline CSS width/height/radius). */
  refreshGeometry(): void {
    this.measureAndResize()
  }

  /** Save the outgoing session, clear its display, and restore only the new session's cached value. */
  setSession(sessionId: string): void {
    if (this.destroyed || sessionId === this.sessionId) return
    this.persistDisplay(this.animator.valueAt(this.now()))
    this.sessionId = sessionId
    const restored = this.registry?.read(sessionId) ?? 0
    this.animator.reset(restored)
    this.visual = null
    this.lastSerial = -1
    this.ambientSeconds = 0
    this.lastFrameTime = null
    this.requestRender()
  }

  /** Apply a serialized visual target. Targets from an older session are ignored. */
  setVisual(sessionId: string, visual: VisualTarget): void {
    if (this.destroyed) return
    if (sessionId !== this.sessionId) this.setSession(sessionId)
    if (visual.sessionId !== sessionId) return
    this.visual = visual
    this.handleVisual(visual)
  }

  private handleVisual(visual: VisualTarget): void {
    if (!this.enabled) {
      this.lastSerial = visual.serial
      return
    }
    const next = visual.ratio === null ? 0 : clamp01(visual.ratio)
    const now = this.now()
    const current = this.animator.valueAt(now)
    const distance = next - current
    const kind = visual.kind
    const compactionEnabled = this.config.compactionAnimation
    const compactionKind = kind === 'compaction' || kind === 'suspected-compaction'
    const theme = this.config.theme

    if (compactionKind && compactionEnabled) {
      const mode: RatioAnimationMode = next <= current ? kind : 'growth'
      if (mode !== 'growth' && this.animator.active) {
        const remaining = Math.abs(next - current)
        const scale = kind === 'suspected-compaction' ? 0.85 : 1
        const duration = retargetDuration(
          mode,
          Math.max(0.08, remaining),
          this.config.animationSpeed,
          this.effectiveReduceMotion,
          theme,
        ) * scale
        this.animator.retarget(next, now, duration, mode, theme)
        this.lastSerial = visual.serial
        this.requestRender()
        return
      }
      if (mode !== 'growth' && visual.serial !== this.lastSerial && Math.abs(distance) > 1e-5) {
        const duration = retargetDuration(
          mode,
          Math.abs(distance),
          this.config.animationSpeed,
          this.effectiveReduceMotion,
          theme,
        )
        this.animator.retarget(next, now, duration, mode, theme)
        this.lastSerial = visual.serial
        this.requestRender()
        return
      }
    }

    if (visual.serial === this.lastSerial) {
      this.ensureLoop()
      return
    }
    this.lastSerial = visual.serial
    if (Math.abs(distance) < 1e-5) {
      this.requestRender()
      return
    }
    const mode: RatioAnimationMode = distance > 0 ? 'growth' : 'decrease'
    const duration = retargetDuration(
      mode,
      Math.abs(distance),
      this.config.animationSpeed,
      this.effectiveReduceMotion,
      theme,
    )
    this.animator.retarget(next, now, duration, mode, theme)
    this.requestRender()
  }

  // ── Animation loop ───────────────────────────────────────────────────────────

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now()
  }

  private ambientEnabled(): boolean {
    return this.config.ambientAnimation && !this.effectiveReduceMotion
  }

  private isDocumentVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden'
  }

  private requestRender(): void {
    if (this.destroyed || !this.enabled) return
    this.pendingRender = true
    this.ensureLoop()
  }

  private ensureLoop(): void {
    if (this.destroyed || !this.enabled || !this.isDocumentVisible()) return
    const now = this.now()
    const animating = this.animator.isActiveAt(now)
    if (!animating && !this.ambientEnabled() && !this.pendingRender) return
    if (!this.scheduled) {
      this.scheduled = true
      this.rafId = requestAnimationFrame(this.onFrame)
    }
  }

  private stopLoop(): void {
    if (this.rafId !== 0) cancelAnimationFrame(this.rafId)
    this.rafId = 0
    this.scheduled = false
    this.lastFrameTime = null
  }

  private readonly onFrame = (now: number): void => {
    this.scheduled = false
    this.rafId = 0
    if (this.destroyed || !this.enabled) return
    if (!this.isDocumentVisible()) {
      this.lastFrameTime = null
      return
    }
    const wasAnimating = this.animator.isActiveAt(now)
    this.animator.valueAt(now)
    if (this.ambientEnabled() && this.lastFrameTime !== null) {
      const elapsed = Math.min(0.1, Math.max(0, (now - this.lastFrameTime) / 1000))
      this.ambientSeconds += elapsed * ambientSpeedFactor(this.config.animationSpeed)
    }
    this.lastFrameTime = now
    const fps = AMBIENT_RATES[this.config.theme][this.activity]
    const interval = wasAnimating ? 0 : 1000 / Math.max(1, fps)
    if (this.pendingRender || wasAnimating || now - this.lastDrawTime >= interval - 1) {
      this.draw()
      this.lastDrawTime = now
      this.pendingRender = false
    }
    this.onFrameUpdate?.(this.animator.displayValue, this.animator.targetValue)
    const stillAnimating = this.animator.isActiveAt(now)
    if (stillAnimating || this.ambientEnabled()) {
      this.scheduled = true
      this.rafId = requestAnimationFrame(this.onFrame)
    } else {
      // Ambient off and transition settled: zero rAF work while idle.
      this.lastFrameTime = null
    }
  }

  /** Force one synchronous draw immediately (used by deterministic screenshot capture). */
  renderNow(): void {
    if (this.destroyed || !this.enabled) return
    this.measureAndResize()
    this.draw()
    this.pendingRender = false
  }

  private draw(): void {
    if (this.width < 1 || this.height < 1) return
    const started = this.now()
    const ctx = this.ctx
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.width, this.height)
    const state: VisualState = {
      usageRatio: this.animator.targetValue,
      displayedRatio: this.animator.displayValue,
      width: this.width,
      height: this.height,
      borderRadius: this.radii,
      theme: this.config.theme,
      color: this.config.color,
      intensity: this.config.intensity,
      penetration: this.config.maxPenetration,
      textureDensity: this.config.textureDensity,
      animationSpeed: this.config.animationSpeed,
      startThreshold: this.config.startThreshold,
      responseGamma: this.config.responseGamma,
      ambientAnimation: this.config.ambientAnimation,
      compactionAnimation: this.config.compactionAnimation,
      adaptiveTheme: this.config.adaptiveTheme,
      darkMode: this.dark,
      seed: this.seed,
      reducedMotion: this.effectiveReduceMotion,
      time: this.ambientSeconds,
    }
    const metrics = this.renderer.render(ctx, state)
    const elapsed = Math.max(0, this.now() - started)
    this.drawCount += 1
    this.totalDrawMs += elapsed
    this.lastDrawMs = elapsed
    if (elapsed > this.maxDrawMs) this.maxDrawMs = elapsed
    this.lastPrimitiveCount = metrics.primitiveCount
    if (metrics.cacheRebuild) this.cacheRebuilds += 1
  }

  // ── Surface lifecycle ────────────────────────────────────────────────────────

  private attachSurface(): void {
    this.anchor = this.canvas.parentElement
    this.host = this.canvas.closest<HTMLElement>('[data-composer-card], [data-aura-card]') ?? this.anchor
    if (typeof ResizeObserver !== 'undefined' && this.host !== null) {
      this.resizeObserver = new ResizeObserver(this.onResize)
      this.resizeObserver.observe(this.host)
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    }
  }

  private readonly onResize = (): void => {
    if (this.destroyed) return
    if (this.width < 1 || this.height < 1) {
      this.measureAndResize()
      return
    }
    if (this.resizeTimer !== null) clearTimeout(this.resizeTimer)
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = null
      this.measureAndResize()
    }, 55)
  }

  private resolveContainingBlock(): HTMLElement | null {
    // DSH's SlotOutlet wraps slot entries in `<div style="display: contents">` anchors.
    // `getBoundingClientRect()` on a `display: contents` element returns all zeros (0, 0),
    // which would double-offset the canvas by `(hostRect.left, hostRect.top)`.
    // Always measure against the canvas's actual CSS containing block (`offsetParent`),
    // skipping any `display: contents` wrappers.
    const offsetParent = this.canvas.offsetParent as HTMLElement | null
    if (offsetParent !== null && typeof offsetParent.getBoundingClientRect === 'function') {
      const display = typeof getComputedStyle === 'function' ? getComputedStyle(offsetParent).display : 'block'
      if (display !== 'contents') return offsetParent
    }
    let current = this.canvas.parentElement
    while (current !== null) {
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(current) : null
      const display = style?.display ?? 'block'
      const position = style?.position ?? 'static'
      if (display !== 'contents' && position !== 'static') return current
      current = current.parentElement
    }
    return this.host
  }

  private measureAndResize(): void {
    if (this.destroyed || this.host === null || this.anchor === null) return
    const hostRect = this.host.getBoundingClientRect()
    const width = Math.max(0, hostRect.width)
    const height = Math.max(0, hostRect.height)
    if (width < 1 || height < 1) {
      this.width = 0
      this.height = 0
      return
    }
    const cb = this.resolveContainingBlock()
    const cbRect = cb !== null ? cb.getBoundingClientRect() : hostRect
    const cbLeft = cbRect.left + (cb?.clientLeft ?? 0)
    const cbTop = cbRect.top + (cb?.clientTop ?? 0)
    const nextLeft = `${hostRect.left - cbLeft}px`
    const nextTop = `${hostRect.top - cbTop}px`
    if (this.canvas.style.left !== nextLeft) this.canvas.style.left = nextLeft
    if (this.canvas.style.top !== nextTop) this.canvas.style.top = nextTop

    const style = getComputedStyle(this.host)
    const parseRadius = (value: string): number => {
      const parsed = Number.parseFloat(value)
      return Number.isFinite(parsed) ? parsed : 18
    }
    const limit = Math.min(width, height) / 2
    const radii: CornerRadii = [
      Math.min(limit, parseRadius(style.borderTopLeftRadius)),
      Math.min(limit, parseRadius(style.borderTopRightRadius)),
      Math.min(limit, parseRadius(style.borderBottomRightRadius)),
      Math.min(limit, parseRadius(style.borderBottomLeftRadius)),
    ]
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1))
    const backingWidth = Math.max(1, Math.round(width * dpr))
    const backingHeight = Math.max(1, Math.round(height * dpr))
    const changed = Math.abs(width - this.width) > 0.25
      || Math.abs(height - this.height) > 0.25
      || dpr !== this.dpr
      || radii.some((radius, index) => Math.abs(radius - this.radii[index]!) > 0.25)
    if (!changed) return
    this.width = width
    this.height = height
    this.dpr = dpr
    this.radii = radii
    if (this.canvas.width !== backingWidth) this.canvas.width = backingWidth
    if (this.canvas.height !== backingHeight) this.canvas.height = backingHeight
    this.canvas.style.width = `${width}px`
    this.canvas.style.height = `${height}px`
    this.requestRender()
  }

  private readonly onVisibilityChange = (): void => {
    if (this.destroyed) return
    if (this.isDocumentVisible()) {
      this.lastFrameTime = null
      this.pendingRender = true
      this.ensureLoop()
    } else {
      this.lastFrameTime = null
      this.stopLoop()
    }
  }

  private readonly onWindowResize = (): void => {
    this.measureAndResize()
  }

  private readonly onMotionPreference = (event: MediaQueryListEvent): void => {
    if (this.destroyed) return
    this.osReduceMotion = event.matches
    if (this.effectiveReduceMotion) this.animator.finish()
    this.pendingRender = true
    this.ensureLoop()
  }

  private persistDisplay(ratio: number): void {
    if (this.sessionId !== null && this.registry !== null) this.registry.write(this.sessionId, ratio)
  }

  private clearCanvas(): void {
    const ctx = this.ctx
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.restore()
  }

  get displayValue(): number {
    return this.animator.valueAt(this.now())
  }

  get targetValue(): number {
    return this.animator.targetValue
  }

  get rendering(): boolean {
    return this.enabled && !this.destroyed
  }

  resetPerformanceCounters(): void {
    this.drawCount = 0
    this.totalDrawMs = 0
    this.lastDrawMs = 0
    this.maxDrawMs = 0
    this.cacheRebuilds = 0
  }

  getPerformanceSnapshot(): RenderPerformanceSnapshot {
    return {
      width: Math.round(this.width),
      height: Math.round(this.height),
      dpr: this.dpr,
      theme: this.config.theme,
      lastDrawMs: Number(this.lastDrawMs.toFixed(3)),
      avgDrawMs: this.drawCount > 0 ? Number((this.totalDrawMs / this.drawCount).toFixed(3)) : 0,
      maxDrawMs: Number(this.maxDrawMs.toFixed(3)),
      drawCount: this.drawCount,
      primitiveCount: this.lastPrimitiveCount,
      cacheRebuilds: this.cacheRebuilds,
      displayedRatio: this.displayValue,
      targetRatio: this.animator.targetValue,
    }
  }

  /** Release every resource this surface owns. Safe to call more than once. */
  dispose(): void {
    if (this.destroyed) return
    this.persistDisplay(this.animator.valueAt(this.now()))
    this.destroyed = true
    this.enabled = false
    this.stopLoop()
    if (this.resizeTimer !== null) {
      clearTimeout(this.resizeTimer)
      this.resizeTimer = null
    }
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    if (this.motionQuery !== null) this.motionQuery.removeEventListener('change', this.onMotionPreference)
    this.motionQuery = null
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onWindowResize)
    }
    this.renderer.dispose()
    this.clearCanvas()
  }
}
