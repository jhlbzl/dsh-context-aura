import {
  COLOR_PRESETS,
  INTENSITY_PRESET_IDS,
  THEME_IDS,
  isHexColor,
  normalizeHexColor,
  type AuraConfig,
  type IntensityPresetId,
} from '../config/defaults.ts'
import {
  VISUAL_PRESETS,
  applyIntensityPreset,
  detectIntensityPreset,
  exportVisualConfig,
  parseVisualConfig,
} from '../visual/presets.ts'
import {
  COMPOSER_SIZE_PRESETS,
  THEME_LABELS,
  type ComposerSizePresetId,
  type LabState,
} from './state.ts'

const INTENSITY_PRESET_LABELS: Record<IntensityPresetId, { name: string; sub: string }> = {
  minimal: { name: '极简', sub: 'Minimal' },
  balanced: { name: '均衡', sub: 'Balanced' },
  immersive: { name: '沉浸', sub: 'Immersive' },
}

const COLOR_LABELS: Record<string, string> = {
  rose: '玫瑰红',
  ocean: '深海蓝',
  mist: '雾紫',
  jade: '翡翠青',
  amber: '琥珀金',
  graphite: '石墨灰',
}

export interface ControlsCallbacks {
  readonly onConfigChange: (patch: Partial<AuraConfig>) => void
  readonly onApplyPreset: (presetId: string) => void
  readonly onSeedChange: (seed: number) => void
  readonly onDarkModeChange: (dark: boolean) => void
  readonly onReducedMotionChange: (reduced: boolean) => void
  readonly onSizePreset: (presetId: ComposerSizePresetId) => void
  readonly onSizeChange: (width: number, height: number, radius: number) => void
  readonly onResetDefaults: () => void
  readonly onSaveLocal: () => void
  readonly onImportConfig: (config: AuraConfig, seed: number) => void
}

/**
 * Full real-time visual control panel. Every slider, toggle, color picker, size control,
 * preset selector, and JSON import/export control directly drives the live renderer.
 */
export class ControlsPanel {
  readonly root: HTMLDivElement
  private statusEl: HTMLSpanElement | null = null
  private importBox: HTMLDivElement | null = null
  private importArea: HTMLTextAreaElement | null = null
  private importError: HTMLParagraphElement | null = null

  constructor(private readonly callbacks: ControlsCallbacks) {
    this.root = document.createElement('div')
    this.root.className = 'lab-controls'
  }

