import { useSyncExternalStore } from 'react'
import {
  AuraDebugStore,
  SIMULATION_PRESETS,
  type DebugStoreSnapshot,
} from '../debug/debugStore.ts'
import type { ContextUnknownReason } from '../context/types.ts'
import { Slider, Switch } from './controls.tsx'
import type { Translate } from './EffectPreview.tsx'

export interface DebugPanelProps {
  readonly debugStore: AuraDebugStore
  readonly t: Translate
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US')
}

function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`
}

function formatTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  try {
    return new Date(ms).toLocaleTimeString()
  } catch {
    return String(ms)
  }
}

function unknownReasonKey(reason: ContextUnknownReason): string {
  switch (reason) {
    case 'missing-projection':
      return 'debug.unknown.missingProjection'
    case 'missing-provider-usage':
      return 'debug.unknown.missingUsage'
    case 'missing-context-window':
      return 'debug.unknown.missingWindow'
    case 'invalid-pressure':
      return 'debug.unknown.invalidPressure'
    case 'invalid-context-window':
      return 'debug.unknown.invalidWindow'
  }
}

/**
 * Collapsible diagnostics & isolated simulation panel (v0.3.0).
 * Hidden by default via `showDiagnostics`; never reads conversation text,
 * API keys, or third-party credentials.
 */
export function DebugPanel({ debugStore, t }: DebugPanelProps) {
  const snapshot: DebugStoreSnapshot = useSyncExternalStore(
    debugStore.subscribe,
    debugStore.getSnapshot,
    debugStore.getSnapshot,
  )
  const { telemetry, simulation } = snapshot
  const simulated = simulation.mode === 'simulated'
  const reading = telemetry?.reading ?? null

  const usedText = reading === null
    ? t('debug.value.noSession')
    : reading.status === 'known'
      ? `${formatNumber(reading.usedTokens)} tokens`
      : t('debug.value.unknown')

  const windowText = reading !== null && reading.status === 'known'
    ? `${formatNumber(reading.contextWindow)} tokens`
    : telemetry?.model.contextWindow !== null && telemetry?.model.contextWindow !== undefined
      ? `${formatNumber(telemetry.model.contextWindow)} tokens`
      : t('debug.value.unknown')

  const ratioText = reading === null
    ? t('debug.value.noSession')
    : reading.status === 'known'
      ? formatPercent(reading.usageRatio)
      : `${t('debug.value.unknown')} (${t(unknownReasonKey(reading.reason))})`

  const displayedRatioText = telemetry === null
    ? t('debug.value.noSession')
    : simulated
      ? `${simulation.percent.toFixed(1)}% (${t('debug.value.simTag')})`
      : formatPercent(telemetry.displayedRatio)

  const sourceText = reading === null
    ? t('debug.value.noSession')
    : reading.status === 'known'
      ? reading.source === 'dsh-projected'
        ? t('debug.source.projected')
        : t('debug.source.provider')
      : t('debug.source.unknown')

  const estimatedText = reading === null
    ? t('debug.value.noSession')
    : reading.status === 'known'
      ? (reading.estimated ? t('debug.estimated.yes') : t('debug.estimated.no'))
      : t('debug.value.unknown')

  const staleText = telemetry === null
    ? t('debug.value.noSession')
    : telemetry.stale
      ? t('debug.stale.yes')
      : t('debug.stale.no')

  const providerText = telemetry === null
    ? t('debug.value.noSession')
    : telemetry.model.provider ?? t('debug.value.unknown')

  const modelText = telemetry === null
    ? t('debug.value.noSession')
    : telemetry.model.model ?? t('debug.value.unknown')

  const themeText = telemetry === null
    ? t('debug.value.noSession')
    : t(`theme.${telemetry.theme}`)

  const overlayStatusText = telemetry !== null && telemetry.overlayMounted
    ? t('debug.overlay.mounted')
    : t('debug.overlay.unmounted')

  const updatedAtText = telemetry === null
    ? t('debug.value.noSession')
    : formatTime(telemetry.updatedAtMs)

  const compactionText = telemetry === null
    ? t('debug.value.noSession')
    : telemetry.compactionActive
      ? t('debug.compaction.active')
      : telemetry.compactionConfirmed
        ? `${t('debug.compaction.confirmed')} (#${telemetry.compactionToken ?? '—'} · ${formatTime(telemetry.compactionAtMs)})`
        : t('debug.compaction.idle')

  const rawBreakdownText = reading !== null && reading.status === 'known'
    ? `projected=${formatNumber(reading.rawProjectedTokens)} · pressure=${formatNumber(reading.rawPressureTokens)} · transition=${telemetry?.visual.kind ?? '—'}${telemetry?.metricMode === 'custom-reference' && telemetry.customThresholdTokens !== null ? ` · refThreshold=${formatNumber(telemetry.customThresholdTokens)}` : ''}`
    : '—'

  const billing = telemetry?.tokenUsage ?? null
  const billingText = billing === null
    ? t('debug.value.unknown')
    : `in=${formatNumber(billing.uncachedInputTokens)} · out=${formatNumber(billing.outputTokens)} · cacheRead=${formatNumber(billing.cacheReadTokens)} · cacheWrite=${formatNumber(billing.cacheWriteTokens)}`

  return (
    <section className="dsh-aura-section" aria-labelledby="dsh-aura-heading-debug">
      <div className="dsh-aura-section-heading dsh-aura-debug-heading">
        <h3 id="dsh-aura-heading-debug">{t('section.debug')}</h3>
        <span
          className={`dsh-aura-mode-pill${simulated ? ' dsh-aura-mode-pill-sim' : ' dsh-aura-mode-pill-real'}`}
          role="status"
        >
          {simulated ? t('debug.mode.simulatedBadge') : t('debug.mode.realBadge')}
        </span>
      </div>

      <div className="dsh-aura-panel dsh-aura-debug-panel">
        <div className="dsh-aura-debug-grid">
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.sessionId')}</span>
            <code className="dsh-aura-debug-value">{telemetry?.sessionId ?? t('debug.value.noSession')}</code>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.overlay')}</span>
            <span className="dsh-aura-debug-value">{overlayStatusText}</span>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.provider')}</span>
            <code className="dsh-aura-debug-value">{providerText}</code>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.model')}</span>
            <code className="dsh-aura-debug-value">{modelText}</code>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.usedTokens')}</span>
            <strong className="dsh-aura-debug-value">{usedText}</strong>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.contextWindow')}</span>
            <strong className="dsh-aura-debug-value">{windowText}</strong>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.usageRatio')}</span>
            <strong className="dsh-aura-debug-value">{ratioText}</strong>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.displayedRatio')}</span>
            <strong className="dsh-aura-debug-value">{displayedRatioText}</strong>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.source')}</span>
            <span className="dsh-aura-debug-value">{sourceText}</span>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.estimated')}</span>
            <span className="dsh-aura-debug-value">{estimatedText}</span>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.stale')}</span>
            <span className="dsh-aura-debug-value">{staleText}</span>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.theme')}</span>
            <span className="dsh-aura-debug-value">{themeText}</span>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.updatedAt')}</span>
            <code className="dsh-aura-debug-value">{updatedAtText}</code>
          </div>
          <div className="dsh-aura-debug-cell">
            <span className="dsh-aura-debug-label">{t('debug.field.compaction')}</span>
            <span className="dsh-aura-debug-value">{compactionText}</span>
          </div>
          <div className="dsh-aura-debug-cell dsh-aura-debug-cell-wide">
            <span className="dsh-aura-debug-label">{t('debug.field.pressureFields')}</span>
            <code className="dsh-aura-debug-value">{rawBreakdownText}</code>
          </div>
          <div className="dsh-aura-debug-cell dsh-aura-debug-cell-wide">
            <span className="dsh-aura-debug-label">{t('debug.field.billingTokens')}</span>
            <code className="dsh-aura-debug-value">{billingText}</code>
          </div>
        </div>

        <div className="dsh-aura-divider" />

        <div className="dsh-aura-row dsh-aura-row-top">
          <div className="dsh-aura-row-copy">
            <span className="dsh-aura-row-label">{t('debug.sim.toggleLabel')}</span>
            <span className="dsh-aura-row-hint">{t('debug.sim.toggleHint')}</span>
          </div>
          <Switch
            checked={simulated}
            onChange={(checked) => { debugStore.setMode(checked ? 'simulated' : 'real') }}
            label={t('debug.sim.toggleLabel')}
          />
        </div>

        <div className="dsh-aura-debug-sim-controls">
          <div className="dsh-aura-preview-slider-row">
            <label htmlFor="dsh-aura-debug-sim-slider">{t('debug.sim.sliderLabel')}</label>
            <Slider
              id="dsh-aura-debug-sim-slider"
              value={simulation.percent}
              min={0}
              max={100}
              onChange={(value) => { debugStore.setSimulatedPercent(value) }}
              label={t('debug.sim.sliderLabel')}
            />
            <span className="dsh-aura-preview-slider-value">{simulation.percent}%</span>
          </div>

          <div className="dsh-aura-debug-actions">
            <div className="dsh-aura-debug-presets" role="group" aria-label={t('debug.sim.presetsLabel')}>
              {SIMULATION_PRESETS.map(preset => (
                <button
                  key={preset}
                  type="button"
                  className={`dsh-aura-button dsh-aura-button-quiet${simulated && simulation.percent === preset ? ' dsh-aura-button-active' : ''}`}
                  onClick={() => { debugStore.setSimulatedPercent(preset) }}
                >
                  {preset}%
                </button>
              ))}
            </div>
            <div className="dsh-aura-debug-preset-ops">
              <button
                type="button"
                className="dsh-aura-button dsh-aura-button-quiet"
                onClick={() => { debugStore.simulateCompactionDrop(85, 25) }}
              >
                {t('debug.sim.drop85to25')}
              </button>
              {simulated && (
                <button
                  type="button"
                  className="dsh-aura-button dsh-aura-button-ghost"
                  onClick={() => { debugStore.setMode('real') }}
                >
                  {t('debug.sim.returnReal')}
                </button>
              )}
            </div>
          </div>

          <p className="dsh-aura-preview-note">{t('debug.sim.isolationNote')}</p>
        </div>
      </div>
    </section>
  )
}
