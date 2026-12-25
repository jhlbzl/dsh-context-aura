import {
  CONFIG_LIMITS,
  CONFIG_SCHEMA_VERSION,
  DEFAULT_CONFIG,
  INTENSITY_PRESET_IDS,
  isHexColor,
  migrateLegacyConfig,
  normalizeHexColor,
  resolveAuraConfig,
  THEME_IDS,
  type ActivePresetState,
  type AuraConfig,
  type AuraThemeId,
  type IntensityPresetId,
} from '../config/defaults.ts'
import type { ThemePreset, VisualConfigEnvelope } from './types.ts'

export const DEFAULT_SEED = 202604

export interface IntensityPresetParameters {
  readonly intensity: number
  readonly maxPenetration: number
  readonly textureDensity: number
  readonly animationSpeed: number
  readonly startThreshold: number
  readonly responseGamma: number
  readonly ambientAnimation: boolean
}

/**
 * Per-theme calibrated Minimal / Balanced / Immersive intensity presets (Phase 4).
 * Each theme gets tailored parameters instead of a one-size-fits-all number set,
 * while strictly keeping central text clear even in Immersive mode.
 */
export const INTENSITY_PRESETS: Readonly<
  Record<IntensityPresetId, Readonly<Record<AuraThemeId, IntensityPresetParameters>>>
> = Object.freeze({
  minimal: Object.freeze({
    ink: {
      intensity: 50,
      maxPenetration: 40,
      textureDensity: 46,
      animationSpeed: 32,
      startThreshold: 15,
      responseGamma: 1.45,
      ambientAnimation: false,
    },
    crystal: {
      intensity: 54,
      maxPenetration: 40,
      textureDensity: 44,
      animationSpeed: 30,
      startThreshold: 15,
      responseGamma: 1.45,
      ambientAnimation: false,
    },
    gravity: {
      intensity: 58,
      maxPenetration: 42,
      textureDensity: 46,
      animationSpeed: 32,
      startThreshold: 15,
      responseGamma: 1.40,
      ambientAnimation: false,
    },
    tide: {
      intensity: 52,
      maxPenetration: 42,
      textureDensity: 42,
      animationSpeed: 32,
      startThreshold: 15,
      responseGamma: 1.45,
      ambientAnimation: false,
    },
  }),
  balanced: Object.freeze({
    ink: {
      intensity: 76,
      maxPenetration: 60,
      textureDensity: 64,
      animationSpeed: 46,
      startThreshold: 5,
      responseGamma: 1.25,
      ambientAnimation: true,
    },
    crystal: {
      intensity: 80,
      maxPenetration: 58,
      textureDensity: 64,
      animationSpeed: 42,
      startThreshold: 5,
      responseGamma: 1.25,
      ambientAnimation: true,
    },
    gravity: {
      intensity: 82,
      maxPenetration: 62,
      textureDensity: 68,
      animationSpeed: 48,
      startThreshold: 5,
      responseGamma: 1.20,
      ambientAnimation: true,
    },
    tide: {
      intensity: 78,
      maxPenetration: 64,
      textureDensity: 64,
      animationSpeed: 46,
      startThreshold: 5,
      responseGamma: 1.25,
      ambientAnimation: true,
    },
  }),
  immersive: Object.freeze({
    ink: {
      intensity: 94,
      maxPenetration: 82,
      textureDensity: 84,
      animationSpeed: 58,
      startThreshold: 0,
      responseGamma: 1.05,
      ambientAnimation: true,
    },
    crystal: {
      intensity: 94,
      maxPenetration: 80,
      textureDensity: 84,
      animationSpeed: 54,
      startThreshold: 0,
      responseGamma: 1.05,
      ambientAnimation: true,
    },
    gravity: {
      intensity: 96,
      maxPenetration: 82,
      textureDensity: 88,
      animationSpeed: 60,
      startThreshold: 0,
      responseGamma: 1.00,
      ambientAnimation: true,
    },
    tide: {
      intensity: 92,
      maxPenetration: 84,
      textureDensity: 84,
      animationSpeed: 56,
      startThreshold: 0,
      responseGamma: 1.05,
      ambientAnimation: true,
    },
  }),
})

export function applyIntensityPreset(config: AuraConfig, presetId: IntensityPresetId): AuraConfig {
  const params = INTENSITY_PRESETS[presetId][config.theme]
  return resolveAuraConfig({
    ...config,
    ...params,
  })
}

