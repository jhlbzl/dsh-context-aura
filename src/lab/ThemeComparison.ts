import {
  COLOR_PRESETS,
  DEFAULT_CONFIG,
  INTENSITY_PRESET_IDS,
  THEME_IDS,
  type AuraConfig,
  type AuraThemeId,
  type IntensityPresetId,
} from '../config/defaults.ts'
import {
  THEME_DEFAULTS,
  applyIntensityPreset,
  detectIntensityPreset,
} from '../visual/presets.ts'
import { UnifiedVisualRenderer } from '../visual/renderer.ts'
import { ComposerPreview } from './ComposerPreview.ts'
import { THEME_LABELS, type LabState } from './state.ts'

const PROGRESSION_LEVELS = [0, 10, 25, 50, 75, 90, 100] as const

const INTENSITY_META: Record<IntensityPresetId, { name: string; en: string; desc: string }> = {
  minimal: { name: '极简', en: 'Minimal', desc: '低透明度与浅渗透，关闭持续动画，适合长时间专注编码与阅读。' },
  balanced: { name: '均衡', en: 'Balanced', desc: '默认推荐：克制而清晰的上下文渗透反馈，兼顾视觉层次与性能。' },
  immersive: { name: '沉浸', en: 'Immersive', desc: '更丰富的边缘纹理细节与渗透深度，同时严格保护中央正文可读性。' },
}

const COLOR_ZH: Record<string, string> = {
  rose: '玫瑰红',
  ocean: '深海蓝',
  mist: '雾紫',
  jade: '翡翠青',
  amber: '琥珀金',
  graphite: '石墨灰',
}

export interface ThemeComparisonCallbacks {
  readonly onChangeUnifiedColor: (unified: boolean) => void
  readonly onChangeCompareTheme: (theme: AuraThemeId) => void
  readonly onChangeOccupancy: (percent: number) => void
  readonly onConfigChange?: (patch: Partial<AuraConfig>) => void
}

type ComparisonMode = 'compare-themes' | 'compare-progression' | 'compare-presets' | 'settings-showcase'

/**
 * Multi-mode visual inspection & settings showcase reusing the exact production
 * `AuraEngine` and `UnifiedVisualRenderer`:
 * 1. Four-Theme Overview (`compare-themes`)
 * 2. Seven-Stage Progression (`compare-progression`: 0/10/25/50/75/90/100%)
 * 3. Three-Preset Comparison (`compare-presets`: Minimal / Balanced / Immersive)
 * 4. Settings Panel Showcase (`settings-showcase`: v0.4.0 DSH native settings preview + 2×2 real canvas theme cards)
 */
export class ThemeComparisonView {
  readonly root: HTMLDivElement
  private previews: ComposerPreview[] = []
  private thumbnailCanvases = new Map<AuraThemeId, HTMLCanvasElement>()
  private currentMode: ComparisonMode | null = null
  private currentTheme: AuraThemeId | null = null
  private currentUnified: boolean | null = null

  constructor(private readonly callbacks: ThemeComparisonCallbacks) {
    this.root = document.createElement('div')
    this.root.className = 'lab-compare-root'
  }

  update(state: LabState): void {
    if (state.view === 'studio') {
      this.clearPreviews()
      this.root.innerHTML = ''
      this.currentMode = null
      return
    }

    const mode = state.view as ComparisonMode
    const needsRebuild = this.currentMode !== mode
      || ((mode === 'compare-progression' || mode === 'compare-presets') && this.currentTheme !== state.compareTheme)
      || (mode === 'compare-themes' && this.currentUnified !== state.compareUnifiedColor)

    if (needsRebuild) {
      this.buildDom(state, mode)
    }
    this.syncEngines(state)
  }

