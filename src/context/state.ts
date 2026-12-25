import { normalizeContextPressure, visualRatioOf } from './adapter.ts'
import type {
  ContextObservation,
  ContextUsageKnown,
  ContextUsageReading,
  DisplayRatioRegistry,
  TransitionKind,
  VisualTarget,
} from './types.ts'

const OFFICIAL_CONSIDER_WINDOW_MS = 15_000
const UPGRADE_WINDOW_MS = 2_000
const SUSPECTED_RATIO_DROP = 0.15
const SUSPECTED_MIN_TOKENS = 2_048
const MAX_TRACKED_SESSIONS = 48

interface SessionState {
  modelKey: string | null
  reading: ContextUsageReading
  /** Most recent trusted known reading for THIS session only (never shared across sessions). */
  lastTrusted: ContextUsageKnown | null
  lastTrustedModelKey: string | null
  stale: boolean
  consumedCompactionToken: number | null
  lastChangeAtMs: number
  lastKind: TransitionKind
  lastVisualRatio: number | null
}

function tokenDelta(previous: ContextUsageReading, next: ContextUsageReading): number | null {
  if (previous.status !== 'known' || next.status !== 'known') return null
  return next.usedTokens - previous.usedTokens
}

function isRecent(atMs: number | null, nowMs: number, windowMs: number): boolean {
  return atMs !== null && Number.isFinite(atMs) && nowMs - atMs >= -1_000 && nowMs - atMs <= windowMs
}

function isLargeDrop(previous: ContextUsageReading, next: ContextUsageReading): boolean {
  if (previous.status !== 'known' || next.status !== 'known') return false
  const ratioDrop = previous.usageRatio - next.usageRatio
  const drop = previous.usedTokens - next.usedTokens
  return ratioDrop >= SUSPECTED_RATIO_DROP
    && drop >= Math.max(SUSPECTED_MIN_TOKENS, Math.round(next.contextWindow * 0.05))
}

/**
 * Turns normalized context observations into visual targets.
 *
 * Guarantees:
 * - Strict per-session isolation (bounded LRU up to MAX_TRACKED_SESSIONS).
 * - Session switch, model/provider/capacity switch, and data-source switch are
 *   NEVER misclassified as context compaction.
 * - If live projection temporarily disappears on an active session that already had
 *   a trusted reading under the same model, the last trusted ratio is preserved and
 *   explicitly marked `stale: true` rather than falsely snapping to 0%.
 * - A session with no trusted history remains `ratio: null` (`unknown`), never 0%.
 */
export class ContextStateEngine {
  private readonly sessions = new Map<string, SessionState>()
  private currentSessionId: string | null = null
  private serial = 0
  private latest: VisualTarget | null = null

  private rememberSession(sessionId: string, state: SessionState): void {
    this.sessions.delete(sessionId)
    this.sessions.set(sessionId, state)
    while (this.sessions.size > MAX_TRACKED_SESSIONS) {
      const oldest = this.sessions.keys().next().value as string | undefined
      if (oldest === undefined || oldest === this.currentSessionId) break
      this.sessions.delete(oldest)
    }
  }

