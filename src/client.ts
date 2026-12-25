/**
 * Browser half of Context Aura (v0.4.0). Built into the lazy-cjs bundle that
 * `window.__ModuleLoader__` registers; imports only React at runtime.
 */
import {
  CONFIG_FIELDS,
  resolveAuraConfig,
  sameAuraConfig,
  type AuraConfig,
} from './config/defaults.ts'
import type { ClientContext, SharedConfigFormLike, SyncedAuraConfig } from './client-types.ts'
import { BoundedDisplayRegistry } from './context/state.ts'
import type { DisplayRatioRegistry } from './context/types.ts'
import { AuraDebugStore } from './debug/debugStore.ts'
import { ComposerOverlay } from './ui/ComposerOverlay.tsx'
import { EN_DICTIONARY, LOCALE_NAMESPACE, ZH_DICTIONARY } from './ui/locale.ts'
import { SettingsPanel } from './ui/SettingsPanel.tsx'
import { AURA_STYLES } from './ui/styles.ts'

export const inject = ['slots', 'locale', 'sessions', 'theme']

interface ObservableSnapshot<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

function createConfigObservable(refs: SyncedAuraConfig): ObservableSnapshot<AuraConfig> {
  const readRaw = (): Record<string, unknown> => {
    const raw: Record<string, unknown> = {}
    for (const field of CONFIG_FIELDS) {
      const ref = refs[field]
      if (ref !== undefined && typeof ref.getSnapshot === 'function') raw[field] = ref.getSnapshot()
    }
    return raw
  }
  let cached = resolveAuraConfig(readRaw())
  return {
    getSnapshot() {
      const next = resolveAuraConfig(readRaw())
      // React's useSyncExternalStore requires a stable reference while values are
      // unchanged; every real change of a volatile field invalidates this cache.
      if (!sameAuraConfig(next, cached)) cached = next
      return cached
    },
    subscribe(listener) {
      const disposers: Array<() => void> = []
      for (const field of CONFIG_FIELDS) {
        const ref = refs[field]
        if (ref !== undefined && typeof ref.subscribe === 'function') {
          disposers.push(ref.subscribe(listener))
        }
      }
      return () => {
        for (const dispose of disposers.splice(0)) dispose()
      }
    },
  }
}

/**
 * DSH calls apply with one SyncedConfigRef per volatile Host Config field. The
 * Host half owns persisted configuration; this browser half owns the shared
 * AuraEngine rendering, session subscription, diagnostics, and settings UI.
 */
export function apply(ctx: ClientContext, config?: Partial<SyncedAuraConfig>): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-dsh-context-aura-styles', '')
    style.textContent = AURA_STYLES
    document.head.appendChild(style)
    return () => { style.remove() }
  }, 'context-aura: styles')

  ctx.effect(() => {
    const offZh = ctx.locale.register(LOCALE_NAMESPACE, 'zh', ZH_DICTIONARY)
    const offEn = ctx.locale.register(LOCALE_NAMESPACE, 'en', EN_DICTIONARY)
    return () => {
      offZh()
      offEn()
    }
  }, 'context-aura: locale dictionaries')

  // Per-activation data only: it contains no conversation text and is cleared
  // when the plugin unloads. The map is bounded to keep long-lived profiles tidy.
  const registry: DisplayRatioRegistry = new BoundedDisplayRegistry(24)
  const debugStore = new AuraDebugStore()
  ctx.effect(() => () => {
    registry.clear()
    debugStore.reset()
  }, 'context-aura: display cache and debug store')

  const auraConfig = createConfigObservable((config ?? {}) as SyncedAuraConfig)

  // Reactive holder for DSH's shared ConfigForm (`context-aura` Host row).
  // Keeps `conversation.input.overlay` completely independent of `configForms` while
  // letting `plugins.bundle.config` become live-writable the instant `configForms` is ready.
  let currentSharedForm: SharedConfigFormLike | undefined
  const formListeners = new Set<() => void>()
  const sharedFormRef = {
    getSnapshot: () => currentSharedForm,
    subscribe: (listener: () => void) => {
      formListeners.add(listener)
      return () => { formListeners.delete(listener) }
    },
  }
  const attachSharedForm = (sourceCtx: ClientContext): void => {
    const service = sourceCtx.configForms
    if (service === undefined || typeof service.get !== 'function') return
    const next = service.get('context-aura')
    if (next === currentSharedForm) return
    currentSharedForm = next
    for (const listener of formListeners) listener()
  }
  // Never touch `ctx.configForms` outside `ctx.inject(['configForms'], ...)`:
  // Cordis wraps `ctx` in a strict Proxy that throws if an uninjected service is read.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['configForms'], (subCtx) => {
      attachSharedForm(subCtx)
      subCtx.effect(() => () => {
        if (currentSharedForm !== undefined) {
          currentSharedForm = undefined
          for (const listener of formListeners) listener()
        }
      }, 'context-aura: detach shared form')
    })
  }
  ctx.effect(() => () => {
    currentSharedForm = undefined
    formListeners.clear()
  }, 'context-aura: shared form ref')

  // 1. Live composer overlay. Positioned behind native composer text/controls with
  //    pointer-events:none and zero keyboard surface.
  //    DSH's slot renderer invokes `entry.inject(...args)` as a function.
  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay',
    id: 'context-aura',
    order: 20,
    inject: () => ({
      hooks: { auraConfig },
      sessions: ctx.sessions,
      registry,
      debugStore,
    }),
  }, ComposerOverlay))

  // 2. Bundle-level configuration page (Plugins -> Context Aura).
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: 'dsh-context-aura',
    locale: LOCALE_NAMESPACE,
    inject: () => ({
      hooks: { auraConfig },
      debugStore,
      sharedFormRef,
    }),
  }, SettingsPanel))

  // 3. Row-level configuration page (Components -> context-aura). DSH passes `form` directly.
  ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
    name: 'plugins.row.config',
    key: 'dsh-context-aura#context-aura',
    locale: LOCALE_NAMESPACE,
    inject: () => ({
      hooks: { auraConfig },
      debugStore,
      sharedFormRef,
    }),
  }, SettingsPanel))
}