  private buildDom(state: LabState, mode: ComparisonMode): void {
    this.clearPreviews()
    this.thumbnailCanvases.clear()
    this.root.innerHTML = ''
    this.currentMode = mode
    this.currentTheme = state.compareTheme
    this.currentUnified = state.compareUnifiedColor

    if (mode === 'settings-showcase') {
      this.buildSettingsShowcase(state)
      return
    }

    const bar = document.createElement('div')
    bar.className = 'lab-compare-bar'

    if (mode === 'compare-themes') {
      const titleWrap = document.createElement('div')
      titleWrap.innerHTML = `
        <h2 class="lab-compare-title">四主题结构对比</h2>
        <p class="lab-compare-sub">同一上下文占用率下并行观察四种程序化视觉结构（全部由正式 AuraEngine 实时驱动）。</p>
      `
      const controls = document.createElement('div')
      controls.className = 'lab-compare-controls'

      const occWrap = document.createElement('label')
      occWrap.className = 'lab-inline-slider'
      occWrap.innerHTML = `<span>占用率</span><input type="range" min="0" max="100" step="1" value="${state.targetPercent}" /><strong>${state.targetPercent}%</strong>`
      const occInput = occWrap.querySelector('input')!
      const occOut = occWrap.querySelector('strong')!
      occInput.addEventListener('input', () => {
        const val = Number(occInput.value)
        occOut.textContent = `${val}%`
        this.callbacks.onChangeOccupancy(val)
      })

      const unifiedBtn = document.createElement('button')
      unifiedBtn.type = 'button'
      unifiedBtn.className = `lab-btn${state.compareUnifiedColor ? ' lab-btn-active' : ''}`
      unifiedBtn.textContent = state.compareUnifiedColor ? '同色对比（当前颜色）' : '各自推荐色'
      unifiedBtn.addEventListener('click', () => {
        this.callbacks.onChangeUnifiedColor(!state.compareUnifiedColor)
      })

      controls.append(occWrap, unifiedBtn)
      bar.append(titleWrap, controls)
      this.root.appendChild(bar)

      const grid = document.createElement('div')
      grid.className = 'lab-compare-grid-2x2'

      for (const theme of THEME_IDS) {
        const meta = THEME_LABELS[theme]
        const tile = document.createElement('div')
        tile.className = 'lab-compare-tile'
        tile.setAttribute('data-compare-theme', theme)

        const head = document.createElement('div')
        head.className = 'lab-compare-tile-head'
        head.innerHTML = `
          <div>
            <strong>${meta.name}</strong>
            <span class="lab-en-tag">${meta.en}</span>
          </div>
          <span class="lab-compare-tile-desc">${meta.desc}</span>
        `
        const preview = new ComposerPreview({
          width: 470,
          height: 118,
          radius: state.composerRadius,
          text: `${meta.name}（${meta.en}）— 上下文占用 ${state.targetPercent}% 时的边缘视觉结构与中心正文清晰度验证。`,
          editable: false,
          compact: true,
          badgeText: `${meta.name} · ${state.targetPercent}%`,
          seed: state.seed,
        })
        tile.append(head, preview.root)
        grid.appendChild(tile)
        this.previews.push(preview)
      }
      this.root.appendChild(grid)
    } else if (mode === 'compare-progression') {
      const meta = THEME_LABELS[state.compareTheme]
      const titleWrap = document.createElement('div')
      titleWrap.innerHTML = `
        <h2 class="lab-compare-title">${meta.name}（${meta.en}）— 七档生长连续性对比</h2>
        <p class="lab-compare-sub">同时展示 0% / 10% / 25% / 50% / 75% / 90% / 100% 静态状态，检查非线性响应曲线、生长连续性与高占用可读性。</p>
      `
      const switcher = this.buildThemeSwitcher(state.compareTheme)
      bar.append(titleWrap, switcher)
      this.root.appendChild(bar)

      const stack = document.createElement('div')
      stack.className = 'lab-compare-progression-list'

      for (const level of PROGRESSION_LEVELS) {
        const row = document.createElement('div')
        row.className = 'lab-progression-row'
        const label = document.createElement('div')
        label.className = 'lab-progression-label'
        const desc = level === 0
          ? '还原原生'
          : level === 10
            ? '初现微痕'
            : level === 25
              ? '克制边缘'
              : level === 50
                ? '积累感知'
                : level === 75
                  ? '明显渗透'
                  : level === 90
                    ? '高载预警'
                    : '满载压力'
        label.innerHTML = `<strong>${level}%</strong><span>${desc}</span>`

        const preview = new ComposerPreview({
          width: 680,
          height: 92,
          radius: state.composerRadius,
          text: `${meta.name} · 占用率 ${level}% — 验证输入框圆角连续性、非线性响应曲线以及中央正文对比度。`,
          editable: false,
          compact: true,
          badgeText: `${meta.en} · ${level}%`,
          seed: state.seed,
        })
        row.append(label, preview.root)
        stack.appendChild(row)
        this.previews.push(preview)
      }
      this.root.appendChild(stack)
    } else if (mode === 'compare-presets') {
      const meta = THEME_LABELS[state.compareTheme]
      const titleWrap = document.createElement('div')
      titleWrap.innerHTML = `
        <h2 class="lab-compare-title">${meta.name}（${meta.en}）— 三档视觉强度预设对比</h2>
        <p class="lab-compare-sub">在同一占用率与同一颜色下对比「极简 Minimal / 均衡 Balanced / 沉浸 Immersive」三档预设的实际渗透表现。</p>
      `
      const controls = document.createElement('div')
      controls.className = 'lab-compare-controls'

      const occWrap = document.createElement('label')
      occWrap.className = 'lab-inline-slider'
      occWrap.innerHTML = `<span>占用率</span><input type="range" min="0" max="100" step="1" value="${state.targetPercent}" /><strong>${state.targetPercent}%</strong>`
      const occInput = occWrap.querySelector('input')!
      const occOut = occWrap.querySelector('strong')!
      occInput.addEventListener('input', () => {
        const val = Number(occInput.value)
        occOut.textContent = `${val}%`
        this.callbacks.onChangeOccupancy(val)
      })
      controls.append(occWrap, this.buildThemeSwitcher(state.compareTheme))
      bar.append(titleWrap, controls)
      this.root.appendChild(bar)

      const grid = document.createElement('div')
      grid.className = 'lab-compare-presets-grid'

      for (const pid of INTENSITY_PRESET_IDS) {
        const pMeta = INTENSITY_META[pid]
        const tile = document.createElement('div')
        tile.className = 'lab-compare-tile'
        tile.setAttribute('data-compare-preset', pid)

        const head = document.createElement('div')
        head.className = 'lab-compare-tile-head'
        head.innerHTML = `
          <div>
            <strong>${pMeta.name}</strong>
            <span class="lab-en-tag">${pMeta.en}</span>
          </div>
          <span class="lab-compare-tile-desc">${pMeta.desc}</span>
        `
        const preview = new ComposerPreview({
          width: 390,
          height: 122,
          radius: state.composerRadius,
          text: `${pMeta.name}模式（${pMeta.en}）— 上下文 ${state.targetPercent}% 时的边缘渗透层次与正文可读性验证。`,
          editable: false,
          compact: true,
          badgeText: `${pMeta.name} · ${state.targetPercent}%`,
          seed: state.seed,
        })
        const metricsLine = document.createElement('div')
        metricsLine.className = 'lab-preset-metrics'
        metricsLine.setAttribute('data-preset-metrics', pid)

        tile.append(head, preview.root, metricsLine)
        grid.appendChild(tile)
        this.previews.push(preview)
      }
      this.root.appendChild(grid)
    }
  }