  render(state: LabState): void {
    this.root.innerHTML = ''
    const { config } = state

    // 1. Recommended Presets
    const presetSec = this.section('推荐视觉预设')
    const presetGrid = document.createElement('div')
    presetGrid.className = 'lab-preset-list'
    for (const preset of VISUAL_PRESETS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'lab-preset-pill'
      btn.title = preset.description
      btn.innerHTML = `<span class="lab-dot" style="background:${preset.config.color}"></span><span>${preset.name}</span>`
      btn.addEventListener('click', () => this.callbacks.onApplyPreset(preset.id))
      presetGrid.appendChild(btn)
    }
    presetSec.appendChild(presetGrid)
    this.root.appendChild(presetSec)

    // 2. Four Built-in Themes
    const themeSec = this.section('视觉主题（颜色独立可选）')
    const themeGrid = document.createElement('div')
    themeGrid.className = 'lab-theme-grid'
    for (const id of THEME_IDS) {
      const meta = THEME_LABELS[id]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `lab-theme-btn${config.theme === id ? ' lab-theme-btn-active' : ''}`
      btn.innerHTML = `<strong>${meta.name}</strong><span>${meta.en}</span>`
      btn.addEventListener('click', () => this.callbacks.onConfigChange({ theme: id }))
      themeGrid.appendChild(btn)
    }
    themeSec.appendChild(themeGrid)
    this.root.appendChild(themeSec)

    // 3. Color Picker + Presets + HEX
    const colorSec = this.section('光晕颜色（6 色精选 + 自定义）')
    const colorRow = document.createElement('div')
    colorRow.className = 'lab-color-row'
    for (const preset of COLOR_PRESETS) {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.className = `lab-color-chip${config.color === preset.value ? ' lab-color-chip-active' : ''}`
      chip.innerHTML = `<span class="lab-dot" style="background:${preset.value}"></span>`
      chip.title = `${COLOR_LABELS[preset.id] ?? preset.id} (${preset.value})`
      chip.addEventListener('click', () => this.callbacks.onConfigChange({ color: preset.value }))
      colorRow.appendChild(chip)
    }
    const picker = document.createElement('input')
    picker.type = 'color'
    picker.className = 'lab-color-picker'
    picker.value = config.color.toLowerCase()
    picker.addEventListener('input', () => {
      this.callbacks.onConfigChange({ color: normalizeHexColor(picker.value) })
    })
    const hexInput = document.createElement('input')
    hexInput.type = 'text'
    hexInput.className = 'lab-hex-input'
    hexInput.maxLength = 7
    hexInput.value = config.color
    hexInput.spellcheck = false
    hexInput.addEventListener('change', () => {
      const v = hexInput.value.trim()
      if (isHexColor(v)) {
        this.callbacks.onConfigChange({ color: normalizeHexColor(v) })
      } else {
        hexInput.value = config.color
      }
    })
    colorRow.append(picker, hexInput)
    colorSec.appendChild(colorRow)
    this.root.appendChild(colorSec)

    // 3.5 Intensity Presets (Minimal / Balanced / Immersive + Custom badge)
    const activeIntensityPreset = detectIntensityPreset(config)
    const ipSec = this.section(
      activeIntensityPreset === 'custom'
        ? '视觉强度预设 · 当前：自定义'
        : '视觉强度预设（按主题独立校准）',
    )
    const ipRow = document.createElement('div')
    ipRow.className = 'lab-intensity-grid'
    for (const pid of INTENSITY_PRESET_IDS) {
      const meta = INTENSITY_PRESET_LABELS[pid]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `lab-theme-btn${activeIntensityPreset === pid ? ' lab-theme-btn-active' : ''}`
      btn.innerHTML = `<strong>${meta.name}</strong><span>${meta.sub}</span>`
      btn.addEventListener('click', () => {
        const next = applyIntensityPreset(config, pid)
        this.callbacks.onConfigChange({
          intensity: next.intensity,
          maxPenetration: next.maxPenetration,
          textureDensity: next.textureDensity,
          animationSpeed: next.animationSpeed,
          startThreshold: next.startThreshold,
          responseGamma: next.responseGamma,
          ambientAnimation: next.ambientAnimation,
        })
      })
      ipRow.appendChild(btn)
    }
    ipSec.appendChild(ipRow)
    this.root.appendChild(ipSec)

    // 4. Visual Sliders
    const paramSec = this.section('渲染与非线性映射参数')
    paramSec.append(
      this.sliderRow('特效强度', config.intensity, 0, 100, '%', v => this.callbacks.onConfigChange({ intensity: v })),
      this.sliderRow('最大渗透深度', config.maxPenetration, 0, 100, '%', v => this.callbacks.onConfigChange({ maxPenetration: v })),
      this.sliderRow('纹理密度', config.textureDensity, 0, 100, '%', v => this.callbacks.onConfigChange({ textureDensity: v })),
      this.sliderRow('动画速度', config.animationSpeed, 0, 100, '%', v => this.callbacks.onConfigChange({ animationSpeed: v })),
      this.sliderRow('开始阈值', config.startThreshold, 0, 90, '%', v => this.callbacks.onConfigChange({ startThreshold: v })),
      this.sliderRow('响应曲线 (Gamma)', config.responseGamma, 0.6, 2.4, '', v => this.callbacks.onConfigChange({ responseGamma: v }), 0.05),
    )

    // Seed row
    const seedRow = document.createElement('div')
    seedRow.className = 'lab-seed-row'
    seedRow.innerHTML = `<span class="lab-field-label">随机种子 (Seed)</span>`
    const seedControls = document.createElement('div')
    seedControls.className = 'lab-seed-controls'
    const seedInput = document.createElement('input')
    seedInput.type = 'number'
    seedInput.className = 'lab-seed-input'
    seedInput.value = String(state.seed)
    seedInput.addEventListener('change', () => {
      const n = Number(seedInput.value)
      if (Number.isFinite(n)) this.callbacks.onSeedChange(Math.round(n))
    })
    const randBtn = document.createElement('button')
    randBtn.type = 'button'
    randBtn.className = 'lab-btn lab-btn-sm'
    randBtn.textContent = '换一个'
    randBtn.addEventListener('click', () => {
      this.callbacks.onSeedChange(Math.floor(Math.random() * 900_000) + 100_000)
    })
    seedControls.append(seedInput, randBtn)
    seedRow.appendChild(seedControls)
    paramSec.appendChild(seedRow)

    // Toggles
    paramSec.append(
      this.toggleRow('持续环境动画', config.ambientAnimation, v => this.callbacks.onConfigChange({ ambientAnimation: v })),
      this.toggleRow('压缩回退动画', config.compactionAnimation, v => this.callbacks.onConfigChange({ compactionAnimation: v })),
      this.toggleRow('深浅色自适应', config.adaptiveTheme, v => this.callbacks.onConfigChange({ adaptiveTheme: v })),
      this.toggleRow('模拟减少动态效果', state.reducedMotion, v => this.callbacks.onReducedMotionChange(v)),
    )
    this.root.appendChild(paramSec)

    // 5. Appearance & Composer Geometry
    const geomSec = this.section('深浅色与输入框尺寸')
    geomSec.appendChild(
      this.toggleRow('深色模式（Dark Mode）', state.darkMode, v => this.callbacks.onDarkModeChange(v)),
    )
    const sizeRow = document.createElement('div')
    sizeRow.className = 'lab-size-presets'
    for (const sp of COMPOSER_SIZE_PRESETS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `lab-btn lab-btn-sm${state.sizePreset === sp.id ? ' lab-btn-active' : ''}`
      btn.textContent = sp.label
      btn.addEventListener('click', () => this.callbacks.onSizePreset(sp.id))
      sizeRow.appendChild(btn)
    }
    geomSec.appendChild(sizeRow)
    geomSec.append(
      this.sliderRow('输入框宽度', state.composerWidth, 320, 960, 'px', v => this.callbacks.onSizeChange(v, state.composerHeight, state.composerRadius)),
      this.sliderRow('输入框高度', state.composerHeight, 92, 280, 'px', v => this.callbacks.onSizeChange(state.composerWidth, v, state.composerRadius)),
      this.sliderRow('圆角半径', state.composerRadius, 8, 36, 'px', v => this.callbacks.onSizeChange(state.composerWidth, state.composerHeight, v)),
    )
    this.root.appendChild(geomSec)

    // 6. Config Import / Export / Local Save
    const ioSec = this.section('配置管理（JSON / 本地存储）')
    const ioRow = document.createElement('div')
    ioRow.className = 'lab-io-actions'

    const saveBtn = document.createElement('button')
    saveBtn.type = 'button'
    saveBtn.className = 'lab-btn lab-btn-sm'
    saveBtn.textContent = '保存到本地'
    saveBtn.addEventListener('click', () => {
      this.callbacks.onSaveLocal()
      this.flashStatus('已保存到浏览器本地存储')
    })

    const copyBtn = document.createElement('button')
    copyBtn.type = 'button'
    copyBtn.className = 'lab-btn lab-btn-sm'
    copyBtn.textContent = '复制 JSON'
    copyBtn.addEventListener('click', async () => {
      const json = exportVisualConfig(state.config, state.seed)
      try {
        await navigator.clipboard.writeText(json)
        this.flashStatus('配置 JSON 已复制到剪贴板')
      } catch {
        this.showImportBox(json)
        this.flashStatus('已展开 JSON 文本框，请手动复制')
      }
    })

    const dlBtn = document.createElement('button')
    dlBtn.type = 'button'
    dlBtn.className = 'lab-btn lab-btn-sm'
    dlBtn.textContent = '导出文件'
    dlBtn.addEventListener('click', () => {
      const json = exportVisualConfig(state.config, state.seed)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `context-aura-${state.config.theme}.json`
      a.click()
      URL.revokeObjectURL(url)
      this.flashStatus('已导出 JSON 配置文件')
    })

    const importBtn = document.createElement('button')
    importBtn.type = 'button'
    importBtn.className = 'lab-btn lab-btn-sm'
    importBtn.textContent = '导入 JSON'
    importBtn.addEventListener('click', () => {
      this.showImportBox(exportVisualConfig(state.config, state.seed))
    })

    const resetBtn = document.createElement('button')
    resetBtn.type = 'button'
    resetBtn.className = 'lab-btn lab-btn-sm lab-btn-danger'
    resetBtn.textContent = '恢复默认'
    resetBtn.addEventListener('click', () => {
      this.callbacks.onResetDefaults()
      this.flashStatus('已恢复默认配置')
    })

    ioRow.append(saveBtn, copyBtn, dlBtn, importBtn, resetBtn)
    ioSec.appendChild(ioRow)

    this.statusEl = document.createElement('span')
    this.statusEl.className = 'lab-io-status'
    ioSec.appendChild(this.statusEl)

    this.importBox = document.createElement('div')
    this.importBox.className = 'lab-import-box'
    this.importBox.hidden = true
    this.importArea = document.createElement('textarea')
    this.importArea.className = 'lab-import-textarea'
    this.importArea.rows = 8
    this.importError = document.createElement('p')
    this.importError.className = 'lab-import-error'
    const applyImportRow = document.createElement('div')
    applyImportRow.className = 'lab-io-actions'
    const applyBtn = document.createElement('button')
    applyBtn.type = 'button'
    applyBtn.className = 'lab-btn lab-btn-sm lab-btn-active'
    applyBtn.textContent = '校验并应用配置'
    applyBtn.addEventListener('click', () => {
      if (!this.importArea || !this.importError) return
      const res = parseVisualConfig(this.importArea.value)
      if (!res.ok) {
        this.importError.textContent = res.error
        return
      }
      this.importError.textContent = ''
      if (this.importBox) this.importBox.hidden = true
      this.callbacks.onImportConfig(res.config, res.seed)
      this.flashStatus('配置已导入并生效')
    })
    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'lab-btn lab-btn-sm'
    cancelBtn.textContent = '收起'
    cancelBtn.addEventListener('click', () => {
      if (this.importBox) this.importBox.hidden = true
    })
    applyImportRow.append(applyBtn, cancelBtn)
    this.importBox.append(this.importArea, this.importError, applyImportRow)
    ioSec.appendChild(this.importBox)

    this.root.appendChild(ioSec)
  }

