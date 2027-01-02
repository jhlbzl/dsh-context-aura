import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  COLOR_PRESETS,
  CONFIG_FIELDS,
  CONFIG_LIMITS,
  DEFAULT_CONFIG,
  INTENSITY_PRESET_IDS,
  THEME_IDS,
  isHexColor,
  normalizeHexColor,
  resetConfigOperations,
  resolveAuraConfig,
  sameAuraConfig,
  type AuraConfig,
  type AuraConfigKey,
  type AuraThemeId,
  type ColorPreset,
  type IntensityPresetId,
} from '../config/defaults.ts'
import type { ConfigFormSnapshotLike, SharedConfigFormLike, SharedFormRefLike } from '../client-types.ts'
import { parseCustomThresholds } from '../context/adapter.ts'
import type { AuraDebugStore } from '../debug/debugStore.ts'
import {
  applyIntensityPreset,
  detectIntensityPreset,
  exportVisualConfig,
  parseVisualConfig,
} from '../visual/presets.ts'
import { Slider, Switch } from './controls.tsx'
import { DebugPanel } from './DebugPanel.tsx'
import { EffectPreview, type Translate } from './EffectPreview.tsx'
import { ThemeThumbnail } from './ThemeThumbnail.tsx'
import { SPONSOR_QR_DATA_URI } from './sponsor-qr.ts'

const REPO_URL = 'https://github.com/jhlbzl/dsh-context-aura'

export interface ConfigPageFormLike {
  readonly state: ConfigFormSnapshotLike
  mutate(ops: readonly unknown[], expectedRevision?: number): Promise<boolean>
}

export interface SettingsPanelProps {
  readonly view: 'summary' | 'page'
  readonly form?: ConfigPageFormLike | undefined
  readonly sharedForm?: SharedConfigFormLike | undefined
  readonly sharedFormRef?: SharedFormRefLike | undefined
  readonly debugStore?: AuraDebugStore | undefined
  readonly useTheme: <Selected>(selector: (snapshot: { active: { colorScheme: 'light' | 'dark' } }) => Selected) => Selected
  readonly useAuraConfig: <Selected>(selector: (config: AuraConfig) => Selected) => Selected
  readonly t: Translate
}

const SLIDER_ROWS: ReadonlyArray<{
  readonly key: 'intensity' | 'maxPenetration' | 'textureDensity' | 'animationSpeed' | 'startThreshold'
  readonly label: string
  readonly hint: string
}> = [
  { key: 'intensity', label: 'intensity.label', hint: 'intensity.hint' },
  { key: 'maxPenetration', label: 'maxPenetration.label', hint: 'maxPenetration.hint' },
  { key: 'textureDensity', label: 'textureDensity.label', hint: 'textureDensity.hint' },
  { key: 'animationSpeed', label: 'animationSpeed.label', hint: 'animationSpeed.hint' },
  { key: 'startThreshold', label: 'startThreshold.label', hint: 'startThreshold.hint' },
]

const TOGGLE_ROWS: ReadonlyArray<{
  readonly key:
    | 'ambientAnimation'
    | 'compactionAnimation'
    | 'adaptiveTheme'
    | 'reducedMotion'
    | 'showContextBadge'
    | 'showDiagnostics'
  readonly label: string
  readonly hint: string
}> = [
  { key: 'ambientAnimation', label: 'ambientAnimation.label', hint: 'ambientAnimation.hint' },
  { key: 'compactionAnimation', label: 'compactionAnimation.label', hint: 'compactionAnimation.hint' },
  { key: 'adaptiveTheme', label: 'adaptiveTheme.label', hint: 'adaptiveTheme.hint' },
  { key: 'reducedMotion', label: 'reducedMotion.label', hint: 'reducedMotion.hint' },
  { key: 'showContextBadge', label: 'showContextBadge.label', hint: 'showContextBadge.hint' },
  { key: 'showDiagnostics', label: 'showDiagnostics.label', hint: 'showDiagnostics.hint' },
]

const NOOP_SUBSCRIBE = () => () => {}
const ABSENT_FORM_SNAPSHOT: ConfigFormSnapshotLike = Object.freeze({
  status: 'unavailable',
  value: undefined,
  writable: false,
  revision: undefined,
})

