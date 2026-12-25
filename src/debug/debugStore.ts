import type { AuraThemeId } from '../config/defaults.ts'
import {
  EMPTY_MODEL_IDENTITY,
  type ContextUsageReading,
  type CumulativeBillingTokens,
  type ModelIdentity,
  type SessionSignalsState,
  type TransitionKind,
  type VisualTarget,
} from '../context/types.ts'

export type DebugOverlayMode = 'real' | 'simulated'

/**
 * Read-only metadata snapshot reported by the active composer overlay.
 * Contains no conversation text, attachments, or credentials.
 */
export interface LiveSessionTelemetry {
  readonly sessionId: string
  readonly reading: ContextUsageReading
  readonly tokenUsage: CumulativeBillingTokens | null
  readonly model: ModelIdentity
  readonly compactionActive: boolean
  readonly compactionConfirmed: boolean
  readonly compactionToken: number | null
  readonly compactionAtMs: number | null
  readonly running: boolean
  readonly visual: VisualTarget
  readonly theme: AuraThemeId
  readonly displayedRatio: number
  readonly overlayMounted: boolean
  readonly stale: boolean
  readonly metricMode: 'model-window' | 'custom-reference'
  readonly customThresholdTokens: number | null
  readonly updatedAtMs: number
}

export interface SimulationState {
  readonly mode: DebugOverlayMode
  readonly percent: number
  readonly kind: TransitionKind
  readonly serial: number
}

export interface DebugStoreSnapshot {
  readonly activeSessionId: string | null
  readonly telemetry: LiveSessionTelemetry | null
  readonly simulation: SimulationState
}

const INITIAL_SIMULATION: SimulationState = Object.freeze({
  mode: 'real',
  percent: 0,
  kind: 'initial',
  serial: 0,
})

const INITIAL_SNAPSHOT: DebugStoreSnapshot = Object.freeze({
  activeSessionId: null,
  telemetry: null,
  simulation: INITIAL_SIMULATION,
})

export const SIMULATION_PRESETS = [0, 25, 50, 75, 100] as const

/**
 * In-memory diagnostic and simulation bridge between the active composer overlay
 * and the plugin diagnostics panel.
 *
 * Isolation guarantee:
 * - Real session telemetry is stored separately from simulation state.
 * - Toggling simulation mode or moving the simulated slider never mutates real
 *   session readings, ContextStateEngine state, or DSH projections.
 * - Cleared completely when the plugin unloads.
 */
export class AuraDebugStore {
  private readonly listeners = new Set<() => void>()
  private snapshot: DebugStoreSnapshot = INITIAL_SNAPSHOT
  private dropTimer: ReturnType<typeof setTimeout> | null = null

  getSnapshot = (): DebugStoreSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  publishTelemetry(telemetry: LiveSessionTelemetry): void {
    const prev = this.snapshot.telemetry
    if (
      prev !== null
      && prev.sessionId === telemetry.sessionId
      && prev.running === telemetry.running
      && prev.theme === telemetry.theme
      && prev.overlayMounted === telemetry.overlayMounted
      && prev.stale === telemetry.stale
      && prev.metricMode === telemetry.metricMode
      && prev.customThresholdTokens === telemetry.customThresholdTokens
      && Math.abs(prev.displayedRatio - telemetry.displayedRatio) < 0.002
      && prev.visual.serial === telemetry.visual.serial
      && prev.visual.ratio === telemetry.visual.ratio
      && prev.compactionActive === telemetry.compactionActive
      && prev.compactionConfirmed === telemetry.compactionConfirmed
      && prev.compactionToken === telemetry.compactionToken
      && prev.model.provider === telemetry.model.provider
      && prev.model.model === telemetry.model.model
      && prev.model.contextWindow === telemetry.model.contextWindow
      && sameReading(prev.reading, telemetry.reading)
      && sameBilling(prev.tokenUsage, telemetry.tokenUsage)
    ) {
      return
    }
    this.snapshot = {
      ...this.snapshot,
      activeSessionId: telemetry.sessionId,
      telemetry,
    }
    this.emit()
  }

  updateDisplayedRatio(sessionId: string, displayedRatio: number): void {
    const prev = this.snapshot.telemetry
    if (prev === null || prev.sessionId !== sessionId) return
    if (Math.abs(prev.displayedRatio - displayedRatio) < 0.003) return
    this.snapshot = {
      ...this.snapshot,
      telemetry: {
        ...prev,
        displayedRatio,
      },
    }
    this.emit()
  }

  clearTelemetryForSession(sessionId: string): void {
    if (this.snapshot.activeSessionId !== sessionId) return
    this.snapshot = {
      ...this.snapshot,
      activeSessionId: null,
      telemetry: null,
    }
    this.emit()
  }

  setMode(mode: DebugOverlayMode): void {
    this.cancelScheduledDrop()
    if (this.snapshot.simulation.mode === mode) return
    this.snapshot = {
      ...this.snapshot,
      simulation: {
        ...this.snapshot.simulation,
        mode,
        kind: mode === 'simulated' ? 'initial' : this.snapshot.simulation.kind,
        serial: this.snapshot.simulation.serial + 1,
      },
    }
    this.emit()
  }

