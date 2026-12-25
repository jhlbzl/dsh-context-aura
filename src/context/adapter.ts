import {
  EMPTY_MODEL_IDENTITY,
  type ContextSnapshot,
  type ContextUsageKnown,
  type ContextUsageReading,
  type ContextUsageSource,
  type CumulativeBillingTokens,
  type EffectiveVisualRatio,
  type ModelIdentity,
  type ProviderReferenceThreshold,
} from './types.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSafeTokenValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isSafeWindow(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function known(
  usedTokens: number,
  contextWindow: number,
  source: ContextUsageSource,
  rawPressureTokens: number | null,
  rawProjectedTokens: number | null,
): ContextUsageKnown {
  return {
    status: 'known',
    usedTokens,
    contextWindow,
    usageRatio: usedTokens / contextWindow,
    source,
    estimated: source === 'dsh-projected',
    rawPressureTokens,
    rawProjectedTokens,
  }
}

/**
 * Normalize DSH's `contextPressure` session projection.
 *
 * The numerator follows the official conversation UI's rule:
 * `projectedTokens ?? pressureTokens`. `pressureTokens` is the latest provider prompt
 * usage (input + cache traffic, no output); `projectedTokens` adds DSH's heuristic
 * surface delta since that sample. `tokenUsage` is billing history and is deliberately
 * never accepted here as a numerator.
 */
export function normalizeContextPressure(pressure: unknown): ContextUsageReading {
  if (!isRecord(pressure)) return { status: 'unknown', reason: 'missing-projection' }

  const contextWindow = pressure.contextWindow
  if (contextWindow === undefined) return { status: 'unknown', reason: 'missing-context-window' }
  if (!isSafeWindow(contextWindow)) return { status: 'unknown', reason: 'invalid-context-window' }

  const projected = pressure.projectedTokens
  const provider = pressure.pressureTokens
  const rawProjected = isSafeTokenValue(projected) ? projected : null
  const rawPressure = isSafeTokenValue(provider) ? provider : null
  if (rawProjected !== null) return known(rawProjected, contextWindow, 'dsh-projected', rawPressure, rawProjected)
  if (rawPressure !== null) return known(rawPressure, contextWindow, 'provider-reported', rawPressure, null)
  if (projected === undefined && provider === undefined) {
    return { status: 'unknown', reason: 'missing-provider-usage' }
  }
  return { status: 'unknown', reason: 'invalid-pressure' }
}

/**
 * Normalize DSH's cumulative `tokenUsage` session projection for diagnostic comparison only.
 * Never used as current context occupancy.
 */
export function normalizeTokenUsage(usage: unknown): CumulativeBillingTokens | null {
  if (!isRecord(usage)) return null
  const uncachedInputTokens = usage.uncachedInputTokens
  const outputTokens = usage.outputTokens
  const cacheReadTokens = usage.cacheReadTokens
  const cacheWriteTokens = usage.cacheWriteTokens
  if (
    !isSafeTokenValue(uncachedInputTokens)
    || !isSafeTokenValue(outputTokens)
    || !isSafeTokenValue(cacheReadTokens)
    || !isSafeTokenValue(cacheWriteTokens)
  ) {
    return null
  }
  return {
    uncachedInputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    totalTokens: uncachedInputTokens + outputTokens + cacheReadTokens + cacheWriteTokens,
  }
}

/** Visual inputs are clamped; the adapter's reading remains raw for statistics and tests. */
export function visualRatioOf(reading: ContextUsageReading): number | null {
  if (reading.status === 'unknown') return null
  return Math.min(1, Math.max(0, reading.usageRatio))
}

export function modelIdentityOf(input: {
  provider?: unknown
  model?: unknown
  contextWindow?: unknown
}): ModelIdentity {
  const provider = typeof input.provider === 'string' && input.provider !== '' ? input.provider : null
  const model = typeof input.model === 'string' && input.model !== '' ? input.model : null
  const contextWindow = isSafeWindow(input.contextWindow) ? input.contextWindow : null
  if (provider === null && model === null && contextWindow === null) return EMPTY_MODEL_IDENTITY
  return { provider, model, contextWindow }
}

/**
 * Identity used only to notice a model/capacity switch. The projection's window is
 * the fallback when no request/context event is in the loaded history page.
 */
export function modelIdentityKey(model: ModelIdentity, reading: ContextUsageReading): string | null {
  const window = model.contextWindow ?? (reading.status === 'known' ? reading.contextWindow : null)
  if (model.provider === null && model.model === null && window === null) return null
  return `${model.provider ?? 'unknown'}/${model.model ?? 'unknown'}@${window ?? 'unknown'}`
}

/**
 * Parse human-readable per-provider / per-model visual reference threshold rules.
 *
 * Accepted line syntax (one per line, `#` comments ignored):
 *   workbuddy = 25000
 *   workbuddy/claude-sonnet = 32000
 *   deepseek/deepseek-reasoner = 64000
 *
 * Returns valid parsed rules plus any syntax error lines for immediate UI feedback.
 */
