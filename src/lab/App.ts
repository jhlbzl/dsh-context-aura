import {
  resolveAuraConfig,
  THEME_IDS,
  type AuraConfig,
  type AuraThemeId,
  type IntensityPresetId,
} from '../config/defaults.ts'
import type { TransitionKind } from '../context/types.ts'
import { applyIntensityPreset, configForPreset, parseVisualConfig } from '../visual/presets.ts'
import { ComposerPreview } from './ComposerPreview.ts'
import { ControlsPanel } from './Controls.ts'
import { ThemeComparisonView } from './ThemeComparison.ts'
import {
  COMPOSER_SIZE_PRESETS,
  LAB_STORAGE_KEY,
  THEME_LABELS,
  createInitialLabState,
  type ComposerSizePresetId,
  type LabState,
  type LabViewMode,
} from './state.ts'

const QUICK_LEVELS = [0, 25, 50, 75, 90, 100] as const

type DemoMode = 'none' | 'grow' | 'cycle'

export class ContextAuraLabApp {
  private state: LabState
  private readonly studioPreview: ComposerPreview
  private readonly controlsPanel: ControlsPanel
  private readonly comparisonView: ThemeComparisonView
  private readonly studioContainer: HTMLDivElement
  private readonly simSlider: HTMLInputElement
  private readonly targetOut: HTMLSpanElement
  private readonly displayedOut: HTMLSpanElement
  private readonly perfOut: HTMLSpanElement
  private readonly demoStatusOut: HTMLSpanElement
  private readonly navButtons = new Map<LabViewMode, HTMLButtonElement>()
  private readonly quickButtons = new Map<number, HTMLButtonElement>()
  private demoMode: DemoMode = 'none'
  private demoTimer: ReturnType<typeof setInterval> | null = null
  private compactTimer: ReturnType<typeof setTimeout> | null = null
  private perfTimer: ReturnType<typeof setInterval> | null = null

  constructor(private readonly mount: HTMLElement) {
    this.state = this.loadSavedState()
    this.mount.innerHTML = ''

    const shell = document.createElement('div')
    shell.className = 'lab-shell'

    // Top Header + View Navigation
    const header = document.createElement('header')
    header.className = 'lab-header'
    header.innerHTML = `
      <div class="lab-brand">
        <span class="lab-brand-dot"></span>
        <div>
          <h1>DSH Context Aura Lab</h1>
          <p>v0.4.0 独立视觉实验室 · 与 DSH 原生插件共享同一套 AuraEngine 渲染引擎与非线性映射配置</p>
        </div>
      </div>
    `
    const nav = document.createElement('nav')
    nav.className = 'lab-nav'
    const tabs: Array<[LabViewMode, string]> = [
      ['studio', '主实验室'],
      ['compare-themes', '四主题对比'],
      ['compare-progression', '七档生长梯度'],
      ['compare-presets', '三档预设对比'],
      ['settings-showcase', '设置页预览'],
    ]
    for (const [mode, label] of tabs) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'lab-nav-btn'
      btn.textContent = label
      btn.addEventListener('click', () => this.setView(mode))
      this.navButtons.set(mode, btn)
      nav.appendChild(btn)
    }

    const modeBtn = document.createElement('button')
    modeBtn.type = 'button'
    modeBtn.className = 'lab-btn lab-btn-sm'
    modeBtn.id = 'labHeaderThemeBtn'
    modeBtn.addEventListener('click', () => this.setDarkMode(!this.state.darkMode))
    nav.appendChild(modeBtn)
    header.appendChild(nav)

    // Main workspace
    const main = document.createElement('main')
    main.className = 'lab-main'

    // Studio Container (Stage + Controls Sidebar)
    this.studioContainer = document.createElement('div')
    this.studioContainer.className = 'lab-studio'

    const stageCol = document.createElement('div')
    stageCol.className = 'lab-stage-col'

    // Live Preview Stage
    const stageCard = document.createElement('section')
    stageCard.className = 'lab-stage-card'

    const stageHead = document.createElement('div')
    stageHead.className = 'lab-stage-head'
    const readoutGroup = document.createElement('div')
    readoutGroup.className = 'lab-readouts'
    this.targetOut = document.createElement('span')
    this.targetOut.className = 'lab-readout-pill'
    this.displayedOut = document.createElement('span')
    this.displayedOut.className = 'lab-readout-pill lab-readout-pill-accent'
    readoutGroup.append(this.targetOut, this.displayedOut)