export function detectIntensityPreset(config: AuraConfig): ActivePresetState {
  for (const presetId of INTENSITY_PRESET_IDS) {
    const p = INTENSITY_PRESETS[presetId][config.theme]
    if (
      config.intensity === p.intensity
      && config.maxPenetration === p.maxPenetration
      && config.textureDensity === p.textureDensity
      && config.animationSpeed === p.animationSpeed
      && config.startThreshold === p.startThreshold
      && Math.abs(config.responseGamma - p.responseGamma) < 0.01
      && config.ambientAnimation === p.ambientAnimation
    ) {
      return presetId
    }
  }
  return 'custom'
}

/** Per-theme signature colors & Balanced defaults for comparison views & quick presets. */
export const THEME_DEFAULTS: Readonly<Record<AuraThemeId, Readonly<Partial<AuraConfig>>>> = Object.freeze({
  ink: Object.freeze({ theme: 'ink', color: '#C94456', ...INTENSITY_PRESETS.balanced.ink }),
  crystal: Object.freeze({ theme: 'crystal', color: '#3574B8', ...INTENSITY_PRESETS.balanced.crystal }),
  gravity: Object.freeze({ theme: 'gravity', color: '#7C5CC8', ...INTENSITY_PRESETS.balanced.gravity }),
  tide: Object.freeze({ theme: 'tide', color: '#1D9699', ...INTENSITY_PRESETS.balanced.tide }),
})

/** Curated recommended presets (usable in both Lab and Settings). */
export const VISUAL_PRESETS: readonly ThemePreset[] = Object.freeze([
  {
    id: 'cinnabar-ink',
    name: '玫瑰墨染',
    nameEn: 'Rose Ink',
    description: '温润宣纸晕染与湿边毛细沉淀，日常阅读清晰克制。',
    theme: 'ink',
    config: { ...THEME_DEFAULTS.ink, compactionAnimation: true, adaptiveTheme: true },
  },
  {
    id: 'glacial-crystal',
    name: '深海晶化',
    nameEn: 'Ocean Crystal',
    description: '多级非对称矿物枝晶与半透明晶面，压缩时尖端逐段消融。',
    theme: 'crystal',
    config: { ...THEME_DEFAULTS.crystal, compactionAnimation: true, adaptiveTheme: true },
  },
  {
    id: 'nebula-gravity',
    name: '雾紫引力场',
    nameEn: 'Mist Gravity',
    description: '沿距离场缓慢轨道漂移的微粒与极细场线，边缘致密轻盈。',
    theme: 'gravity',
    config: { ...THEME_DEFAULTS.gravity, compactionAnimation: true, adaptiveTheme: true },
  },
  {
    id: 'cerulean-tide',
    name: '翡翠潮汐',
    nameEn: 'Jade Tide',
    description: '五层半透明液态丝带与柔光前沿，随上下文涨潮推进、压缩退潮。',
    theme: 'tide',
    config: { ...THEME_DEFAULTS.tide, compactionAnimation: true, adaptiveTheme: true },
  },
  {
    id: 'graphite-minimal',
    name: '石墨极简',
    nameEn: 'Graphite Minimal',
    description: '低饱和石墨灰极简墨染，关闭持续动画，适合长时间专注科研与编码。',
    theme: 'ink',
    config: {
      theme: 'ink',
      color: '#5A6472',
      ...INTENSITY_PRESETS.minimal.ink,
      compactionAnimation: true,
      adaptiveTheme: true,
    },
  },
])

export function presetById(id: string): ThemePreset | undefined {
  return VISUAL_PRESETS.find(preset => preset.id === id)
}

export function configForPreset(id: string): AuraConfig {
  const preset = presetById(id)
  if (preset === undefined) return { ...DEFAULT_CONFIG }
  return resolveAuraConfig({ ...DEFAULT_CONFIG, ...preset.config })
}

/**
 * Export ONLY visual settings + schema version.
 * Never exports credentials, session IDs, user paths, or custom provider threshold rules.
 */
