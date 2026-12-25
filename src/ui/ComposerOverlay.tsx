import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { AuraConfig } from '../config/defaults.ts'
import {
  modelIdentityKey,
  normalizeContextPressure,
  normalizeTokenUsage,
  parseCustomThresholds,
  resolveEffectiveVisualRatio,
} from '../context/adapter.ts'
import { ContextStateEngine } from '../context/state.ts'
import type { ContextObservation, DisplayRatioRegistry, VisualTarget } from '../context/types.ts'
import type { SessionSnapshotLike, SessionsService, ThemeSnapshotLike } from '../client-types.ts'
import { AuraDebugStore, buildTelemetryFromSession } from '../debug/debugStore.ts'
import { AuraCanvas } from './AuraCanvas.tsx'
import { useSessionSignals } from './useSessionSignals.ts'

export interface ComposerOverlayProps {
  readonly sessionId: string
  readonly useProjection: (key: string) => unknown
  readonly useSession: <Selected>(selector: (snapshot: SessionSnapshotLike) => Selected) => Selected
  readonly useTheme: <Selected>(selector: (snapshot: ThemeSnapshotLike) => Selected) => Selected
  readonly useAuraConfig: <Selected>(selector: (config: AuraConfig) => Selected) => Selected
  readonly sessions: SessionsService
  readonly registry: DisplayRatioRegistry
  readonly debugStore?: AuraDebugStore
}

const EMPTY_VISUAL: VisualTarget = Object.freeze({
  sessionId: '',
  ratio: null,
  serial: 0,
  kind: 'initial',
  confirmedCompaction: false,
  stale: false,
  deltaTokens: null,
})

const FALLBACK_DEBUG_STORE = new AuraDebugStore()

function formatCompactTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`
  return String(value)
}

/**
 * Production DSH composer overlay (v0.4.0).
 * Reads DSH's official `contextPressure` projection and durable metadata events from
 * the active Session. Never inspects conversation text, attachments, or credentials.
 */
export function ComposerOverlay(props: ComposerOverlayProps) {
  const { sessionId, useProjection, useSession, useTheme, useAuraConfig, sessions, registry, debugStore } = props
  const store = debugStore ?? FALLBACK_DEBUG_STORE
  const config = useAuraConfig(resolved => resolved)
  const dark = useTheme(snapshot => snapshot?.active?.colorScheme === 'dark')
  const running = useSession(snapshot => Boolean(snapshot?.running))
  const pressure = useProjection('contextPressure')
  const rawTokenUsage = useProjection('tokenUsage')
  const reading = useMemo(() => normalizeContextPressure(pressure), [pressure])
  const tokenUsage = useMemo(() => normalizeTokenUsage(rawTokenUsage), [rawTokenUsage])
  const signals = useSessionSignals(sessions, sessionId)
  const debugSnapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const stateEngineRef = useRef<ContextStateEngine | null>(null)
  if (stateEngineRef.current === null) stateEngineRef.current = new ContextStateEngine()
  const [visual, setVisual] = useState<VisualTarget>(EMPTY_VISUAL)
  const [compactionToast, setCompactionToast] = useState<string | null>(null)

  const parsedThresholds = useMemo(
    () => parseCustomThresholds(config.customThresholds),
    [config.customThresholds],
  )
  const effectiveMetric = useMemo(
    () => resolveEffectiveVisualRatio(reading, signals.model, config.customThresholdsEnabled, parsedThresholds.rules),
    [reading, signals.model, config.customThresholdsEnabled, parsedThresholds.rules],
  )

  const observation = useMemo<ContextObservation>(() => ({
    sessionId,
    reading,
    modelKey: modelIdentityKey(signals.model, reading),
    compactionToken: signals.compactionToken,
    compactionAtMs: signals.compactionAtMs,
    compactionActive: signals.compactionActive,
    compactionConfirmed: signals.compactionConfirmed,
    nowMs: 0,
  }), [sessionId, reading, signals])

  useEffect(() => {
    const next = stateEngineRef.current?.observe({ ...observation, nowMs: Date.now() })
    if (next === undefined) return
    setVisual(previous =>
      previous.serial === next.serial
      && previous.sessionId === next.sessionId
      && previous.stale === next.stale
        ? previous
        : next,
    )
    // Only show a brief, non-intrusive compaction confirmation when DSH explicitly
    // confirmed compaction and the user opted into the context badge.
    if (next.confirmedCompaction && next.deltaTokens !== null && next.deltaTokens < 0 && reading.status === 'known') {
      const before = Math.max(0, reading.usedTokens - next.deltaTokens)
      setCompactionToast(`${formatCompactTokens(before)} → ${formatCompactTokens(reading.usedTokens)}`)
    }
  }, [observation, reading])

  useEffect(() => {
    if (compactionToast === null) return undefined
    const timer = setTimeout(() => { setCompactionToast(null) }, 4_500)
    return () => { clearTimeout(timer) }
  }, [compactionToast])

  useEffect(() => {
    setCompactionToast(null)
  }, [sessionId])

  useEffect(() => {
    if (debugStore === undefined) return
    debugStore.publishTelemetry(buildTelemetryFromSession({
      sessionId,
      reading,
      tokenUsage,
      signals,
      running,
      visual,
      theme: config.theme,
      overlayMounted: true,
      metricMode: effectiveMetric.metricMode,
      customThresholdTokens: effectiveMetric.appliedRule?.limitTokens ?? null,
    }))
  }, [
    debugStore,
    sessionId,
    reading,
    tokenUsage,
    signals,
    running,
    visual,
    config.theme,
    effectiveMetric,
  ])

  useEffect(() => {
    if (debugStore === undefined) return undefined
    return () => {
      debugStore.clearTelemetryForSession(sessionId)
    }
  }, [debugStore, sessionId])

  const handleDisplayedRatioChange = useCallback((displayedRatio: number) => {
    if (debugStore === undefined) return
    debugStore.updateDisplayedRatio(sessionId, displayedRatio)
  }, [debugStore, sessionId])

  const simulated = debugSnapshot.simulation.mode === 'simulated'
  const effectiveSessionId = simulated ? `__simulated__:${sessionId}` : sessionId
  const scaledVisual = useMemo<VisualTarget>(() => {
    if (simulated) {
      return AuraDebugStore.visualTargetForSimulation(effectiveSessionId, debugSnapshot.simulation)
    }
    if (effectiveMetric.metricMode === 'custom-reference' && effectiveMetric.ratio !== null && visual.ratio !== null) {
      return { ...visual, ratio: effectiveMetric.ratio }
    }
    return visual
  }, [simulated, effectiveSessionId, debugSnapshot.simulation, visual, effectiveMetric])

  const badgeText = useMemo(() => {
    if (!config.enabled || !config.showContextBadge) return null
    if (simulated) return `SIM ${debugSnapshot.simulation.percent}%`
    if (compactionToast !== null) return `已压缩 ${compactionToast}`
    if (scaledVisual.ratio === null) return null
    const pct = Math.round(scaledVisual.ratio * 100)
    if (effectiveMetric.metricMode === 'custom-reference') return `${pct}% · Ref`
    return `${pct}%`
  }, [
    config.enabled,
    config.showContextBadge,
    simulated,
    debugSnapshot.simulation.percent,
    compactionToast,
    scaledVisual.ratio,
    effectiveMetric.metricMode,
  ])

  return (
    <>
      <AuraCanvas
        sessionId={effectiveSessionId}
        visual={scaledVisual}
        config={config}
        dark={dark}
        activity={simulated ? 'preview' : running ? 'running' : 'idle'}
        registry={simulated ? null : registry}
        onDisplayedRatioChange={simulated ? undefined : handleDisplayedRatioChange}
      />
      {badgeText !== null && (
        <span className="dsh-aura-context-badge" aria-hidden="true">
          {badgeText}
        </span>
      )}
    </>
  )
}