  private buildSettingsShowcase(state: LabState): void {
    const shell = document.createElement('div')
    shell.className = 'lab-settings-showcase'

    // 1. Compact Header + Master Toggle
    const header = document.createElement('div')
    header.className = 'lab-sc-header'
    header.innerHTML = `
      <div class="lab-sc-header-left">
        <div class="lab-sc-title-row">
          <h2>上下文光晕</h2>
          <span class="lab-sc-version">v0.4.0</span>
        </div>
        <p>根据当前会话真实上下文占用率，在原生聊天输入框四周呈现自然生长与消退的视觉光晕。</p>
      </div>
      <div class="lab-sc-master-switch">
        <span>启用特效</span>
        <span class="lab-sc-pill-on">已开启</span>
      </div>
    `

    // 2. Top Live Interactive Preview
    const previewSec = document.createElement('div')
    previewSec.className = 'lab-sc-section'
    previewSec.innerHTML = `
      <div class="lab-sc-sec-head">
        <strong>实时视觉预览</strong>
        <span class="lab-sc-sec-hint">复用正式 AuraEngine 渲染器 · 预览数据与真实会话完全隔离</span>
      </div>
    `
    const previewStage = document.createElement('div')
    previewStage.className = 'lab-sc-preview-stage'
    const livePreview = new ComposerPreview({
      width: 640,
      height: 112,
      radius: 18,
      text: '正在与 DeepSeek Harness 讨论架构重构方案——随着上下文积累，光晕从圆角边缘向内部自然渗透，压缩后平滑消退。',
      editable: false,
      compact: true,
      badgeText: `${THEME_LABELS[state.config.theme].name} · ${state.targetPercent}%`,
      seed: state.seed,
    })
    previewStage.appendChild(livePreview.root)
    this.previews.push(livePreview)

    const previewQuick = document.createElement('div')
    previewQuick.className = 'lab-sc-preview-bar'
    const quickLevels = [0, 25, 50, 75, 100]
    for (const lv of quickLevels) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `lab-btn lab-btn-sm${state.targetPercent === lv ? ' lab-btn-active' : ''}`
      btn.textContent = `${lv}%`
      btn.addEventListener('click', () => this.callbacks.onChangeOccupancy(lv))
      previewQuick.appendChild(btn)
    }
    const growTag = document.createElement('span')
    growTag.className = 'lab-sc-action-chip'
    growTag.textContent = '模拟增长 +15%'
    const compTag = document.createElement('span')
    compTag.className = 'lab-sc-action-chip'
    compTag.textContent = '模拟压缩 85%→25%'
    previewQuick.append(growTag, compTag)
    previewSec.append(previewStage, previewQuick)

