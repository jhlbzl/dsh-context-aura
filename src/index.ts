import Schema from '@deepseek-ai/schemastery'
import { COLOR_PRESETS, CONFIG_LIMITS, DEFAULT_CONFIG, THEME_IDS } from './config/defaults.ts'

const percent = (fallback: number, max = 100) =>
  Schema.number().step(1).min(0).max(max).default(fallback).volatile()

/**
 * Host-visible configuration (v0.4.0).
 * Every field is volatile so the browser half receives live synced updates
 * and the renderer never needs a DSH restart to apply settings.
 */
export const Config = Schema.object({
  enabled: Schema.boolean().default(DEFAULT_CONFIG.enabled).volatile(),
  theme: Schema.union([...THEME_IDS]).default(DEFAULT_CONFIG.theme).volatile(),
  color: Schema.string()
    .pattern(/^#[0-9a-fA-F]{6}$/)
    .default(DEFAULT_CONFIG.color)
    .volatile(),
  intensity: percent(DEFAULT_CONFIG.intensity),
  maxPenetration: percent(DEFAULT_CONFIG.maxPenetration),
  textureDensity: percent(DEFAULT_CONFIG.textureDensity),
  animationSpeed: percent(DEFAULT_CONFIG.animationSpeed),
  startThreshold: percent(DEFAULT_CONFIG.startThreshold, 90),
  responseGamma: Schema.number()
    .step(0.05)
    .min(CONFIG_LIMITS.responseGamma.min)
    .max(CONFIG_LIMITS.responseGamma.max)
    .default(DEFAULT_CONFIG.responseGamma)
    .volatile(),
  compactionAnimation: Schema.boolean().default(DEFAULT_CONFIG.compactionAnimation).volatile(),
  ambientAnimation: Schema.boolean().default(DEFAULT_CONFIG.ambientAnimation).volatile(),
  adaptiveTheme: Schema.boolean().default(DEFAULT_CONFIG.adaptiveTheme).volatile(),
  reducedMotion: Schema.boolean().default(DEFAULT_CONFIG.reducedMotion).volatile(),
  showContextBadge: Schema.boolean().default(DEFAULT_CONFIG.showContextBadge).volatile(),
  showDiagnostics: Schema.boolean().default(DEFAULT_CONFIG.showDiagnostics).volatile(),
  customThresholdsEnabled: Schema.boolean().default(DEFAULT_CONFIG.customThresholdsEnabled).volatile(),
  customThresholds: Schema.string().default(DEFAULT_CONFIG.customThresholds).volatile(),
  seed: Schema.number()
    .step(1)
    .min(CONFIG_LIMITS.seed.min)
    .max(CONFIG_LIMITS.seed.max)
    .default(DEFAULT_CONFIG.seed)
    .volatile(),
})

/** The Host half owns only configuration. All rendering lives in the browser half. */
export function apply(): void {}

export const __test = { COLOR_PRESETS }