    this.perfOut = document.createElement('span')
    this.perfOut.className = 'lab-perf-readout'
    stageHead.append(readoutGroup, this.perfOut)

    const canvasStage = document.createElement('div')
    canvasStage.className = 'lab-canvas-stage'

    this.studioPreview = new ComposerPreview({
      width: this.state.composerWidth,
      height: this.state.composerHeight,
      radius: this.state.composerRadius,
      text: this.state.sampleText,
      editable: true,
      seed: this.state.seed,
      onFrameUpdate: (displayedRatio, targetRatio) => {
        this.displayedOut.textContent = `动画显示 ${(displayedRatio * 100).toFixed(1)}%`
        this.targetOut.textContent = `目标占用 ${(targetRatio * 100).toFixed(0)}%`
      },
      onTextChange: (text) => {
        this.state.sampleText = text
      },
    })
    canvasStage.appendChild(this.studioPreview.root)
    stageCard.append(stageHead, canvasStage)

    // Context Simulator Panel
    const simCard = document.createElement('section')
    simCard.className = 'lab-sim-card'

    const simHead = document.createElement('div')
    simHead.className = 'lab-sim-head'
    simHead.innerHTML = '<h3>上下文模拟器（本地离线，不消耗 API Token）</h3>'
    this.demoStatusOut = document.createElement('span')
    this.demoStatusOut.className = 'lab-demo-status'
    simHead.appendChild(this.demoStatusOut)

    const sliderRow = document.createElement('div')
    sliderRow.className = 'lab-sim-slider-row'
    this.simSlider = document.createElement('input')
    this.simSlider.type = 'range'
    this.simSlider.className = 'lab-range lab-range-lg'
    this.simSlider.min = '0'
    this.simSlider.max = '100'
    this.simSlider.step = '1'
    this.simSlider.value = String(this.state.targetPercent)
    this.simSlider.addEventListener('input', () => {
      this.stopDemo()
      const next = Number(this.simSlider.value)
      const kind: TransitionKind = next >= this.state.targetPercent ? 'growth' : 'decrease'
      this.setTargetPercent(next, kind)
    })
    sliderRow.appendChild(this.simSlider)

    const quickRow = document.createElement('div')
    quickRow.className = 'lab-sim-btn-row'
    for (const lvl of QUICK_LEVELS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'lab-btn lab-btn-sm'
      btn.textContent = `${lvl}%`
      btn.addEventListener('click', () => {
        this.stopDemo()
        const kind: TransitionKind = lvl >= this.state.targetPercent ? 'growth' : 'decrease'
        this.setTargetPercent(lvl, kind)
      })
      this.quickButtons.set(lvl, btn)
      quickRow.appendChild(btn)
    }

    const opRow = document.createElement('div')
    opRow.className = 'lab-sim-btn-row'
    opRow.append(
      this.actionBtn('+10%', () => {
        this.stopDemo()
        this.setTargetPercent(Math.min(100, this.state.targetPercent + 10), 'growth')
      }),
      this.actionBtn('-10%', () => {
        this.stopDemo()
        this.setTargetPercent(Math.max(0, this.state.targetPercent - 10), 'decrease')
      }),
      this.actionBtn('模拟压缩 (85% → 25%)', () => this.triggerCompactionDemo(), 'lab-btn-primary'),
      this.actionBtn('模拟重置 (0%)', () => {
        this.stopDemo()
        this.setTargetPercent(0, 'decrease')
      }),
      this.actionBtn('自动增长演示', () => this.toggleDemo('grow')),
      this.actionBtn('增长 + 压缩循环', () => this.toggleDemo('cycle')),
      this.actionBtn('暂停演示', () => this.stopDemo()),
    )

    simCard.append(simHead, sliderRow, quickRow, opRow)
    stageCol.append(stageCard, simCard)