    // 3. 2x2 Real-Canvas Static Theme Cards
    const cardsSec = document.createElement('div')
    cardsSec.className = 'lab-sc-section'
    cardsSec.setAttribute('data-showcase-theme-cards', 'true')
    cardsSec.innerHTML = `
      <div class="lab-sc-sec-head">
        <strong>视觉主题（2×2 真实渲染静态缩略图）</strong>
        <span class="lab-sc-sec-hint">缩略图由 UnifiedVisualRenderer 单帧静态生成，零持续 rAF 开销</span>
      </div>
    `
    const cardsGrid = document.createElement('div')
    cardsGrid.className = 'lab-sc-theme-grid'

    for (const tid of THEME_IDS) {
      const meta = THEME_LABELS[tid]
      const card = document.createElement('button')
      card.type = 'button'
      card.className = `lab-sc-theme-card${state.config.theme === tid ? ' lab-sc-theme-card-active' : ''}`
      card.setAttribute('data-card-theme', tid)
      card.addEventListener('click', () => {
        this.callbacks.onConfigChange?.({ theme: tid })
      })

      const thumbWrap = document.createElement('div')
      thumbWrap.className = 'lab-sc-thumb-frame'
      const canvas = document.createElement('canvas')
      canvas.className = 'lab-sc-thumb-canvas'
      const mockText = document.createElement('div')
      mockText.className = 'lab-sc-thumb-lines'
      mockText.innerHTML = '<span></span><span></span>'
      thumbWrap.append(canvas, mockText)
      this.thumbnailCanvases.set(tid, canvas)

      const info = document.createElement('div')
      info.className = 'lab-sc-theme-info'
      info.innerHTML = `
        <div class="lab-sc-theme-title-row">
          <strong>${meta.name}</strong>
          <span>${meta.en}</span>
          ${state.config.theme === tid ? '<em class="lab-sc-selected-tag">当前选中</em>' : ''}
        </div>
        <p>${meta.desc}</p>
      `
      card.append(thumbWrap, info)
      cardsGrid.appendChild(card)
    }
    cardsSec.appendChild(cardsGrid)

    // 4. Color Palette (6 calibrated colors) + Intensity Presets (3 levels)
    const bottomRow = document.createElement('div')
    bottomRow.className = 'lab-sc-two-col'

    const colorCard = document.createElement('div')
    colorCard.className = 'lab-sc-section'
    colorCard.innerHTML = `
      <div class="lab-sc-sec-head">
        <strong>光晕颜色（与主题独立）</strong>
        <span class="lab-sc-sec-hint">HEX ${state.config.color}</span>
      </div>
    `
    const swatches = document.createElement('div')
    swatches.className = 'lab-sc-swatch-grid'
    for (const preset of COLOR_PRESETS) {
      const sw = document.createElement('button')
      sw.type = 'button'
      sw.className = `lab-sc-swatch${state.config.color === preset.value ? ' lab-sc-swatch-active' : ''}`
      sw.innerHTML = `<span class="lab-dot" style="background:${preset.value}"></span><span>${COLOR_ZH[preset.id] ?? preset.id}</span>`
      sw.addEventListener('click', () => this.callbacks.onConfigChange?.({ color: preset.value }))
      swatches.appendChild(sw)
    }
    colorCard.appendChild(swatches)