/**
 * Product-grade DSH plugin settings page (v0.4.0).
 *
 * Structure:
 * 1. Compact Header (title, short description, version, master enable switch, live save status)
 * 2. Live Interactive Preview (reuses real AuraEngine, isolated from live sessions)
 * 3. 2×2 Theme Cards with static real-renderer canvas thumbnails (zero idle rAF)
 * 4. 6-Color Palette + Custom Color Picker + HEX Input
 * 5. 3 Visual Intensity Presets (Minimal / Balanced / Immersive + auto Custom detection)
 * 6. Collapsible Advanced Settings (responseGamma, fine sliders, toggles, optional custom
 *    provider reference thresholds, sanitized JSON config import/export, restore defaults)
 */
export function SettingsPanel(props: SettingsPanelProps) {
  const { view, form, sharedForm: directSharedForm, sharedFormRef, debugStore, useTheme, useAuraConfig, t } = props
  const dark = useTheme(snapshot => snapshot?.active?.colorScheme === 'dark')
  const syncedConfig = useAuraConfig(config => config)

  const resolvedSharedForm = useSyncExternalStore(
    sharedFormRef ? sharedFormRef.subscribe : NOOP_SUBSCRIBE,
    sharedFormRef ? sharedFormRef.getSnapshot : () => undefined,
    sharedFormRef ? sharedFormRef.getSnapshot : () => undefined,
  ) ?? directSharedForm
  const sharedForm = resolvedSharedForm

  const sharedSnapshot = useSyncExternalStore(
    sharedForm ? (listener) => sharedForm.subscribe(listener) : NOOP_SUBSCRIBE,
    sharedForm ? () => sharedForm.getSnapshot() : () => ABSENT_FORM_SNAPSHOT,
    sharedForm ? () => sharedForm.getSnapshot() : () => ABSENT_FORM_SNAPSHOT,
  )

  const effectiveSource: ConfigFormSnapshotLike | undefined = form?.state ?? (sharedForm ? sharedSnapshot : undefined)
  const effectiveMutate = useCallback(
    async (ops: readonly unknown[]): Promise<boolean> => {
      if (form !== undefined) return await form.mutate(ops)
      if (sharedForm !== undefined) return await sharedForm.mutate(ops)
      return false
    },
    [form, sharedForm],
  )
  const hasWriter = form !== undefined || sharedForm !== undefined

  const sourceValue = effectiveSource?.value
  const saved = useMemo(
    () => sourceValue !== undefined ? resolveAuraConfig(sourceValue) : syncedConfig,
    [sourceValue, syncedConfig],
  )
  const savedKey = useMemo(() => JSON.stringify(saved), [saved])
  const [draft, setDraft] = useState<AuraConfig>(() => saved)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [colorText, setColorText] = useState(() => saved.color)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [ioOpen, setIoOpen] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [ioText, setIoText] = useState('')
  const [ioFeedback, setIoFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const lastSyncedKey = useRef<string | null>(null)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingDraftRef = useRef<AuraConfig | null>(null)

  useEffect(() => {
    if (effectiveSource?.status !== 'ready') return
    if (sameAuraConfig(saved, draft)) {
      lastSyncedKey.current = savedKey
      if (dirty) setDirty(false)
      return
    }
    if (!dirty && lastSyncedKey.current !== savedKey) {
      lastSyncedKey.current = savedKey
      setDraft(saved)
      setColorText(saved.color)
      setSaveError(false)
    }
  }, [savedKey, effectiveSource?.status, saved, draft, dirty])

  useEffect(() => () => {
    if (autoSaveTimerRef.current !== null) clearTimeout(autoSaveTimerRef.current)
  }, [])

  const ready = effectiveSource?.status === 'ready'
  const writable = hasWriter && ready && effectiveSource?.writable === true
  const disabled = !writable

  const persistConfig = useCallback(async (target: AuraConfig): Promise<void> => {
    if (!writable) return
    setSaving(true)
    setSaveError(false)
    try {
      const operations = CONFIG_FIELDS.map(field => ({
        op: 'set' as const,
        path: [field],
        value: target[field],
      }))
      const accepted = await effectiveMutate(operations)
      if (accepted) setDirty(false)
      else setSaveError(true)
    } catch (error) {
      console.error('[dsh-context-aura] could not save settings', error)
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }, [writable, effectiveMutate])

  const schedulePersist = useCallback((nextDraft: AuraConfig, immediate: boolean): void => {
    if (!writable) return
    pendingDraftRef.current = nextDraft
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = null
    }
    if (immediate) {
      void persistConfig(nextDraft)
      return
    }
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null
      const latest = pendingDraftRef.current
      if (latest !== null) void persistConfig(latest)
    }, 160)
  }, [writable, persistConfig])

  const activeIntensityPreset = useMemo(() => detectIntensityPreset(draft), [draft])
  const parsedThresholds = useMemo(() => parseCustomThresholds(draft.customThresholds), [draft.customThresholds])

  if (view === 'summary') {
    return <span className="dsh-aura-summary">{t('summary')}</span>
  }

  const updateDraft = <K extends AuraConfigKey>(key: K, value: AuraConfig[K], immediate = false): void => {
    setDraft((previous) => {
      if (previous[key] === value) return previous
      const next = { ...previous, [key]: value }
      schedulePersist(next, immediate)
      return next
    })
    setDirty(true)
    setSaveError(false)
  }

  const selectTheme = (theme: AuraThemeId): void => {
    if (draft.theme === theme) return
    const currentPreset = detectIntensityPreset(draft)
    let next: AuraConfig = { ...draft, theme }
    // If user is on a named intensity preset (minimal/balanced/immersive), adopt the new
    // theme's calibrated preset values while preserving user's chosen color & toggles.
    if (currentPreset !== 'custom') {
      next = applyIntensityPreset(next, currentPreset)
    }
    setDraft(next)
    setDirty(true)
    setSaveError(false)
    schedulePersist(next, true)
  }

  const selectIntensityPreset = (presetId: IntensityPresetId): void => {
    const next = applyIntensityPreset(draft, presetId)
    setDraft(next)
    setDirty(true)
    setSaveError(false)
    schedulePersist(next, true)
  }

  const chooseColor = (value: string): void => {
    const normalized = normalizeHexColor(value)
    setColorText(normalized)
    updateDraft('color', normalized, true)
  }

  const onHexInput = (value: string): void => {
    setColorText(value)
    const trimmed = value.trim()
    if (!isHexColor(trimmed)) return
    const normalized = normalizeHexColor(trimmed)
    if (normalized !== draft.color) updateDraft('color', normalized, true)
  }

  const colorTextValid = isHexColor(colorText.trim())

  const handleExportCopy = async (): Promise<void> => {
    const json = exportVisualConfig(draft, draft.seed)
    setIoText(json)
    try {
      await navigator.clipboard.writeText(json)
      setIoFeedback({ kind: 'ok', text: t('io.copied') })
    } catch {
      setIoOpen(true)
      setIoFeedback({ kind: 'ok', text: t('io.opened') })
    }
  }

  const handleExportDownload = (): void => {
    const json = exportVisualConfig(draft, draft.seed)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `context-aura-${draft.theme}.json`
    link.click()
    URL.revokeObjectURL(url)
    setIoFeedback({ kind: 'ok', text: t('io.downloaded') })
  }

  const handleApplyImport = (): void => {
    const res = parseVisualConfig(ioText)
    if (!res.ok) {
      setIoFeedback({ kind: 'error', text: res.error })
      return
    }
    const merged: AuraConfig = {
      ...draft,
      ...res.config,
      seed: res.seed,
      // Keep local private thresholds & diagnostics toggle untouched on visual import.
      customThresholdsEnabled: draft.customThresholdsEnabled,
      customThresholds: draft.customThresholds,
      showDiagnostics: draft.showDiagnostics,
    }
    setDraft(merged)
    setColorText(merged.color)
    setDirty(true)
    setSaveError(false)
    setIoOpen(false)
    setIoFeedback({ kind: 'ok', text: t('io.imported') })
    schedulePersist(merged, true)
  }

  const saveNow = async (): Promise<void> => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = null
    }
    await persistConfig(draft)
  }

  const restoreDefaults = async (): Promise<void> => {
    if (!writable || saving) return
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = null
    }
    const previousDraft = draft
    const previousColorText = colorText
    const previousDirty = dirty
    const defaults: AuraConfig = { ...DEFAULT_CONFIG }
    setSaving(true)
    setSaveError(false)
    setDraft(defaults)
    setColorText(defaults.color)
    try {
      const accepted = await effectiveMutate(resetConfigOperations())
      if (accepted) setDirty(false)
      else {
        setDraft(previousDraft)
        setColorText(previousColorText)
        setDirty(previousDirty)
        setSaveError(true)
      }
    } catch (error) {
      console.error('[dsh-context-aura] could not restore defaults', error)
      setDraft(previousDraft)
      setColorText(previousColorText)
      setDirty(previousDirty)
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }

  const statusKey = saveError ? 'save.error' : saving ? 'save.saving' : dirty ? 'save.unsaved' : 'save.saved'
  const statusClass = saveError ? ' dsh-aura-status-error' : dirty ? ' dsh-aura-status-dirty' : ''

  return (
    <div className="dsh-aura-settings">
      {/* 1. Compact Header + Master Enable Switch */}
      <header className="dsh-aura-intro">
        <div className="dsh-aura-intro-copy">
          <div className="dsh-aura-title-row">
            <h2 className="dsh-aura-title">{t('title')}</h2>
            <span className="dsh-aura-version">{t('version')}</span>
          </div>
          <p className="dsh-aura-subtitle">{t('subtitle')}</p>
        </div>
        <div className="dsh-aura-header-right">
          <div className={`dsh-aura-save-status${statusClass}`} role="status" aria-live="polite">
            <span className="dsh-aura-status-dot" aria-hidden="true" />
            {t(statusKey)}
          </div>
          <Switch
            checked={draft.enabled}
            onChange={value => { updateDraft('enabled', value, true) }}
            disabled={disabled}
            label={t('enable.label')}
          />
        </div>
      </header>

      {!hasWriter && (
        <div className="dsh-aura-banner" role="status">{t('state.bundleEntryHint')}</div>
      )}
      {effectiveSource?.status === 'loading' && (
        <div className="dsh-aura-banner" role="status">{t('state.loading')}</div>
      )}
      {hasWriter && effectiveSource?.status === 'unavailable' && (
        <div className="dsh-aura-banner" role="status">{t('state.unavailable')}</div>
      )}
      {ready && effectiveSource?.writable !== true && (
        <div className="dsh-aura-banner" role="status">{t('state.readonly')}</div>
      )}
      {saveError && (
        <div className="dsh-aura-banner dsh-aura-banner-error" role="alert">{t('save.error')}</div>
      )}

      {/* 2. Live Interactive Preview (near top) */}
      <section className="dsh-aura-section" aria-labelledby="dsh-aura-heading-preview">
        <EffectPreview config={draft} dark={dark} t={t} />
      </section>

      {/* 3. Theme Cards, 6-Color Palette & 3 Visual Intensity Presets */}
      <fieldset className="dsh-aura-fieldset" disabled={disabled}>
        <section className="dsh-aura-section" aria-labelledby="dsh-aura-heading-theme">
          <div className="dsh-aura-section-heading">
            <h3 id="dsh-aura-heading-theme">{t('theme.label')}</h3>
          </div>
          <div className="dsh-aura-panel">
            <div className="dsh-aura-block">
              <div className="dsh-aura-theme-grid" role="radiogroup" aria-label={t('theme.label')}>
                {THEME_IDS.map(theme => (
                  <button
                    key={theme}
                    type="button"
                    role="radio"
                    aria-checked={draft.theme === theme}
                    className={`dsh-aura-theme-card${draft.theme === theme ? ' dsh-aura-theme-card-selected' : ''}`}
                    onClick={() => { selectTheme(theme) }}
                  >
                    <ThemeThumbnail theme={theme} config={draft} dark={dark} />
                    <div className="dsh-aura-theme-title-row">
                      <span className="dsh-aura-theme-name">{t(`theme.${theme}`)}</span>
                      <span className="dsh-aura-theme-en">{t(`theme.${theme}.en`)}</span>
                    </div>
                    <span className="dsh-aura-theme-desc">{t(`theme.${theme}.desc`)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="dsh-aura-divider" />
            <div className="dsh-aura-block">
              <div className="dsh-aura-block-copy">
                <span className="dsh-aura-row-label">{t('color.label')}</span>
                <span className="dsh-aura-row-hint">{t('color.hint')}</span>
              </div>
              <div className="dsh-aura-colors" role="group" aria-label={t('color.label')}>
                {COLOR_PRESETS.map((preset: ColorPreset) => {
                  const selected = draft.color === preset.value
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`dsh-aura-color-chip${selected ? ' dsh-aura-color-chip-selected' : ''}`}
                      aria-pressed={selected}
                      aria-label={t(`color.${preset.id}`)}
                      onClick={() => { chooseColor(preset.value) }}
                    >
                      <span
                        className="dsh-aura-color-swatch"
                        aria-hidden="true"
                        style={{ backgroundColor: preset.value }}
                      />
                      <span>{t(`color.${preset.id}`)}</span>
                    </button>
                  )
                })}
                <span className="dsh-aura-color-divider" aria-hidden="true" />
                <label className="dsh-aura-custom-color">
                  <span>{t('color.custom')}</span>
                  <input
                    type="color"
                    className="dsh-aura-color-picker"
                    value={draft.color.toLowerCase()}
                    aria-label={t('color.custom')}
                    onChange={(event) => { chooseColor(event.currentTarget.value) }}
                  />
                </label>
                <label className="dsh-aura-hex-field">
                  <span className="dsh-aura-sr-only">{t('color.hexLabel')}</span>
                  <input
                    type="text"
                    className={`dsh-aura-hex-input${colorTextValid ? '' : ' dsh-aura-hex-invalid'}`}
                    value={colorText}
                    spellCheck={false}
                    autoComplete="off"
                    maxLength={7}
                    aria-label={t('color.hexLabel')}
                    aria-invalid={!colorTextValid}
                    onChange={(event) => { onHexInput(event.currentTarget.value) }}
                    onBlur={() => { if (!colorTextValid) setColorText(draft.color) }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && colorTextValid) {
                        chooseColor(colorText.trim())
                        event.currentTarget.blur()
                      }
                    }}
                  />
                </label>
              </div>
              {!colorTextValid && <p className="dsh-aura-inline-error" role="alert">{t('color.invalid')}</p>}
            </div>

            <div className="dsh-aura-divider" />
            <div className="dsh-aura-block">
              <div className="dsh-aura-preset-head">
                <div className="dsh-aura-block-copy">
                  <span className="dsh-aura-row-label">{t('intensityPreset.label')}</span>
                  <span className="dsh-aura-row-hint">{t('intensityPreset.hint')}</span>
                </div>
                {activeIntensityPreset === 'custom' && (
                  <span className="dsh-aura-custom-badge">{t('intensityPreset.custom')}</span>
                )}
              </div>
              <div className="dsh-aura-preset-grid" role="radiogroup" aria-label={t('intensityPreset.label')}>
                {INTENSITY_PRESET_IDS.map(presetId => {
                  const selected = activeIntensityPreset === presetId
                  return (
                    <button
                      key={presetId}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`dsh-aura-preset-card${selected ? ' dsh-aura-preset-card-selected' : ''}`}
                      onClick={() => { selectIntensityPreset(presetId) }}
                    >
                      <span className="dsh-aura-preset-name">{t(`intensityPreset.${presetId}`)}</span>
                      <span className="dsh-aura-preset-desc">{t(`intensityPreset.${presetId}.desc`)}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Collapsible Advanced Settings (default collapsed) */}
        <section className="dsh-aura-section" aria-labelledby="dsh-aura-heading-advanced">
          <button
            type="button"
            className="dsh-aura-accordion-trigger"
            aria-expanded={advancedOpen}
            onClick={() => { setAdvancedOpen(open => !open) }}
          >
            <div>
              <h3 id="dsh-aura-heading-advanced">{t('section.advanced')}</h3>
              <span className="dsh-aura-accordion-sub">{t('section.advancedHint')}</span>
            </div>
            <span className="dsh-aura-accordion-chevron" aria-hidden="true">
              {advancedOpen ? '▾' : '▸'}
            </span>
          </button>

          {advancedOpen && (
            <div className="dsh-aura-panel">
              {SLIDER_ROWS.map((row, index) => (
                <div key={row.key} className={`dsh-aura-row dsh-aura-control-row${index > 0 ? ' dsh-aura-row-separated' : ''}`}>
                  <div className="dsh-aura-row-copy">
                    <label className="dsh-aura-row-label" htmlFor={`dsh-aura-${row.key}`}>{t(row.label)}</label>
                    <span className="dsh-aura-row-hint">{t(row.hint)}</span>
                  </div>
                  <div className="dsh-aura-control">
                    <Slider
                      id={`dsh-aura-${row.key}`}
                      value={draft[row.key]}
                      min={CONFIG_LIMITS[row.key].min}
                      max={CONFIG_LIMITS[row.key].max}
                      onChange={value => { updateDraft(row.key, value, false) }}
                      disabled={disabled}
                      label={t(row.label)}
                    />
                    <output className="dsh-aura-control-value" htmlFor={`dsh-aura-${row.key}`}>{draft[row.key]}%</output>
                  </div>
                </div>
              ))}

              {/* Visual Response Curve (gamma) */}
              <div className="dsh-aura-row dsh-aura-control-row dsh-aura-row-separated">
                <div className="dsh-aura-row-copy">
                  <label className="dsh-aura-row-label" htmlFor="dsh-aura-responseGamma">{t('responseGamma.label')}</label>
                  <span className="dsh-aura-row-hint">{t('responseGamma.hint')}</span>
                </div>
                <div className="dsh-aura-control">
                  <Slider
                    id="dsh-aura-responseGamma"
                    value={Math.round(draft.responseGamma * 100)}
                    min={Math.round(CONFIG_LIMITS.responseGamma.min * 100)}
                    max={Math.round(CONFIG_LIMITS.responseGamma.max * 100)}
                    onChange={value => { updateDraft('responseGamma', Math.round(value) / 100, false) }}
                    disabled={disabled}
                    label={t('responseGamma.label')}
                  />
                  <output className="dsh-aura-control-value" htmlFor="dsh-aura-responseGamma">
                    γ {draft.responseGamma.toFixed(2)}
                  </output>
                </div>
              </div>

              {TOGGLE_ROWS.map(row => (
                <div key={row.key} className="dsh-aura-row dsh-aura-row-top dsh-aura-row-separated">
                  <div className="dsh-aura-row-copy">
                    <span className="dsh-aura-row-label">{t(row.label)}</span>
                    <span className="dsh-aura-row-hint">{t(row.hint)}</span>
                  </div>
                  <Switch
                    checked={draft[row.key]}
                    onChange={value => { updateDraft(row.key, value, true) }}
                    disabled={disabled}
                    label={t(row.label)}
                  />
                </div>
              ))}

              {/* Context Metric & Optional Custom Provider Reference Thresholds */}
              <div className="dsh-aura-divider" />
              <div className="dsh-aura-block">
                <div className="dsh-aura-row dsh-aura-row-top dsh-aura-row-flush">
                  <div className="dsh-aura-row-copy">
                    <span className="dsh-aura-row-label">{t('customThresholds.label')}</span>
                    <span className="dsh-aura-row-hint">{t('customThresholds.hint')}</span>
                  </div>
                  <Switch
                    checked={draft.customThresholdsEnabled}
                    onChange={value => { updateDraft('customThresholdsEnabled', value, true) }}
                    disabled={disabled}
                    label={t('customThresholds.label')}
                  />
                </div>
                <p className="dsh-aura-preview-note">{t('customThresholds.autoCompactNote')}</p>
                {draft.customThresholdsEnabled && (
                  <div className="dsh-aura-threshold-editor">
                    <textarea
                      className="dsh-aura-textarea"
                      rows={3}
                      value={draft.customThresholds}
                      placeholder={t('customThresholds.placeholder')}
                      spellCheck={false}
                      onChange={(event) => { updateDraft('customThresholds', event.currentTarget.value, false) }}
                    />
                    {parsedThresholds.errors.length > 0 && (
                      <p className="dsh-aura-inline-error" role="alert">
                        {parsedThresholds.errors.join('；')}
                      </p>
                    )}
                    {parsedThresholds.errors.length === 0 && parsedThresholds.rules.length > 0 && (
                      <p className="dsh-aura-preview-note">
                        {`${t('customThresholds.parsedPrefix')}${parsedThresholds.rules.length}`}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Sanitized Visual Config Export / Import */}
              <div className="dsh-aura-divider" />
              <div className="dsh-aura-block">
                <div className="dsh-aura-block-copy">
                  <span className="dsh-aura-row-label">{t('io.label')}</span>
                  <span className="dsh-aura-row-hint">{t('io.hint')}</span>
                </div>
                <div className="dsh-aura-io-row">
                  <button type="button" className="dsh-aura-button dsh-aura-button-quiet" onClick={() => { void handleExportCopy() }}>
                    {t('io.copy')}
                  </button>
                  <button type="button" className="dsh-aura-button dsh-aura-button-quiet" onClick={handleExportDownload}>
                    {t('io.download')}
                  </button>
                  <button
                    type="button"
                    className="dsh-aura-button dsh-aura-button-quiet"
                    onClick={() => {
                      setIoOpen(open => !open)
                      setIoText(exportVisualConfig(draft, draft.seed))
                      setIoFeedback(null)
                    }}
                  >
                    {t('io.import')}
                  </button>
                </div>
                {ioFeedback !== null && (
                  <p className={ioFeedback.kind === 'error' ? 'dsh-aura-inline-error' : 'dsh-aura-preview-note'} role="status">
                    {ioFeedback.text}
                  </p>
                )}
                {ioOpen && (
                  <div className="dsh-aura-threshold-editor">
                    <textarea
                      className="dsh-aura-textarea"
                      rows={7}
                      value={ioText}
                      spellCheck={false}
                      onChange={(event) => { setIoText(event.currentTarget.value) }}
                    />
                    <div className="dsh-aura-io-row">
                      <button type="button" className="dsh-aura-button dsh-aura-button-primary" onClick={handleApplyImport}>
                        {t('io.apply')}
                      </button>
                      <button type="button" className="dsh-aura-button dsh-aura-button-ghost" onClick={() => { setIoOpen(false) }}>
                        {t('io.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </fieldset>

      {debugStore !== undefined && draft.showDiagnostics && (
        <DebugPanel debugStore={debugStore} t={t} />
      )}

      <footer className="dsh-aura-footer">
        <p className="dsh-aura-footer-note">{t('footer.note')}</p>
        <div className="dsh-aura-footer-actions">
          <button
            type="button"
            className="dsh-aura-button dsh-aura-button-ghost"
            onClick={() => { void restoreDefaults() }}
            disabled={!writable || saving}
          >
            {t('reset.button')}
          </button>
          <button
            type="button"
            className="dsh-aura-button dsh-aura-button-primary"
            onClick={() => { void saveNow() }}
            disabled={!writable || saving || !dirty}
          >
            {t('save.button')}
          </button>
        </div>
      </footer>

      <div className="dsh-aura-support-footer">
        <span>{t('support.note')}</span>
        <span className="dsh-aura-support-links">
          <a className="dsh-aura-support-link" href={REPO_URL} target="_blank" rel="noreferrer">
            {t('support.star')}
          </a>
          <button
            type="button"
            className="dsh-aura-support-link"
            aria-expanded={showQr}
            onClick={() => setShowQr(v => !v)}
          >
            {t(showQr ? 'support.hide' : 'support.coffee')}
          </button>
        </span>
      </div>

      {showQr && (
        <div className="dsh-aura-sponsor-box">
          <img className="dsh-aura-sponsor-img" src={SPONSOR_QR_DATA_URI} alt={t('support.coffee')} />
          <p className="dsh-aura-sponsor-cap">{t('support.caption')}</p>
        </div>
      )}

      <span className="dsh-aura-sr-only" aria-hidden="true" data-aura-synced-enabled={String(syncedConfig.enabled)} />
    </div>
  )
}