export function parseCustomThresholds(text: string): {
  readonly rules: readonly ProviderReferenceThreshold[]
  readonly errors: readonly string[]
} {
  const rules: ProviderReferenceThreshold[] = []
  const errors: string[] = []
  if (!text || text.trim() === '') return { rules, errors }

  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]!.trim()
    if (rawLine === '' || rawLine.startsWith('#')) continue
    const eq = rawLine.indexOf('=')
    if (eq <= 0) {
      errors.push(`第 ${i + 1} 行格式无效（示例: workbuddy=25000）`)
      continue
    }
    const target = rawLine.slice(0, eq).trim().toLowerCase()
    const numStr = rawLine.slice(eq + 1).trim().replace(/[_,]/g, '')
    const parsedNum = Number(numStr)
    if (!Number.isSafeInteger(parsedNum) || parsedNum < 1_000 || parsedNum > 10_000_000) {
      errors.push(`第 ${i + 1} 行 Token 阈值需为 1,000 ~ 10,000,000 的整数`)
      continue
    }
    const slash = target.indexOf('/')
    let providerId = target
    let modelId: string | null = null
    if (slash >= 0) {
      providerId = target.slice(0, slash).trim()
      const m = target.slice(slash + 1).trim()
      modelId = m === '' || m === '*' ? null : m
    }
    if (providerId === '') {
      errors.push(`第 ${i + 1} 行缺少供应商标识`)
      continue
    }
    rules.push({
      providerId,
      modelId,
      limitTokens: parsedNum,
      rawRule: rawLine,
    })
  }
  return { rules, errors }
}

/**
 * Resolve the effective visual pressure ratio.
 *
 * - Default (`enabled = false` or no matching rule): uses real `reading.usageRatio`
 *   (model window mode).
 * - Custom reference mode (`enabled = true` and matching rule): exact `provider/model`
 *   match takes priority over provider-wide `provider` match. Never alters actual
 *   `reading.contextWindow` or `reading.usageRatio`.
 */
export function resolveEffectiveVisualRatio(
  reading: ContextUsageReading,
  model: ModelIdentity,
  customEnabled: boolean,
  rules: readonly ProviderReferenceThreshold[],
): EffectiveVisualRatio {
  if (reading.status !== 'known') {
    return { ratio: null, metricMode: 'model-window', appliedRule: null }
  }
  if (!customEnabled || rules.length === 0 || model.provider === null) {
    return {
      ratio: Math.min(1, Math.max(0, reading.usageRatio)),
      metricMode: 'model-window',
      appliedRule: null,
    }
  }
  const prov = model.provider.toLowerCase()
  const mod = model.model?.toLowerCase() ?? null

  let exactMatch: ProviderReferenceThreshold | null = null
  let providerMatch: ProviderReferenceThreshold | null = null
  for (const rule of rules) {
    if (rule.providerId !== prov) continue
    if (rule.modelId !== null && mod !== null && rule.modelId === mod) {
      exactMatch = rule
    } else if (rule.modelId === null) {
      providerMatch = rule
    }
  }
  const chosen = exactMatch ?? providerMatch
  if (chosen === null) {
    return {
      ratio: Math.min(1, Math.max(0, reading.usageRatio)),
      metricMode: 'model-window',
      appliedRule: null,
    }
  }
  return {
    ratio: Math.min(1, Math.max(0, reading.usedTokens / chosen.limitTokens)),
    metricMode: 'custom-reference',
    appliedRule: chosen,
  }
}

/**
 * Produce a standardized ContextSnapshot from the normalized DSH projection and
 * durable session metadata. Never fabricates 0% for unknown readings.
 */
export function buildContextSnapshot(input: {
  readonly sessionId: string
  readonly reading: ContextUsageReading
  readonly model: ModelIdentity
  readonly stale?: boolean
  readonly updatedAt?: number
}): ContextSnapshot {
  const updatedAt = input.updatedAt ?? Date.now()
  if (input.reading.status === 'known') {
    return {
      sessionId: input.sessionId,
      modelId: input.model.model,
      providerId: input.model.provider,
      usedContextTokens: input.reading.usedTokens,
      contextWindowTokens: input.reading.contextWindow,
      usageRatio: input.reading.usageRatio,
      source: input.reading.source,
      estimated: input.reading.estimated,
      status: 'ready',
      stale: Boolean(input.stale),
      updatedAt,
    }
  }
  return {
    sessionId: input.sessionId,
    modelId: input.model.model,
    providerId: input.model.provider,
    usedContextTokens: null,
    contextWindowTokens: input.model.contextWindow,
    usageRatio: null,
    source: 'none',
    estimated: false,
    status: input.reading.reason === 'missing-projection' ? 'unavailable' : 'unknown',
    stale: Boolean(input.stale),
    reason: input.reading.reason,
    updatedAt,
  }
}
