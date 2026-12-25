import { DEFAULT_CONFIG, type AuraConfig, type AuraThemeId } from '../config/defaults.ts'
import { DEFAULT_SEED } from '../visual/presets.ts'

export type LabViewMode =
  | 'studio'
  | 'compare-themes'
  | 'compare-progression'
  | 'compare-presets'
  | 'settings-showcase'

export type ComposerSizePresetId = 'standard' | 'expanded' | 'narrow' | 'wide'

export interface ComposerSizePreset {
  readonly id: ComposerSizePresetId
  readonly label: string
  readonly width: number
  readonly height: number
  readonly radius: number
  readonly sampleText: string
}

export const COMPOSER_SIZE_PRESETS: readonly ComposerSizePreset[] = [
  {
    id: 'standard',
    label: '标准输入框',
    width: 680,
    height: 122,
    radius: 20,
    sampleText: '请结合当前会话上下文，重构渲染引擎的距离场模块并补充边界测试用例。',
  },
  {
    id: 'expanded',
    label: '多行展开',
    width: 680,
    height: 224,
    radius: 20,
    sampleText:
      '请帮我对比以下四套视觉渲染方案的性能与文字可读性：\n1. 墨染：基于圆角矩形 SDF 与二维 Domain-Warped fBm 扩散场，模拟宣纸毛细边缘；\n2. 晶化：三级非对称矿物枝晶与微裂纹；\n3. 引力场：沿距离场等势线缓慢轨道漂移的微粒与极细场线；\n4. 潮汐：多层半透明液态色带与柔光前沿。\n请重点检查高占用率下中央正文的对比度是否始终清晰。',
  },
  {
    id: 'narrow',
    label: '窄窗口',
    width: 390,
    height: 136,
    radius: 18,
    sampleText: '窄窗口下的圆角自适应与边缘渗透测试，确保四角无断裂、控件不重叠。',
  },
  {
    id: 'wide',
    label: '宽窗口',
    width: 900,
    height: 124,
    radius: 22,
    sampleText: '宽屏模式下的输入框测试：检查左右渗透带宽上限是否克制，避免拉伸成色块。',
  },
]

export const THEME_LABELS: Record<AuraThemeId, { name: string; en: string; desc: string }> = {
  ink: {
    name: '墨染',
    en: 'Ink Diffusion',
    desc: 'SDF + Domain-Warped fBm 宣纸扩散场与湿边毛细沉淀',
  },
  crystal: {
    name: '晶化',
    en: 'Crystallization',
    desc: '多级非对称矿物枝晶、半透明晶面与边缘微裂纹',
  },
  gravity: {
    name: '引力场',
    en: 'Gravity Field',
    desc: '距离场约束轨道微粒池、Curl 缓流与微弱等势场线',
  },
  tide: {
    name: '潮汐',
    en: 'Tidal Flow',
    desc: '五层半透明液态色带、柔化羽边与前沿微光弯月',
  },
}

export interface LabState {
  view: LabViewMode
  config: AuraConfig
  seed: number
  darkMode: boolean
  reducedMotion: boolean
  targetPercent: number
  composerWidth: number
  composerHeight: number
  composerRadius: number
  sizePreset: ComposerSizePresetId
  sampleText: string
  compareUnifiedColor: boolean
  compareTheme: AuraThemeId
}

export const LAB_STORAGE_KEY = 'dsh-context-aura-lab:v4'

export function createInitialLabState(): LabState {
  const std = COMPOSER_SIZE_PRESETS[0]!
  return {
    view: 'studio',
    config: {
      ...DEFAULT_CONFIG,
    },
    seed: DEFAULT_SEED,
    darkMode: false,
    reducedMotion: false,
    targetPercent: 60,
    composerWidth: std.width,
    composerHeight: std.height,
    composerRadius: std.radius,
    sizePreset: 'standard',
    sampleText: std.sampleText,
    compareUnifiedColor: true,
    compareTheme: 'ink',
  }
}