    const activePreset = detectIntensityPreset(state.config)
    const presetCard = document.createElement('div')
    presetCard.className = 'lab-sc-section'
    presetCard.innerHTML = `
      <div class="lab-sc-sec-head">
        <strong>视觉强度预设</strong>
        <span class="lab-sc-sec-hint">${activePreset === 'custom' ? '当前：自定义' : `当前：${INTENSITY_META[activePreset].name}`}</span>
      </div>
    `
    const presetRow = document.createElement('div')
    presetRow.className = 'lab-sc-preset-row'
    for (const pid of INTENSITY_PRESET_IDS) {
      const pMeta = INTENSITY_META[pid]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `lab-sc-preset-btn${activePreset === pid ? ' lab-sc-preset-btn-active' : ''}`
      btn.innerHTML = `<strong>${pMeta.name}</strong><span>${pMeta.en}</span>`
      btn.addEventListener('click', () => {
        const next = applyIntensityPreset(state.config, pid)
        this.callbacks.onConfigChange?.({
          intensity: next.intensity,
          maxPenetration: next.maxPenetration,
          textureDensity: next.textureDensity,
          animationSpeed: next.animationSpeed,
          startThreshold: next.startThreshold,
          responseGamma: next.responseGamma,
          ambientAnimation: next.ambientAnimation,
        })
      })
      presetRow.appendChild(btn)
    }
    presetCard.appendChild(presetRow)

    bottomRow.append(colorCard, presetCard)

    // 5. Collapsed Advanced Settings summary strip
    const advFooter = document.createElement('div')
    advFooter.className = 'lab-sc-advanced-bar'
    advFooter.innerHTML = `
      <strong>▸ 高级设置（默认折叠）</strong>
      <span>精细滑块 · 响应曲线 γ=${state.config.responseGamma.toFixed(2)} · 供应商参考阈值 · 配置 JSON 导入导出 · 诊断开关</span>
    `

