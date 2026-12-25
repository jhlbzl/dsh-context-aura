import type { AuraConfig } from '../config/defaults.ts'
import type { TransitionKind } from '../context/types.ts'
import { AuraEngine } from '../renderer/AuraEngine.ts'
import type { RenderPerformanceSnapshot } from '../visual/types.ts'

export interface ComposerPreviewOptions {
  readonly width: number
  readonly height: number
  readonly radius: number
  readonly text: string
  readonly editable?: boolean
  readonly compact?: boolean
  readonly badgeText?: string
  readonly seed?: number
  readonly onFrameUpdate?: (displayedRatio: number, targetRatio: number) => void
  readonly onTextChange?: (text: string) => void
}

/**
 * Reusable DSH-style native composer card backed by the real `AuraEngine`.
 * Used in both the main Studio stage and the 4-theme / 5-stage Comparison views.
 */
export class ComposerPreview {
  readonly root: HTMLDivElement
  readonly card: HTMLDivElement
  readonly canvas: HTMLCanvasElement
  readonly engine: AuraEngine
  private readonly textarea: HTMLTextAreaElement
  private readonly meterFill: SVGCircleElement
  private readonly meterText: HTMLSpanElement
  private readonly badgeEl: HTMLSpanElement
  private serial = 0
  private readonly sessionId: string

  constructor(options: ComposerPreviewOptions) {
    this.sessionId = `lab-composer-${Math.random().toString(36).slice(2, 9)}`
    this.root = document.createElement('div')
    this.root.className = options.compact ? 'lab-composer-wrap lab-composer-compact' : 'lab-composer-wrap'

    this.card = document.createElement('div')
    this.card.className = 'lab-composer-card'
    this.card.setAttribute('data-composer-card', '')
    this.card.style.width = `${options.width}px`
    this.card.style.minHeight = `${options.height}px`
    this.card.style.borderRadius = `${options.radius}px`

    const overlay = document.createElement('div')
    overlay.className = 'lab-composer-overlay'
    overlay.setAttribute('data-composer-overlay', '')

    this.canvas = document.createElement('canvas')
    this.canvas.className = 'dsh-aura-canvas'
    this.canvas.setAttribute('data-dsh-context-aura', 'true')
    this.canvas.setAttribute('aria-hidden', 'true')
    overlay.appendChild(this.canvas)

    const body = document.createElement('div')
    body.className = 'lab-composer-body'

    this.textarea = document.createElement('textarea')
    this.textarea.className = 'lab-composer-input'
    this.textarea.placeholder = '给 DeepSeek 发消息… 可直接输入多行文本测试阅读清晰度'
    this.textarea.value = options.text
    this.textarea.readOnly = options.editable === false
    if (options.editable !== false && options.onTextChange) {
      this.textarea.addEventListener('input', () => {
        options.onTextChange?.(this.textarea.value)
      })
    }

    const toolbar = document.createElement('div')
    toolbar.className = 'lab-composer-toolbar'

    const leftTools = document.createElement('div')
    leftTools.className = 'lab-composer-tool-group'
    leftTools.innerHTML = options.compact
      ? `
        <button type="button" class="lab-chip-icon" title="附件" tabindex="-1">+</button>
        <span class="lab-chip">Plan</span>
      `
      : `
        <button type="button" class="lab-chip-icon" title="添加附件或命令" tabindex="-1">+</button>
        <button type="button" class="lab-chip" tabindex="-1">附件</button>
        <button type="button" class="lab-chip" tabindex="-1">Plan ▾</button>
        <button type="button" class="lab-chip" tabindex="-1">权限: 自动 ▾</button>
      `

    const rightTools = document.createElement('div')
    rightTools.className = 'lab-composer-tool-group'
    rightTools.innerHTML = `
      <span class="lab-model-pill">DeepSeek-V3.2 ▾</span>
      <button type="button" class="lab-send-btn" title="模拟发送" tabindex="-1">↑</button>
    `

    toolbar.append(leftTools, rightTools)
    body.append(this.textarea, toolbar)
    this.card.append(overlay, body)

    // Native-like bottom dock with miniature ContextMeter ring
    const dock = document.createElement('div')
    dock.className = 'lab-composer-dock'

    const meter = document.createElement('span')
    meter.className = 'lab-context-meter'
    const svgNs = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNs, 'svg')
    svg.setAttribute('viewBox', '0 0 14 14')
    svg.setAttribute('width', '14')
    svg.setAttribute('height', '14')
    const track = document.createElementNS(svgNs, 'circle')
    track.setAttribute('cx', '7')
    track.setAttribute('cy', '7')
    track.setAttribute('r', '5.5')
    track.setAttribute('class', 'lab-meter-track')
    const fill = document.createElementNS(svgNs, 'circle')
    fill.setAttribute('cx', '7')
    fill.setAttribute('cy', '7')
    fill.setAttribute('r', '5.5')
    fill.setAttribute('transform', 'rotate(-90 7 7)')
    fill.setAttribute('class', 'lab-meter-fill')
    svg.append(track, fill)
    this.meterFill = fill

    this.meterText = document.createElement('span')
    this.meterText.textContent = '0%'
    meter.append(svg, this.meterText)

    this.badgeEl = document.createElement('span')
    this.badgeEl.className = 'lab-dock-badge'
    this.badgeEl.textContent = options.badgeText ?? ''

    dock.append(meter, this.badgeEl)
    this.root.append(this.card, dock)

    this.engine = new AuraEngine(this.canvas, {
      seed: options.seed,
      onFrameUpdate: (displayedRatio, targetRatio) => {
        this.updateMeter(displayedRatio)
        options.onFrameUpdate?.(displayedRatio, targetRatio)
      },
    })
  }

  private updateMeter(ratio: number): void {
    const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100)
    const circ = 2 * Math.PI * 5.5
    this.meterFill.setAttribute('stroke-dasharray', `${(circ * pct) / 100} ${circ}`)
    this.meterText.textContent = `${pct}%`
  }

  setGeometry(width: number, height: number, radius: number): void {
    this.card.style.width = `${width}px`
    this.card.style.minHeight = `${height}px`
    this.card.style.borderRadius = `${radius}px`
    this.engine.refreshGeometry()
  }

  setText(text: string): void {
    if (this.textarea.value !== text) this.textarea.value = text
  }

  setBadge(text: string): void {
    this.badgeEl.textContent = text
  }

  applyConfig(config: AuraConfig, darkMode: boolean, seed: number, reducedMotion: boolean): void {
    this.engine.setSeed(seed)
    this.engine.setReducedMotion(reducedMotion)
    this.engine.setConfig(config, darkMode, 'preview', false)
  }

  setTargetPercent(percent: number, kind: TransitionKind = 'growth'): void {
    const ratio = Math.max(0, Math.min(1, percent / 100))
    this.serial += 1
    this.engine.setVisual(this.sessionId, {
      sessionId: this.sessionId,
      ratio,
      serial: this.serial,
      kind,
      confirmedCompaction: kind === 'compaction',
      stale: false,
      deltaTokens: null,
    })
  }

  setImmediatePercent(percent: number): void {
    const ratio = Math.max(0, Math.min(1, percent / 100))
    this.engine.setSession(this.sessionId)
    this.engine.setImmediateRatio(ratio)
    this.updateMeter(ratio)
  }

  renderNow(): void {
    this.engine.renderNow()
  }

  getPerformanceSnapshot(): RenderPerformanceSnapshot {
    return this.engine.getPerformanceSnapshot()
  }

  dispose(): void {
    this.engine.dispose()
  }
}