  setSimulatedPercent(percent: number, forcedKind?: TransitionKind): void {
    this.cancelScheduledDrop()
    const clamped = Math.max(0, Math.min(100, Math.round(percent)))
    const prev = this.snapshot.simulation
    const kind: TransitionKind = forcedKind
      ?? (clamped > prev.percent ? 'growth' : clamped < prev.percent ? 'decrease' : 'same')
    if (prev.mode === 'simulated' && prev.percent === clamped && forcedKind === undefined) return
    this.snapshot = {
      ...this.snapshot,
      simulation: {
        mode: 'simulated',
        percent: clamped,
        kind,
        serial: prev.serial + 1,
      },
    }
    this.emit()
  }

  simulateCompactionDrop(fromPercent = 85, toPercent = 25, delayMs = 350): void {
    this.cancelScheduledDrop()
    const start = Math.max(0, Math.min(100, Math.round(fromPercent)))
    const end = Math.max(0, Math.min(100, Math.round(toPercent)))
    const prev = this.snapshot.simulation
    if (prev.mode === 'simulated' && prev.percent >= start) {
      this.setSimulatedPercent(end, 'compaction')
      return
    }
    this.setSimulatedPercent(start, 'growth')
    if (delayMs <= 0) {
      this.setSimulatedPercent(end, 'compaction')
      return
    }
    this.dropTimer = setTimeout(() => {
      this.dropTimer = null
      this.setSimulatedPercent(end, 'compaction')
    }, delayMs)
  }

  /**
   * Build an isolated VisualTarget for simulation mode without touching real session state.
   */
  static visualTargetForSimulation(sessionId: string, simulation: SimulationState): VisualTarget {
    return {
      sessionId,
      ratio: Math.max(0, Math.min(1, simulation.percent / 100)),
      serial: simulation.serial,
      kind: simulation.kind,
      confirmedCompaction: simulation.kind === 'compaction',
      stale: false,
      deltaTokens: null,
    }
  }

  reset(): void {
    this.cancelScheduledDrop()
    this.snapshot = INITIAL_SNAPSHOT
    this.emit()
  }

  private cancelScheduledDrop(): void {
    if (this.dropTimer !== null) {
      clearTimeout(this.dropTimer)
      this.dropTimer = null
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}

export function buildTelemetryFromSession(input: {
  readonly sessionId: string
  readonly reading: ContextUsageReading
  readonly tokenUsage: CumulativeBillingTokens | null
  readonly signals: SessionSignalsState
  readonly running: boolean
  readonly visual: VisualTarget
  readonly theme?: AuraThemeId
  readonly displayedRatio?: number
  readonly overlayMounted?: boolean
  readonly metricMode?: 'model-window' | 'custom-reference'
  readonly customThresholdTokens?: number | null
  readonly nowMs?: number
}): LiveSessionTelemetry {
  const model: ModelIdentity = input.signals.model.provider === null
    && input.signals.model.model === null
    && input.signals.model.contextWindow === null
    ? EMPTY_MODEL_IDENTITY
    : input.signals.model
  return {
    sessionId: input.sessionId,
    reading: input.reading,
    tokenUsage: input.tokenUsage,
    model,
    compactionActive: input.signals.compactionActive,
    compactionConfirmed: input.signals.compactionConfirmed,
    compactionToken: input.signals.compactionToken,
    compactionAtMs: input.signals.compactionAtMs,
    running: input.running,
    visual: input.visual,
    theme: input.theme ?? 'ink',
    displayedRatio: input.displayedRatio ?? (input.visual.ratio ?? 0),
    overlayMounted: input.overlayMounted ?? true,
    stale: input.visual.stale,
    metricMode: input.metricMode ?? 'model-window',
    customThresholdTokens: input.customThresholdTokens ?? null,
    updatedAtMs: input.nowMs ?? Date.now(),
  }
}

function sameReading(a: ContextUsageReading, b: ContextUsageReading): boolean {
  if (a.status !== b.status) return false
  if (a.status === 'unknown' && b.status === 'unknown') return a.reason === b.reason
  if (a.status === 'known' && b.status === 'known') {
    return a.usedTokens === b.usedTokens
      && a.contextWindow === b.contextWindow
      && a.source === b.source
      && a.estimated === b.estimated
      && a.rawPressureTokens === b.rawPressureTokens
      && a.rawProjectedTokens === b.rawProjectedTokens
  }
  return false
}

function sameBilling(a: CumulativeBillingTokens | null, b: CumulativeBillingTokens | null): boolean {
  if (a === b) return true
  if (a === null || b === null) return false
  return a.uncachedInputTokens === b.uncachedInputTokens
    && a.outputTokens === b.outputTokens
    && a.cacheReadTokens === b.cacheReadTokens
    && a.cacheWriteTokens === b.cacheWriteTokens
}