    // Sidebar Controls
    const sideCol = document.createElement('aside')
    sideCol.className = 'lab-side-col'
    this.controlsPanel = new ControlsPanel({
      onConfigChange: (patch) => this.updateConfig(patch),
      onApplyPreset: (presetId) => {
        this.state.config = configForPreset(presetId)
        this.state.compareTheme = this.state.config.theme
        this.syncAll()
        this.controlsPanel.render(this.state)
      },
      onSeedChange: (seed) => {
        this.state.seed = seed
        this.syncAll()
      },
      onDarkModeChange: (dark) => this.setDarkMode(dark),
      onReducedMotionChange: (reduced) => {
        this.state.reducedMotion = reduced
        this.syncAll()
      },
      onSizePreset: (presetId) => this.applySizePreset(presetId),
      onSizeChange: (w, h, r) => {
        this.state.composerWidth = w
        this.state.composerHeight = h
        this.state.composerRadius = r
        this.studioPreview.setGeometry(w, h, r)
      },
      onResetDefaults: () => {
        const fresh = createInitialLabState()
        this.state.config = fresh.config
        this.state.seed = fresh.seed
        this.state.reducedMotion = false
        this.syncAll()
        this.controlsPanel.render(this.state)
      },
      onSaveLocal: () => this.saveState(),
      onImportConfig: (config, seed) => {
        this.state.config = config
        this.state.seed = seed
        this.state.compareTheme = config.theme
        this.syncAll()
        this.controlsPanel.render(this.state)
      },
    })
    sideCol.appendChild(this.controlsPanel.root)
    this.studioContainer.append(stageCol, sideCol)

    // Comparison View Container
    this.comparisonView = new ThemeComparisonView({
      onChangeUnifiedColor: (unified) => {
        this.state.compareUnifiedColor = unified
        this.comparisonView.update(this.state)
      },
      onChangeCompareTheme: (theme) => {
        this.state.compareTheme = theme
        this.comparisonView.update(this.state)
      },
      onChangeOccupancy: (percent) => {
        this.state.targetPercent = percent
        this.simSlider.value = String(percent)
        this.comparisonView.update(this.state)
      },
      onConfigChange: (patch) => this.updateConfig(patch),
    })

    main.append(this.studioContainer, this.comparisonView.root)
    shell.append(header, main)
    this.mount.appendChild(shell)

    // Initial render
    this.controlsPanel.render(this.state)
    this.syncAll()
    this.studioPreview.setImmediatePercent(this.state.targetPercent)
    this.targetOut.textContent = `目标占用 ${this.state.targetPercent}%`
    this.displayedOut.textContent = `动画显示 ${this.state.targetPercent.toFixed(1)}%`