export function exportVisualConfig(config: AuraConfig, seed = config.seed): string {
  const safe = resolveAuraConfig(config)
  const envelope: VisualConfigEnvelope = {
    schema: 'dsh-context-aura/visual-config',
    version: CONFIG_SCHEMA_VERSION,
    config: {
      enabled: safe.enabled,
      theme: safe.theme,
      color: safe.color,
      intensity: safe.intensity,
      maxPenetration: safe.maxPenetration,
      textureDensity: safe.textureDensity,
      animationSpeed: safe.animationSpeed,
      startThreshold: safe.startThreshold,
      responseGamma: safe.responseGamma,
      compactionAnimation: safe.compactionAnimation,
      ambientAnimation: safe.ambientAnimation,
      adaptiveTheme: safe.adaptiveTheme,
      reducedMotion: safe.reducedMotion,
      showContextBadge: safe.showContextBadge,
    },
    seed: Number.isFinite(seed) ? Math.round(seed) : DEFAULT_SEED,
  }
  return JSON.stringify(envelope, null, 2)
}

export type ParseVisualConfigResult =
  | { readonly ok: true; readonly config: AuraConfig; readonly seed: number }
  | { readonly ok: false; readonly error: string }

/**
 * Strictly validate an imported JSON config string (supports schema v1 & v2 envelopes
 * or plain AuraConfig objects). Rejects unknown schema versions, invalid themes,
 * malformed HEX colors, out-of-range numbers, and non-boolean flags.
 */
export function parseVisualConfig(jsonText: string): ParseVisualConfigResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    return { ok: false, error: 'JSON 语法无效，请检查格式。' }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: '配置根节点必须是 JSON 对象。' }
  }
  const obj = parsed as Record<string, unknown>
  let rawConfig: Record<string, unknown>
  let seed = DEFAULT_SEED

  if (obj.schema !== undefined || obj.config !== undefined) {
    if (obj.schema !== undefined && obj.schema !== 'dsh-context-aura/visual-config') {
      return { ok: false, error: `不支持的配置 schema: ${String(obj.schema)}` }
    }
    if (obj.version !== undefined && obj.version !== 1 && obj.version !== 2) {
      return { ok: false, error: `不兼容的配置版本: v${String(obj.version)}（当前支持 v1 / v2）` }
    }
    if (typeof obj.config !== 'object' || obj.config === null || Array.isArray(obj.config)) {
      return { ok: false, error: '配置缺少合法的 config 对象。' }
    }
    rawConfig = migrateLegacyConfig(obj.config)
    if (obj.seed !== undefined) {
      if (typeof obj.seed !== 'number' || !Number.isFinite(obj.seed) || obj.seed < 1) {
        return { ok: false, error: 'seed 必须是大于等于 1 的有效数字。' }
      }
      seed = Math.round(obj.seed)
    }
  } else {
    rawConfig = migrateLegacyConfig(obj)
    if (typeof rawConfig.seed === 'number' && Number.isFinite(rawConfig.seed)) {
      seed = Math.round(rawConfig.seed)
    }
  }

  if (rawConfig.theme !== undefined && (typeof rawConfig.theme !== 'string' || !(THEME_IDS as readonly string[]).includes(rawConfig.theme))) {
    return { ok: false, error: `不支持的主题: ${String(rawConfig.theme)}（可选: ${THEME_IDS.join(', ')}）` }
  }
  if (rawConfig.color !== undefined && !isHexColor(rawConfig.color)) {
    return { ok: false, error: `无效的 HEX 颜色: ${String(rawConfig.color)}（需为 #RRGGBB）` }
  }
  const rangeChecks: Array<[string, number, number]> = [
    ['intensity', 0, 100],
    ['maxPenetration', 0, 100],
    ['textureDensity', 0, 100],
    ['animationSpeed', 0, 100],
    ['startThreshold', 0, 90],
    ['responseGamma', CONFIG_LIMITS.responseGamma.min, CONFIG_LIMITS.responseGamma.max],
  ]
  for (const [key, min, max] of rangeChecks) {
    const val = rawConfig[key]
    if (val !== undefined) {
      if (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > max) {
        return { ok: false, error: `参数 ${key} 超出合法范围 [${min}, ${max}]` }
      }
    }
  }
  const boolKeys = [
    'enabled',
    'compactionAnimation',
    'ambientAnimation',
    'adaptiveTheme',
    'reducedMotion',
    'showContextBadge',
  ] as const
  for (const key of boolKeys) {
    const val = rawConfig[key]
    if (val !== undefined && typeof val !== 'boolean') {
      return { ok: false, error: `参数 ${key} 必须是布尔值` }
    }
  }

  const normalizedInput = {
    ...rawConfig,
    seed,
    ...(typeof rawConfig.color === 'string' ? { color: normalizeHexColor(rawConfig.color) } : {}),
  }
  return {
    ok: true,
    config: resolveAuraConfig(normalizedInput),
    seed,
  }
}
