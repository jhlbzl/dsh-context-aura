export type ContextUnknownReason =
  | 'missing-projection'
  | 'missing-provider-usage'
  | 'missing-context-window'
  | 'invalid-pressure'
  | 'invalid-context-window'

export type ContextUsageSource = 'provider-reported' | 'dsh-projected'

export interface ContextUsageKnown {
  readonly status: 'known'
  /** Request-side tokens: provider prompt usage plus, for the projected value, DSH's heuristic surface delta. */
  readonly usedTokens: number
  readonly contextWindow: number
  /** Real, unclamped ratio. Values above 1 are preserved here and clamped only for visuals. */
  readonly usageRatio: number
  readonly source: ContextUsageSource
  /** True when the figure contains DSH's heuristic adjustment and is therefore not a pure provider reading. */
  readonly estimated: boolean
  /** Latest provider-reported prompt size (input + cache read/write, no output), if present. */
  readonly rawPressureTokens: number | null
  /** Latest DSH projected next-request prompt size (pressure + surface delta), if present. */
  readonly rawProjectedTokens: number | null
}

/**
 * Cumulative billing totals across the session log (`tokenUsage` projection).
 * Kept strictly separate from current context occupancy and never used as a ratio numerator.
 */
export interface CumulativeBillingTokens {
  readonly uncachedInputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly totalTokens: number
}

export interface ContextUsageUnknown {
  readonly status: 'unknown'
  readonly reason: ContextUnknownReason
}

export type ContextUsageReading = ContextUsageKnown | ContextUsageUnknown

/**
 * Unified, renderer-agnostic context snapshot shared between the DSH adapter,
 * diagnostics surface, and future extensions.
 */
export interface ContextSnapshot {
  readonly sessionId: string
  readonly modelId: string | null
  readonly providerId: string | null
  readonly usedContextTokens: number | null
  readonly contextWindowTokens: number | null
  readonly usageRatio: number | null
  readonly source: ContextUsageSource | 'none'
  readonly estimated: boolean
  readonly status: 'ready' | 'unknown' | 'unavailable'
  /** True when retaining the last trusted reading of this session because live projection is temporarily absent. */
  readonly stale: boolean
  readonly reason?: ContextUnknownReason
  readonly updatedAt: number
}

/**
 * User-defined visual reference threshold for a provider or `provider/model` pair.
 * Only scales the visual pressure indicator; never modifies actual model contextWindow
 * or DSH session statistics.
 */
export interface ProviderReferenceThreshold {
  readonly providerId: string
  readonly modelId: string | null
  readonly limitTokens: number
  readonly rawRule: string
}

export interface EffectiveVisualRatio {
  /** Ratio in [0, 1] sent to the visual renderer, or null if real context is unknown. */
  readonly ratio: number | null
  readonly metricMode: 'model-window' | 'custom-reference'
  readonly appliedRule: ProviderReferenceThreshold | null
}

export interface ModelIdentity {
  readonly provider: string | null
  readonly model: string | null
  readonly contextWindow: number | null
}

export const EMPTY_MODEL_IDENTITY: ModelIdentity = Object.freeze({
  provider: null,
  model: null,
  contextWindow: null,
})

export interface SessionSignalsState {
  readonly model: ModelIdentity
  /** Seq of the latest compaction/start (the official marker that starts a compaction attempt). */
  readonly compactionToken: number | null
  readonly compactionAtMs: number | null
  readonly compactionActive: boolean
  /** True only after a matching compaction/end without an error has been observed. */
  readonly compactionConfirmed: boolean
}

export const EMPTY_SESSION_SIGNALS: SessionSignalsState = Object.freeze({
  model: EMPTY_MODEL_IDENTITY,
  compactionToken: null,
  compactionAtMs: null,
  compactionActive: false,
  compactionConfirmed: false,
})

export type TransitionKind =
  | 'initial'
  | 'session-change'
  | 'growth'
  | 'decrease'
  | 'compaction'
  | 'suspected-compaction'
  | 'model-change'
  | 'source-change'
  | 'stale'
  | 'unknown'
  | 'same'

export interface ContextObservation {
  readonly sessionId: string
  readonly reading: ContextUsageReading
  /** Provider/model/window identity. Capacity or provider changes deliberately change this key. */
  readonly modelKey: string | null
  readonly compactionToken: number | null
  readonly compactionAtMs: number | null
  readonly compactionActive: boolean
  readonly compactionConfirmed: boolean
  readonly nowMs: number
}

/** The state-engine's complete instruction to the visual layer. */
export interface VisualTarget {
  readonly sessionId: string
  /** Visual ratio in [0, 1], or null for an explicitly unknown context state. */
  readonly ratio: number | null
  /** Monotonic per overlay engine; a changed serial authorizes a visual retarget. */
  readonly serial: number
  readonly kind: TransitionKind
  readonly confirmedCompaction: boolean
  /** True when the visual ratio is held from this session's last trusted observation. */
  readonly stale: boolean
  /** Signed change from the previous known reading on the same session/model. */
  readonly deltaTokens: number | null
}

/** Bounded per-session display cache. It stores no conversation content and never survives plugin unload. */
export interface DisplayRatioRegistry {
  read(sessionId: string): number | undefined
  write(sessionId: string, ratio: number): void
  delete(sessionId: string): void
  clear(): void
}