    this.perfTimer = setInterval(() => this.refreshPerfBadge(), 400)
    this.exposeAutomationBridge()
  }

  private actionBtn(label: string, onClick: () => void, extraClass = ''): HTMLButtonElement {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `lab-btn lab-btn-sm ${extraClass}`.trim()
    btn.textContent = label
    btn.addEventListener('click', onClick)
    return btn
  }

  private updateConfig(patch: Partial<AuraConfig>): void {
    const prevTheme = this.state.config.theme
    this.state.config = resolveAuraConfig({ ...this.state.config, ...patch })
    if (patch.theme !== undefined && patch.theme !== prevTheme) {
      this.state.compareTheme = patch.theme
      this.controlsPanel.render(this.state)
    } else if (
      patch.color !== undefined
      || patch.intensity !== undefined
      || patch.maxPenetration !== undefined
      || patch.textureDensity !== undefined
      || patch.responseGamma !== undefined
      || patch.startThreshold !== undefined
      || patch.ambientAnimation !== undefined
    ) {
      this.controlsPanel.render(this.state)
    }
    this.syncAll()
  }

  private setDarkMode(dark: boolean): void {
    this.state.darkMode = dark
    this.syncAll()
    this.controlsPanel.render(this.state)
  }

  private applySizePreset(presetId: ComposerSizePresetId): void {
    const preset = COMPOSER_SIZE_PRESETS.find(p => p.id === presetId)
    if (!preset) return
    this.state.sizePreset = preset.id
    this.state.composerWidth = preset.width
    this.state.composerHeight = preset.height
    this.state.composerRadius = preset.radius
    this.state.sampleText = preset.sampleText
    this.studioPreview.setGeometry(preset.width, preset.height, preset.radius)
    this.studioPreview.setText(preset.sampleText)
    this.controlsPanel.render(this.state)
  }

  private setView(view: LabViewMode): void {
    this.state.view = view
    this.syncAll()
  }

  private setTargetPercent(percent: number, kind: TransitionKind): void {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)))
    this.state.targetPercent = clamped
    this.simSlider.value = String(clamped)
    this.targetOut.textContent = `目标占用 ${clamped}%`
    this.updateQuickButtons()
    this.studioPreview.setTargetPercent(clamped, kind)
    if (this.state.view !== 'studio') {
      this.comparisonView.update(this.state)
    }
  }

  private triggerCompactionDemo(): void {
    this.stopDemo()
    if (this.state.targetPercent >= 80) {
      this.setTargetPercent(25, 'compaction')
      this.demoStatusOut.textContent = '正在演示压缩回退 → 25%'
      return
    }
    this.setTargetPercent(85, 'growth')
    this.demoStatusOut.textContent = '拉升至 85%，随后执行压缩回退…'
    this.compactTimer = setTimeout(() => {
      this.compactTimer = null
      this.setTargetPercent(25, 'compaction')
      this.demoStatusOut.textContent = '压缩回退中：85% → 25%'
    }, 650)
  }

  private toggleDemo(mode: Exclude<DemoMode, 'none'>): void {
    if (this.demoMode === mode) {
      this.stopDemo()
      return
    }
    this.stopDemo()
    this.demoMode = mode
    this.demoStatusOut.textContent = mode === 'grow' ? '自动增长演示中…' : '自动增长 + 压缩循环演示中…'
    let phase: 'growing' | 'compacting' = 'growing'
    if (this.state.targetPercent >= 95) this.setTargetPercent(0, 'decrease')
    this.demoTimer = setInterval(() => {
      if (this.demoMode === 'grow') {
        if (this.state.targetPercent >= 100) {
          this.stopDemo()
          this.demoStatusOut.textContent = '自动增长演示已完成（100%）'
          return
        }
        this.setTargetPercent(Math.min(100, this.state.targetPercent + 10), 'growth')
      } else {
        if (phase === 'growing') {
          if (this.state.targetPercent >= 85) {
            phase = 'compacting'
            this.setTargetPercent(25, 'compaction')
            this.demoStatusOut.textContent = '循环演示：上下文压缩 85% → 25%'
          } else {
            this.setTargetPercent(Math.min(85, this.state.targetPercent + 12), 'growth')
            this.demoStatusOut.textContent = `循环演示：上下文增长中 (${this.state.targetPercent}%)`
          }
        } else {
          phase = 'growing'
          this.setTargetPercent(37, 'growth')
        }
      }
    }, 1_100)
  }

  private stopDemo(): void {
    this.demoMode = 'none'
    if (this.demoTimer !== null) {
      clearInterval(this.demoTimer)
      this.demoTimer = null
    }
    if (this.compactTimer !== null) {
      clearTimeout(this.compactTimer)
      this.compactTimer = null
    }
    this.demoStatusOut.textContent = ''
  }

  private syncAll(): void {
    document.documentElement.dataset.theme = this.state.darkMode ? 'dark' : 'light'
    const headerThemeBtn = document.getElementById('labHeaderThemeBtn')
    if (headerThemeBtn) {
      headerThemeBtn.textContent = this.state.darkMode ? '☀ 切换浅色' : '☾ 切换深色'
    }

    for (const [mode, btn] of this.navButtons.entries()) {
      btn.classList.toggle('lab-nav-btn-active', mode === this.state.view)
    }

    const isStudio = this.state.view === 'studio'
    this.studioContainer.hidden = !isStudio
    this.comparisonView.root.hidden = isStudio

    this.studioPreview.setGeometry(
      this.state.composerWidth,
      this.state.composerHeight,
      this.state.composerRadius,
    )
    this.studioPreview.applyConfig(
      this.state.config,
      this.state.darkMode,
      this.state.seed,
      this.state.reducedMotion,
    )
    this.studioPreview.setBadge(`${THEME_LABELS[this.state.config.theme].name} · ${this.state.config.color}`)

    this.updateQuickButtons()
    this.comparisonView.update(this.state)
    this.refreshPerfBadge()
  }

  private updateQuickButtons(): void {
    for (const [lvl, btn] of this.quickButtons.entries()) {
      btn.classList.toggle('lab-btn-active', lvl === this.state.targetPercent)
    }
  }

  private refreshPerfBadge(): void {
    const p = this.studioPreview.getPerformanceSnapshot()
    this.perfOut.textContent = `${p.width}×${p.height} @${p.dpr}x · ${p.lastDrawMs.toFixed(2)}ms (avg ${p.avgDrawMs.toFixed(2)}ms) · ${p.primitiveCount} primitives`
  }

  private saveState(): void {
    try {
      localStorage.setItem(LAB_STORAGE_KEY, JSON.stringify({
        config: this.state.config,
        seed: this.state.seed,
        darkMode: this.state.darkMode,
      }))
    } catch {
      // Ignore storage quota / private mode errors.
    }
  }

  private loadSavedState(): LabState {
    const base = createInitialLabState()
    try {
      const raw = localStorage.getItem(LAB_STORAGE_KEY)
      if (!raw) return base
      const parsed = JSON.parse(raw) as { config?: unknown; seed?: unknown; darkMode?: unknown }
      if (parsed.config !== undefined) {
        const res = parseVisualConfig(JSON.stringify(parsed.config))
        if (res.ok) base.config = res.config
      }
      if (typeof parsed.seed === 'number' && Number.isFinite(parsed.seed)) {
        base.seed = Math.round(parsed.seed)
      }
      if (typeof parsed.darkMode === 'boolean') {
        base.darkMode = parsed.darkMode
      }
    } catch {
      // Ignore corrupt localStorage entries.
    }
    return base
  }

  /**
   * Automation & benchmark bridge for deterministic screenshot capture and real browser
   * performance profiling (no mock rendering — drives the real Lab & AuraEngine directly).
   */
  private exposeAutomationBridge(): void {
    const bridge = {
      setView: (view: LabViewMode) => {
        this.setView(view)
        this.studioPreview.renderNow()
        this.comparisonView.renderAllNow()
      },
      setDarkMode: (dark: boolean) => {
        this.setDarkMode(dark)
        this.studioPreview.renderNow()
        this.comparisonView.renderAllNow()
      },
      setConfig: (patch: Partial<AuraConfig>) => {
        this.updateConfig(patch)
        this.studioPreview.renderNow()
        this.comparisonView.renderAllNow()
      },
      applyIntensityPreset: (presetId: IntensityPresetId) => {
        const next = applyIntensityPreset(this.state.config, presetId)
        this.updateConfig({
          intensity: next.intensity,
          maxPenetration: next.maxPenetration,
          textureDensity: next.textureDensity,
          animationSpeed: next.animationSpeed,
          startThreshold: next.startThreshold,
          responseGamma: next.responseGamma,
          ambientAnimation: next.ambientAnimation,
        })
        this.studioPreview.renderNow()
        this.comparisonView.renderAllNow()
      },
      setCompareOptions: (opts: { theme?: AuraThemeId; unifiedColor?: boolean; percent?: number }) => {
        if (opts.theme !== undefined) this.state.compareTheme = opts.theme
        if (opts.unifiedColor !== undefined) this.state.compareUnifiedColor = opts.unifiedColor
        if (opts.percent !== undefined) {
          this.state.targetPercent = opts.percent
          this.simSlider.value = String(opts.percent)
        }
        this.comparisonView.update(this.state)
        this.comparisonView.renderAllNow()
      },
      setSizePreset: (id: ComposerSizePresetId) => {
        this.applySizePreset(id)
        this.studioPreview.engine.resetPerformanceCounters()
        this.studioPreview.renderNow()
        this.refreshPerfBadge()
      },
      setImmediatePercent: (percent: number) => {
        this.stopDemo()
        this.state.targetPercent = percent
        this.simSlider.value = String(percent)
        this.targetOut.textContent = `目标占用 ${percent}%`
        this.displayedOut.textContent = `动画显示 ${percent.toFixed(1)}%`
        this.studioPreview.setImmediatePercent(percent)
        this.studioPreview.renderNow()
        this.refreshPerfBadge()
      },
      triggerCompaction: (fromPercent = 85, toPercent = 25) => {
        this.stopDemo()
        this.studioPreview.setImmediatePercent(fromPercent)
        this.studioPreview.renderNow()
        this.setTargetPercent(toPercent, 'compaction')
      },
      getPerformance: () => this.studioPreview.getPerformanceSnapshot(),
      runBenchmark: async () => {
        this.setView('studio')
        this.applySizePreset('standard')

        const measureScenario = (frames: number, pctFn: (i: number) => number) => {
          this.studioPreview.engine.resetPerformanceCounters()
          const times: number[] = []
          for (let i = 0; i < frames; i++) {
            this.studioPreview.setImmediatePercent(pctFn(i))
            const t0 = performance.now()
            this.studioPreview.renderNow()
            times.push(performance.now() - t0)
          }
          const avgMs = times.reduce((a, b) => a + b, 0) / times.length
          const maxMs = Math.max(...times)
          const sorted = [...times].sort((a, b) => a - b)
          const p95Ms = sorted[Math.floor(sorted.length * 0.95)] ?? maxMs
          const snap = this.studioPreview.getPerformanceSnapshot()
          return {
            width: snap.width,
            height: snap.height,
            dpr: snap.dpr,
            avgDrawMs: Number(avgMs.toFixed(3)),
            p95DrawMs: Number(p95Ms.toFixed(3)),
            maxDrawMs: Number(maxMs.toFixed(3)),
            estimatedMaxFps: avgMs > 0.01 ? Math.min(240, Math.round(1000 / avgMs)) : 240,
            primitiveCount: snap.primitiveCount,
            cacheRebuilds: snap.cacheRebuilds,
          }
        }

        // Baseline: plugin disabled (enabled: false)
        this.updateConfig({ enabled: false })
        const baselineDisabled = measureScenario(20, () => 85)
        this.updateConfig({ enabled: true })

        const themes: Record<string, unknown> = {}
        for (const theme of THEME_IDS) {
          this.applySizePreset('standard')
          this.updateConfig({ theme, ambientAnimation: true, startThreshold: 5, responseGamma: 1.25 })
          this.studioPreview.setImmediatePercent(75)
          this.studioPreview.renderNow()

          const standardLow = measureScenario(20, () => 25)
          const standardHigh = measureScenario(30, i => (i < 15 ? 20 + i * 4.5 : 85 - (i - 15) * 4.0))

          this.applySizePreset('expanded')
          this.studioPreview.renderNow()
          const expandedHigh = measureScenario(20, () => 85)

          // Idle zero-redraw verification when ambientAnimation is OFF
          this.applySizePreset('standard')
          this.updateConfig({ ambientAnimation: false })
          this.studioPreview.setImmediatePercent(75)
          this.studioPreview.renderNow()
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          const beforeIdle = this.studioPreview.getPerformanceSnapshot().drawCount
          await new Promise(resolve => setTimeout(resolve, 260))
          const afterIdle = this.studioPreview.getPerformanceSnapshot().drawCount

          themes[theme] = {
            standardLow,
            standardHigh,
            expandedHigh,
            idleDrawsWithAmbientOff: afterIdle - beforeIdle,
          }
        }

        // 50x rapid theme switch stress test
        this.applySizePreset('standard')
        const switchStart = performance.now()
        for (let i = 0; i < 50; i++) {
          const theme = THEME_IDS[i % THEME_IDS.length]!
          this.updateConfig({ theme, ambientAnimation: true })
          this.studioPreview.renderNow()
        }
        const themeSwitch50xMs = Number((performance.now() - switchStart).toFixed(2))

        // Settings showcase mount/unmount x10 lifecycle check
        const settingsStart = performance.now()
        for (let i = 0; i < 10; i++) {
          this.setView('settings-showcase')
          this.comparisonView.renderAllNow()
          this.setView('studio')
          this.studioPreview.renderNow()
        }
        const settingsToggle10xMs = Number((performance.now() - settingsStart).toFixed(2))

        const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory
        return {
          measuredAt: new Date().toISOString(),
          userAgent: navigator.userAgent,
          devicePixelRatio: window.devicePixelRatio || 1,
          baselineDisabled,
          themes,
          themeSwitch50xMs,
          settingsToggle10xMs,
          jsHeapUsedMB: perfMem ? Number((perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
        }
      },
    }
    ;(window as unknown as { __AURA_LAB__?: typeof bridge }).__AURA_LAB__ = bridge
  }

  dispose(): void {
    this.stopDemo()
    if (this.perfTimer !== null) clearInterval(this.perfTimer)
    this.studioPreview.dispose()
    this.comparisonView.dispose()
  }
}
