import { modelIdentityOf } from './adapter.ts'
import {
  EMPTY_SESSION_SIGNALS,
  type ModelIdentity,
  type SessionSignalsState,
} from './types.ts'

type UnknownRecord = Record<string, unknown>

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null ? value as UnknownRecord : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

function finiteTime(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function modelFromEvent(type: string, data: UnknownRecord): ModelIdentity | null {
  if (type === 'request/context') {
    return modelIdentityOf({ provider: data.provider, model: data.model, contextWindow: data.contextWindow })
  }
  if (type === 'request/header') {
    const header = asRecord(data.header)
    const config = asRecord(header?.config)
    if (config === null) return null
    return modelIdentityOf({ provider: config.provider, model: config.model })
  }
  return null
}

function mergeModel(previous: ModelIdentity, next: ModelIdentity): ModelIdentity {
  const provider = next.provider ?? previous.provider
  const model = next.model ?? previous.model
  const contextWindow = next.contextWindow ?? previous.contextWindow
  if (provider === previous.provider && model === previous.model && contextWindow === previous.contextWindow) {
    return previous
  }
  return { provider, model, contextWindow }
}

function eventEntry(entry: unknown): UnknownRecord | null {
  const raw = asRecord(entry)
  if (raw?.type !== 'event') return null
  return asRecord(raw.event)
}

/**
 * Pure fold over durable event-window entries. It reads only metadata events:
 * request route/capacity and compaction lifecycle. No message content is inspected.
 */
export function foldSignalEntries(
  previous: SessionSignalsState,
  entries: readonly unknown[],
  nowMs: number = Date.now(),
): SessionSignalsState {
  let model = previous.model
  let compactionToken = previous.compactionToken
  let compactionAtMs = previous.compactionAtMs
  let compactionActive = previous.compactionActive
  let compactionConfirmed = previous.compactionConfirmed
  let activeId: string | null = null
  let changed = false

  for (const entry of entries) {
    const event = eventEntry(entry)
    if (event === null) continue
    const type = text(event.type)
    const data = asRecord(event.data)
    if (type === null || data === null) continue
    const nextModel = modelFromEvent(type, data)
    if (nextModel !== null) {
      const merged = mergeModel(model, nextModel)
      if (merged !== model) {
        model = merged
        changed = true
      }
      continue
    }
    const seq = typeof event.seq === 'number' && Number.isFinite(event.seq) ? event.seq : null
    if (seq === null) continue
    if (type === 'compaction/start') {
      compactionToken = seq
      compactionAtMs = finiteTime(event.time, nowMs)
      compactionActive = true
      compactionConfirmed = false
      activeId = text(data.compactionId)
      changed = true
    } else if (type === 'compaction/end') {
      const id = text(data.compactionId)
      if (compactionActive && activeId !== null && id !== null && id !== activeId) continue
      const failed = typeof data.error === 'string' && data.error.length > 0
      compactionActive = false
      compactionAtMs = finiteTime(event.time, nowMs)
      compactionConfirmed = !failed
      if (compactionToken === null || !compactionActive && compactionToken === null) compactionToken = seq
      changed = true
    }
  }

  if (!changed) return previous
  return { model, compactionToken, compactionAtMs, compactionActive, compactionConfirmed }
}

/** Process only the newest delta of a published session event window. */
export function applySignalWindowChange(
  previous: SessionSignalsState,
  change: unknown,
): SessionSignalsState {
  const raw = asRecord(change)
  if (raw === null) return previous
  if (raw.kind === 'append') {
    const entries = Array.isArray(raw.entries) ? raw.entries : []
    return foldSignalEntries(previous, entries)
  }
  if (raw.kind === 'replace') {
    const entries = Array.isArray(raw.entries) ? raw.entries : []
    return foldSignalEntries(EMPTY_SESSION_SIGNALS, entries)
  }
  // Older pages and assistant settlements cannot introduce a new model or compaction.
  return previous
}