  private showImportBox(initialJson: string): void {
    if (!this.importBox || !this.importArea || !this.importError) return
    this.importBox.hidden = false
    this.importArea.value = initialJson
    this.importError.textContent = ''
  }

  private flashStatus(message: string): void {
    if (!this.statusEl) return
    this.statusEl.textContent = message
  }

  private section(title: string): HTMLElement {
    const sec = document.createElement('section')
    sec.className = 'lab-control-section'
    const h = document.createElement('h3')
    h.className = 'lab-section-title'
    h.textContent = title
    sec.appendChild(h)
    return sec
  }

  private sliderRow(
    label: string,
    value: number,
    min: number,
    max: number,
    unit: string,
    onChange: (value: number) => void,
    step = 1,
  ): HTMLElement {
    const row = document.createElement('div')
    row.className = 'lab-slider-row'
    const head = document.createElement('div')
    head.className = 'lab-slider-head'
    const titleEl = document.createElement('span')
    titleEl.className = 'lab-field-label'
    titleEl.textContent = label
    const outEl = document.createElement('span')
    outEl.className = 'lab-field-val'
    const formatVal = (v: number) => step < 1 ? `${v.toFixed(2)}${unit}` : `${v}${unit}`
    outEl.textContent = formatVal(value)
    head.append(titleEl, outEl)

    const input = document.createElement('input')
    input.type = 'range'
    input.className = 'lab-range'
    input.min = String(min)
    input.max = String(max)
    input.step = String(step)
    input.value = String(value)
    input.addEventListener('input', () => {
      const next = Number(input.value)
      outEl.textContent = formatVal(next)
      onChange(next)
    })
    row.append(head, input)
    return row
  }

  private toggleRow(
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
  ): HTMLElement {
    const row = document.createElement('label')
    row.className = 'lab-toggle-row'
    const text = document.createElement('span')
    text.className = 'lab-field-label'
    text.textContent = label
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.className = 'lab-checkbox'
    input.checked = checked
    input.addEventListener('change', () => onChange(input.checked))
    row.append(text, input)
    return row
  }
}