    shell.append(header, previewSec, cardsSec, bottomRow, advFooter)
    this.root.appendChild(shell)
  }

  private buildThemeSwitcher(activeTheme: AuraThemeId): HTMLDivElement {
    const switcher = document.createElement('div')
    switcher.className = 'lab-compare-controls'
    for (const theme of THEME_IDS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `lab-btn${theme === activeTheme ? ' lab-btn-active' : ''}`
      btn.textContent = THEME_LABELS[theme].name
      btn.addEventListener('click', () => {
        this.callbacks.onChangeCompareTheme(theme)
      })
      switcher.appendChild(btn)
    }
    return switcher
  }

  private renderThumbnails(state: LabState): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = 280
    const height = 84
    const borderRadius = 14
    const renderer = new UnifiedVisualRenderer()
    try {
      for (const tid of THEME_IDS) {
        const canvas = this.thumbnailCanvases.get(tid)
        if (!canvas) continue
        canvas.width = Math.round(width * dpr)
        canvas.height = Math.round(height * dpr)
        canvas.style.width = `${width}px`
        canvas.style.height = `${height}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) continue
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, width, height)

        const def = THEME_DEFAULTS[tid]
        renderer.render(
          ctx,
          {
            usageRatio: 0.78,
            displayedRatio: 0.78,
            width,
            height,
            borderRadius,
            theme: tid,
            color: state.compareUnifiedColor ? state.config.color : (def.color ?? DEFAULT_CONFIG.color),
            intensity: Math.min(100, (def.intensity ?? DEFAULT_CONFIG.intensity) + 6),
            penetration: def.maxPenetration ?? DEFAULT_CONFIG.maxPenetration,
            textureDensity: def.textureDensity ?? DEFAULT_CONFIG.textureDensity,
            animationSpeed: def.animationSpeed ?? DEFAULT_CONFIG.animationSpeed,
            startThreshold: def.startThreshold ?? DEFAULT_CONFIG.startThreshold,
            responseGamma: def.responseGamma ?? DEFAULT_CONFIG.responseGamma,
            ambientAnimation: false,
            compactionAnimation: false,
            adaptiveTheme: true,
            darkMode: state.darkMode,
            seed: state.seed,
            reducedMotion: true,
            time: 0,
          },
        )
      }
    } finally {
      renderer.dispose()
    }
  }

  private syncEngines(state: LabState): void {
    if (state.view === 'compare-themes') {
      const occInput = this.root.querySelector<HTMLInputElement>('.lab-inline-slider input')
      const occOut = this.root.querySelector<HTMLElement>('.lab-inline-slider strong')
      if (occInput && Number(occInput.value) !== state.targetPercent) {
        occInput.value = String(state.targetPercent)
      }
      if (occOut) occOut.textContent = `${state.targetPercent}%`

      THEME_IDS.forEach((theme, idx) => {
        const preview = this.previews[idx]
        if (!preview) return
        const themeCfg: AuraConfig = state.compareUnifiedColor
          ? { ...state.config, theme }
          : { ...state.config, ...THEME_DEFAULTS[theme], theme }
        preview.setGeometry(470, 118, state.composerRadius)
        preview.applyConfig(themeCfg, state.darkMode, state.seed, state.reducedMotion)
        preview.setImmediatePercent(state.targetPercent)
        preview.setBadge(`${THEME_LABELS[theme].name} · ${themeCfg.color} · ${state.targetPercent}%`)
        preview.setText(`${THEME_LABELS[theme].name}（${THEME_LABELS[theme].en}）— 占用率 ${state.targetPercent}%，颜色 ${themeCfg.color}，中央正文保持清晰可读。`)
      })
    } else if (state.view === 'compare-progression') {
      const themeCfg: AuraConfig = { ...state.config, theme: state.compareTheme }
      PROGRESSION_LEVELS.forEach((level, idx) => {
        const preview = this.previews[idx]
        if (!preview) return
        preview.setGeometry(680, 92, state.composerRadius)
        preview.applyConfig(themeCfg, state.darkMode, state.seed, state.reducedMotion)
        preview.setImmediatePercent(level)
      })
    } else if (state.view === 'compare-presets') {
      const occInput = this.root.querySelector<HTMLInputElement>('.lab-inline-slider input')
      const occOut = this.root.querySelector<HTMLElement>('.lab-inline-slider strong')
      if (occInput && Number(occInput.value) !== state.targetPercent) {
        occInput.value = String(state.targetPercent)
      }
      if (occOut) occOut.textContent = `${state.targetPercent}%`

      const baseCfg: AuraConfig = { ...state.config, theme: state.compareTheme }
      INTENSITY_PRESET_IDS.forEach((pid, idx) => {
        const preview = this.previews[idx]
        if (!preview) return
        const presetCfg = applyIntensityPreset(baseCfg, pid)
        preview.setGeometry(390, 122, state.composerRadius)
        preview.applyConfig(presetCfg, state.darkMode, state.seed, state.reducedMotion)
        preview.setImmediatePercent(state.targetPercent)
        preview.setBadge(`${INTENSITY_META[pid].name} · ${state.targetPercent}%`)
        const mEl = this.root.querySelector<HTMLElement>(`[data-preset-metrics="${pid}"]`)
        if (mEl) {
          mEl.textContent = `强度 ${presetCfg.intensity}% · 渗透 ${presetCfg.maxPenetration}% · 密度 ${presetCfg.textureDensity}% · 阈值 ${presetCfg.startThreshold}% · γ=${presetCfg.responseGamma.toFixed(2)} · 持续动画 ${presetCfg.ambientAnimation ? '开' : '关'}`
        }
      })
    } else if (state.view === 'settings-showcase') {
      const preview = this.previews[0]
      if (preview) {
        preview.setGeometry(640, 112, 18)
        preview.applyConfig(state.config, state.darkMode, state.seed, state.reducedMotion)
        preview.setImmediatePercent(state.targetPercent)
        preview.setBadge(`${THEME_LABELS[state.config.theme].name} · ${state.config.color} · ${state.targetPercent}%`)
      }
      this.renderThumbnails(state)
    }
  }

  renderAllNow(): void {
    for (const p of this.previews) p.renderNow()
  }

  private clearPreviews(): void {
    for (const p of this.previews) p.dispose()
    this.previews = []
  }

  dispose(): void {
    this.clearPreviews()
  }
}
