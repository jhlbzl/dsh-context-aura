import { useRef, useState } from 'react'
import type { AuraConfig } from '../config/defaults.ts'
import type { TransitionKind, VisualTarget } from '../context/types.ts'
import { AuraCanvas } from './AuraCanvas.tsx'

export type Translate = (key: string) => string

export interface EffectPreviewProps {
  readonly config: AuraConfig
  readonly dark: boolean
  readonly t: Translate
}

const PREVIEW_SESSION = 'context-aura-settings-preview'
const QUICK_PERCENTAGES = [0, 25, 50, 75, 100] as const

/**
 * Isolated real-renderer preview placed near the top of SettingsPanel.
 * Reuses the exact `AuraCanvas` / `AuraEngine` as the live DSH composer overlay
 * while never reading or mutating any live session state.
 */
export function EffectPreview(props: EffectPreviewProps) {
  const { config, dark: hostDark, t } = props
  const [darkOverride, setDarkOverride] = useState<boolean | null>(null)
  const effectiveDark = darkOverride ?? hostDark
  const [target, setTarget] = useState(50)
  const targetRef = useRef(50)
  const serialRef = useRef(1)
  const [visual, setVisual] = useState<VisualTarget>({
    sessionId: PREVIEW_SESSION,
    ratio: 0.5,
    serial: 1,
    kind: 'initial',
    confirmedCompaction: false,
    stale: false,
    deltaTokens: null,
  })

  const transitionTo = (nextPercent: number, kind: TransitionKind): void => {
    const next = Math.max(0, Math.min(100, Math.round(nextPercent)))
    if (next === targetRef.current && kind !== 'initial') return
    const previous = targetRef.current
    targetRef.current = next
    serialRef.current += 1
    setTarget(next)
    setVisual({
      sessionId: PREVIEW_SESSION,
      ratio: next / 100,
      serial: serialRef.current,
      kind,
      confirmedCompaction: kind === 'compaction',
      stale: false,
      deltaTokens: (next - previous) * 100,
    })
  }

  const grow = (): void => {
    transitionTo(Math.min(100, targetRef.current + 25), 'growth')
  }
  const compact = (): void => {
    const current = targetRef.current
    if (current <= 0) return
    transitionTo(current > 35 ? 25 : Math.max(0, current - 20), 'compaction')
  }
  const reset = (): void => {
    setDarkOverride(null)
    transitionTo(50, 'initial')
  }

  return (
    <div className="dsh-aura-preview-shell">
      <div className="dsh-aura-preview-head">
        <div className="dsh-aura-preview-heading">
          <span className="dsh-aura-eyebrow">{t('preview.eyebrow')}</span>
          <h3>{t('preview.title')}</h3>
        </div>
        <div className="dsh-aura-preview-head-right">
          <button
            type="button"
            className="dsh-aura-button dsh-aura-button-quiet"
            onClick={() => { setDarkOverride(!effectiveDark) }}
          >
            {effectiveDark ? t('preview.switchLight') : t('preview.switchDark')}
          </button>
          <div className="dsh-aura-preview-reading" role="status" aria-live="polite">
            <span>{t('preview.current')}</span>
            <strong>{target}%</strong>
          </div>
        </div>
      </div>

      <div className={`dsh-aura-preview-stage${effectiveDark ? ' dsh-aura-stage-dark' : ' dsh-aura-stage-light'}`}>
        <div className={`dsh-aura-preview-composer${effectiveDark ? ' dsh-aura-composer-dark' : ' dsh-aura-composer-light'}`} data-aura-card>
          <AuraCanvas
            sessionId={PREVIEW_SESSION}
            visual={visual}
            config={config}
            dark={effectiveDark}
            activity="preview"
            forceActive
          />
          <div className="dsh-aura-preview-draft">
            <span>{t('preview.placeholder')}</span>
            <span className="dsh-aura-preview-caret" aria-hidden="true" />
          </div>
          <div className="dsh-aura-preview-toolbar">
            <div className="dsh-aura-preview-tools">
              <span className="dsh-aura-preview-plus" aria-hidden="true">+</span>
              <span>{t('preview.attachment')}</span>
            </div>
            <div className="dsh-aura-preview-tools">
              <span className="dsh-aura-preview-model">{t('preview.model')} <span aria-hidden="true">▾</span></span>
              <span className="dsh-aura-preview-send" aria-hidden="true">↑</span>
            </div>
          </div>
        </div>
      </div>

      <div className="dsh-aura-preview-controls">
        <div className="dsh-aura-preview-slider-row">
          <label htmlFor="dsh-aura-preview-occupancy">{t('preview.sliderLabel')}</label>
          <input
            id="dsh-aura-preview-occupancy"
            type="range"
            className="dsh-aura-range"
            min={0}
            max={100}
            step={1}
            value={target}
            onChange={(event) => {
              const next = Number(event.currentTarget.value)
              transitionTo(next, next >= targetRef.current ? 'growth' : 'decrease')
            }}
          />
          <span className="dsh-aura-preview-slider-value">{target}%</span>
        </div>
        <div className="dsh-aura-preview-actions">
          <div className="dsh-aura-debug-presets">
            {QUICK_PERCENTAGES.map(pct => (
              <button
                key={pct}
                type="button"
                className={`dsh-aura-button dsh-aura-button-quiet${target === pct ? ' dsh-aura-button-active' : ''}`}
                onClick={() => { transitionTo(pct, pct >= targetRef.current ? 'growth' : 'decrease') }}
              >
                {pct}%
              </button>
            ))}
          </div>
          <div className="dsh-aura-debug-preset-ops">
            <button type="button" className="dsh-aura-button dsh-aura-button-quiet" onClick={grow} disabled={target >= 100}>
              {t('preview.grow')}
            </button>
            <button type="button" className="dsh-aura-button dsh-aura-button-quiet" onClick={compact} disabled={target <= 0}>
              {t('preview.compact')}
            </button>
            <button type="button" className="dsh-aura-button dsh-aura-button-ghost" onClick={reset}>
              {t('preview.reset')}
            </button>
          </div>
        </div>
        {!config.ambientAnimation && <p className="dsh-aura-preview-note">{t('preview.ambientOff')}</p>}
        <p className="dsh-aura-preview-note">{t('preview.isolation')}</p>
      </div>
    </div>
  )
}
