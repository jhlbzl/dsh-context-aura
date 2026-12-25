import type { ComponentType } from 'react'
import type { AuraConfig } from './config/defaults.ts'

export interface SessionEventWindowLike {
  readonly entries: readonly unknown[]
  readonly change?: unknown
}

export interface SessionEventSourceLike {
  getSnapshot(): SessionEventWindowLike
  subscribe(listener: () => void): () => void
}

export interface SessionBindingLike {
  readonly eventSource: SessionEventSourceLike
}

export interface SessionReferenceLike {
  readonly ready: Promise<SessionBindingLike>
  release(): void
}

export interface SessionsService {
  retain(target: string, options: { source: string; connection?: boolean }): SessionReferenceLike
}

export interface ClientSlots {
  inject(key: string, callback: () => () => void): () => void
  register(options: Record<string, unknown>, component: ComponentType<any>): () => void
}

export interface ClientLocale {
  register(namespace: string, locale: string, dictionary: Record<string, string>): () => void
}

export interface ConfigFormSnapshotLike {
  readonly status: 'loading' | 'ready' | 'unavailable'
  readonly value?: Record<string, unknown> | undefined
  readonly writable: boolean
  readonly revision?: number | undefined
}

export interface SharedConfigFormLike {
  getSnapshot(): ConfigFormSnapshotLike
  subscribe(listener: () => void): () => void
  mutate(ops: readonly unknown[], expectedRevision?: number): Promise<boolean>
}

export interface SharedFormRefLike {
  getSnapshot(): SharedConfigFormLike | undefined
  subscribe(listener: () => void): () => void
}

export interface ConfigFormsServiceLike {
  get(entryId: string): SharedConfigFormLike
}

export interface ClientContext {
  readonly slots: ClientSlots
  readonly locale: ClientLocale
  readonly sessions: SessionsService
  readonly configForms?: ConfigFormsServiceLike | undefined
  inject?(services: readonly string[], callback: (ctx: ClientContext) => void): () => void
  effect(callback: () => void | (() => void), label?: string): () => void
}

/** The browser face's view of one synced Host Config field. */
export interface SyncedConfigRef<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

export type SyncedAuraConfig = {
  readonly [K in keyof AuraConfig]: SyncedConfigRef<AuraConfig[K] | undefined>
}

/** Minimal standard props used by our slot components. */
export interface ThemeSnapshotLike {
  readonly active: { readonly colorScheme: 'light' | 'dark' }
}

export interface SessionSnapshotLike {
  readonly running: boolean
}