  observe(observation: ContextObservation): VisualTarget {
    const previousSession = this.currentSessionId
    const isSessionSwitch = previousSession !== observation.sessionId
    const previous = this.sessions.get(observation.sessionId)
    const rawVisual = visualRatioOf(observation.reading)
    const tokenNew = observation.compactionToken !== null
      && observation.compactionToken !== previous?.consumedCompactionToken
      && isRecent(observation.compactionAtMs, observation.nowMs, OFFICIAL_CONSIDER_WINDOW_MS)

    if (isSessionSwitch) {
      this.currentSessionId = observation.sessionId
      // When returning to a session whose live projection has not re-hydrated yet,
      // preserve THIS session's own last trusted reading marked stale (never another session's!).
      const canReuseOwnTrusted = observation.reading.status === 'unknown'
        && previous?.lastTrusted !== null
        && previous !== undefined
        && (observation.modelKey === null || observation.modelKey === previous.lastTrustedModelKey)

      const effectiveRatio = rawVisual !== null
        ? rawVisual
        : canReuseOwnTrusted
          ? visualRatioOf(previous!.lastTrusted!)
          : null
      const stale = canReuseOwnTrusted
      const lastTrusted = observation.reading.status === 'known'
        ? observation.reading
        : (previous?.lastTrusted ?? null)
      const lastTrustedModelKey = observation.reading.status === 'known'
        ? observation.modelKey
        : (previous?.lastTrustedModelKey ?? null)

      const baseline: SessionState = {
        modelKey: observation.modelKey,
        reading: observation.reading,
        lastTrusted,
        lastTrustedModelKey,
        stale,
        consumedCompactionToken: observation.compactionToken,
        lastChangeAtMs: observation.nowMs,
        lastKind: previous === undefined ? 'initial' : 'session-change',
        lastVisualRatio: effectiveRatio,
      }
      this.rememberSession(observation.sessionId, baseline)
      return this.emit({
        sessionId: observation.sessionId,
        ratio: effectiveRatio,
        kind: baseline.lastKind,
        confirmedCompaction: false,
        stale,
        deltaTokens: null,
      })
    }

    const state = previous
    if (state === undefined) {
      const initial: SessionState = {
        modelKey: observation.modelKey,
        reading: observation.reading,
        lastTrusted: observation.reading.status === 'known' ? observation.reading : null,
        lastTrustedModelKey: observation.reading.status === 'known' ? observation.modelKey : null,
        stale: false,
        consumedCompactionToken: observation.compactionToken,
        lastChangeAtMs: observation.nowMs,
        lastKind: 'initial',
        lastVisualRatio: rawVisual,
      }
      this.rememberSession(observation.sessionId, initial)
      return this.emit({
        sessionId: observation.sessionId,
        ratio: rawVisual,
        kind: 'initial',
        confirmedCompaction: false,
        stale: false,
        deltaTokens: null,
      })
    }

    const prevReading = state.reading
    const nextReading = observation.reading
    const prevVisual = state.lastVisualRatio
    const modelChanged = state.modelKey !== observation.modelKey
    const sourceChanged = prevReading.status === 'known'
      && nextReading.status === 'known'
      && prevReading.source !== nextReading.source

    // Transient unavailable projection on the SAME session & model: retain last trusted
    // reading visually and mark stale rather than collapsing to 0% or flickering blank.
    const retainStale = !modelChanged
      && nextReading.status === 'unknown'
      && nextReading.reason === 'missing-projection'
      && state.lastTrusted !== null
      && state.lastTrustedModelKey === state.modelKey

    const effectiveRatio = rawVisual !== null
      ? rawVisual
      : retainStale
        ? visualRatioOf(state.lastTrusted!)
        : null
    const stale = retainStale

    const ratioChanged = effectiveRatio !== prevVisual || (effectiveRatio === null) !== (prevVisual === null)
    const staleChanged = state.stale !== stale
    const delta = tokenDelta(prevReading, nextReading)

    // Late official compaction confirmation within UPGRADE_WINDOW_MS upgrades a recent drop.
    if (tokenNew && !ratioChanged && !modelChanged && !sourceChanged
      && (state.lastKind === 'decrease' || state.lastKind === 'suspected-compaction')
      && observation.nowMs - state.lastChangeAtMs <= UPGRADE_WINDOW_MS) {
      const upgraded: SessionState = {
        ...state,
        consumedCompactionToken: observation.compactionToken,
        lastKind: 'compaction',
      }
      this.rememberSession(observation.sessionId, upgraded)
      return this.emit({
        sessionId: observation.sessionId,
        ratio: effectiveRatio,
        kind: 'compaction',
        confirmedCompaction: observation.compactionConfirmed,
        stale,
        deltaTokens: delta,
      })
    }

    if (!ratioChanged && !modelChanged && !sourceChanged && !staleChanged) {
      this.latest = {
        sessionId: observation.sessionId,
        ratio: effectiveRatio,
        serial: this.latest?.serial ?? 0,
        kind: 'same',
        confirmedCompaction: false,
        stale,
        deltaTokens: delta,
      }
      return this.latest
    }

    let kind: TransitionKind
    let confirmed = false
    let consumedToken = state.consumedCompactionToken

    if (modelChanged) {
      kind = 'model-change'
      consumedToken = observation.compactionToken ?? consumedToken
    } else if (stale) {
      kind = 'stale'
    } else if (nextReading.status === 'unknown') {
      kind = 'unknown'
    } else if (sourceChanged) {
      // A change in data source (e.g. provider-reported <-> dsh-projected) updates smoothly
      // without being misclassified as compaction.
      kind = 'source-change'
    } else if (prevReading.status === 'unknown') {
      kind = effectiveRatio !== null && effectiveRatio > (prevVisual ?? 0) ? 'growth' : 'decrease'
    } else if (effectiveRatio !== null && prevVisual !== null && nextReading.usageRatio > prevReading.usageRatio + 1e-12) {
      kind = 'growth'
    } else if (effectiveRatio !== null && prevVisual !== null && nextReading.usageRatio < prevReading.usageRatio - 1e-12) {
      if (tokenNew) {
        kind = 'compaction'
        confirmed = observation.compactionConfirmed
        consumedToken = observation.compactionToken
      } else if (isLargeDrop(prevReading, nextReading)) {
        kind = 'suspected-compaction'
      } else {
        kind = 'decrease'
      }
    } else {
      kind = 'same'
    }

    const transitioned = kind !== 'same' || staleChanged
    const nextState: SessionState = {
      modelKey: observation.modelKey,
      reading: nextReading,
      lastTrusted: nextReading.status === 'known'
        ? nextReading
        : (modelChanged ? null : state.lastTrusted),
      lastTrustedModelKey: nextReading.status === 'known'
        ? observation.modelKey
        : (modelChanged ? null : state.lastTrustedModelKey),
      stale,
      consumedCompactionToken: consumedToken,
      lastChangeAtMs: transitioned ? observation.nowMs : state.lastChangeAtMs,
      lastKind: transitioned ? kind : state.lastKind,
      lastVisualRatio: effectiveRatio,
    }
    this.rememberSession(observation.sessionId, nextState)

    if (!transitioned) {
      this.latest = {
        sessionId: observation.sessionId,
        ratio: effectiveRatio,
        serial: this.latest?.serial ?? 0,
        kind: 'same',
        confirmedCompaction: false,
        stale,
        deltaTokens: delta,
      }
      return this.latest
    }
    return this.emit({
      sessionId: observation.sessionId,
      ratio: effectiveRatio,
      kind,
      confirmedCompaction: confirmed,
      stale,
      deltaTokens: delta,
    })
  }

  private emit(target: Omit<VisualTarget, 'serial'>): VisualTarget {
    const visual: VisualTarget = { ...target, serial: ++this.serial }
    this.latest = visual
    return visual
  }

  /** Discard every session record and visual serial. */
  reset(): void {
    this.sessions.clear()
    this.currentSessionId = null
    this.latest = null
    this.serial = 0
  }

  get trackedSessionCount(): number {
    return this.sessions.size
  }
}

/** Bounded LRU cache for the last displayed ratio of recently visited sessions. */
export class BoundedDisplayRegistry implements DisplayRatioRegistry {
  private readonly values = new Map<string, number>()
  private readonly capacity: number

  constructor(capacity = 24) {
    this.capacity = capacity
  }

  read(sessionId: string): number | undefined {
    const value = this.values.get(sessionId)
    if (value === undefined) return undefined
    this.values.delete(sessionId)
    this.values.set(sessionId, value)
    return value
  }

  write(sessionId: string, ratio: number): void {
    if (!Number.isFinite(ratio)) return
    const value = Math.min(1, Math.max(0, ratio))
    this.values.delete(sessionId)
    this.values.set(sessionId, value)
    while (this.values.size > this.capacity) {
      const oldest = this.values.keys().next().value as string | undefined
      if (oldest === undefined) break
      this.values.delete(oldest)
    }
  }

  delete(sessionId: string): void {
    this.values.delete(sessionId)
  }

  clear(): void {
    this.values.clear()
  }

  get size(): number {
    return this.values.size
  }

  peek(sessionId: string): number | undefined {
    return this.values.get(sessionId)
  }

  static normalize(reading: ContextUsageReading): ContextUsageReading {
    return normalizeContextPressure(reading)
  }
}
