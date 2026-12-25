export const THEME_IDS = ['ink', 'crystal', 'gravity', 'tide'] as const
export type AuraThemeId = (typeof THEME_IDS)[number]

export const INTENSITY_PRESET_IDS = ['minimal', 'balanced', 'immersive'] as const
export type IntensityPresetId = (typeof INTENSITY_PRESET_IDS)[number]
export type ActivePresetState = IntensityPresetId | 'custom'

export const DEFAULT_VISUAL_SEED = 202604
export const CONFIG_SCHEMA_VERSION = 2

export interface AuraConfig {
  enabled: boolean
  theme: AuraThemeId
  color: string
  intensity: number
  maxPenetration: number
  textureDensity: number
  animationSpeed: number
  startThreshold: number
  /** Nonlinear response curve exponent (gamma) in [0.60, 2.40]. Higher = quieter low occupancy. */
  responseGamma: number
  compactionAnimation: boolean
  ambientAnimation: boolean
  adaptiveTheme: boolean
  /** Explicit user reduced-motion override (OS prefers-reduced-motion is always respected too). */
  reducedMotion: boolean
  /** Optional non-intrusive context % readout badge on the composer for accessibility. */
  showContextBadge: boolean
  /** Optional collapsible diagnostics & isolated simulation panel inside Settings. */
  showDiagnostics: boolean
  /** Optional user-defined per-provider/model visual reference thresholds (default off). */
  customThresholdsEnabled: boolean
  /** Line-separated rules such as `workbuddy=25000` or `workbuddy/claude-sonnet=30000`. */
  customThresholds: string
  seed: number
}

export const DEFAULT_CONFIG: Readonly<AuraConfig> = Object.freeze({
  enabled: true,
  theme: 'ink',
  color: '#C94456',
  intensity: 76,
  maxPenetration: 60,
  textureDensity: 64,
  animationSpeed: 46,
  startThreshold: 5,
  responseGamma: 1.25,
  compactionAnimation: true,
  ambientAnimation: true,
  adaptiveTheme: true,
  reducedMotion: false,
  showContextBadge: false,
  showDiagnostics: false,
  customThresholdsEnabled: false,
  customThresholds: '',
  seed: DEFAULT_VISUAL_SEED,
})

export type AuraConfigKey = keyof AuraConfig

export const CONFIG_FIELDS: readonly AuraConfigKey[] = [
  'enabled',
  'theme',
  'color',
  'intensity',
  'maxPenetration',
  'textureDensity',
  'animationSpeed',
  'startThreshold',
  'responseGamma',
  'compactionAnimation',
  'ambientAnimation',
  'adaptiveTheme',
  'reducedMotion',
  'showContextBadge',
  'showDiagnostics',
  'customThresholdsEnabled',
  'customThresholds',
  'seed',
]

export const CONFIG_LIMITS = Object.freeze({
  intensity: { min: 0, max: 100 },
  maxPenetration: { min: 0, max: 100 },
  textureDensity: { min: 0, max: 100 },
  animationSpeed: { min: 0, max: 100 },
  startThreshold: { min: 0, max: 90 },
  responseGamma: { min: 0.6, max: 2.4 },
  seed: { min: 1, max: 999_999_999 },
})

export type NumericConfigKey =
  | 'intensity'
  | 'maxPenetration'
  | 'textureDensity'
  | 'animationSpeed'
  | 'startThreshold'
  | 'responseGamma'

export type BooleanConfigKey =
  | 'enabled'
  | 'compactionAnimation'
  | 'ambientAnimation'
  | 'adaptiveTheme'
  | 'reducedMotion'
  | 'showContextBadge'
  | 'showDiagnostics'
  | 'customThresholdsEnabled'

export interface ColorPreset {
  readonly id: 'rose' | 'ocean' | 'mist' | 'jade' | 'amber' | 'graphite'
  readonly value: string
}

/** Six visually calibrated Phase 4 presets balanced across both light and dark DSH themes. */
export const COLOR_PRESETS: readonly ColorPreset[] = Object.freeze([
  { id: 'rose', value: '#C94456' },
  { id: 'ocean', value: '#3574B8' },
  { id: 'mist', value: '#7C5CC8' },
  { id: 'jade', value: '#1D9699' },
  { id: 'amber', value: '#C4842D' },
  { id: 'graphite', value: '#5A6472' },
])

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** Whether a value is a six-digit RGB HEX color. */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value)
}

export function normalizeHexColor(value: string): string {
  return value.toUpperCase()
}

function isThemeId(value: unknown): value is AuraThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value)
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean'
}

function intOr(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  if (value < min || value > max) return fallback
  return Math.round(value)
}

function floatOr(value: unknown, fallback: number, min: number, max: number, precision = 2): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  if (value < min || value > max) return fallback
  const factor = Math.pow(10, precision)
  return Math.round(value * factor) / factor
}

/** Sanitize user-entered threshold text without retaining arbitrary huge blobs. */
export function sanitizeCustomThresholdsText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\r\n/g, '\n').slice(0, 2000)
}

/**
 * Migrate legacy config shapes (v0.0.1-alpha / v0.3.0 / Phase 2 Lab aliases) into
 * the current v0.4.0 AuraConfig without losing user preferences or throwing.
 */
export function migrateLegacyConfig(input: unknown): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {}
  const raw = input as Record<string, unknown>
  const migrated: Record<string, unknown> = { ...raw }
  if (migrated.maxPenetration === undefined && typeof raw.penetration === 'number') {
    migrated.maxPenetration = raw.penetration
  }
  return migrated
}

/**
 * Turn an untrusted, legacy, or partially synced config into a complete, safe v0.4.0 config.
 */
export function resolveAuraConfig(input: unknown): AuraConfig {
  const raw = migrateLegacyConfig(input)
  return {
    enabled: isBoolean(raw.enabled) ? raw.enabled : DEFAULT_CONFIG.enabled,
    theme: isThemeId(raw.theme) ? raw.theme : DEFAULT_CONFIG.theme,
    color: isHexColor(raw.color) ? normalizeHexColor(raw.color) : DEFAULT_CONFIG.color,
    intensity: intOr(raw.intensity, DEFAULT_CONFIG.intensity, 0, 100),
    maxPenetration: intOr(raw.maxPenetration, DEFAULT_CONFIG.maxPenetration, 0, 100),
    textureDensity: intOr(raw.textureDensity, DEFAULT_CONFIG.textureDensity, 0, 100),
    animationSpeed: intOr(raw.animationSpeed, DEFAULT_CONFIG.animationSpeed, 0, 100),
    startThreshold: intOr(raw.startThreshold, DEFAULT_CONFIG.startThreshold, 0, 90),
    responseGamma: floatOr(
      raw.responseGamma,
      DEFAULT_CONFIG.responseGamma,
      CONFIG_LIMITS.responseGamma.min,
      CONFIG_LIMITS.responseGamma.max,
    ),
    compactionAnimation: isBoolean(raw.compactionAnimation) ? raw.compactionAnimation : DEFAULT_CONFIG.compactionAnimation,
    ambientAnimation: isBoolean(raw.ambientAnimation) ? raw.ambientAnimation : DEFAULT_CONFIG.ambientAnimation,
    adaptiveTheme: isBoolean(raw.adaptiveTheme) ? raw.adaptiveTheme : DEFAULT_CONFIG.adaptiveTheme,
    reducedMotion: isBoolean(raw.reducedMotion) ? raw.reducedMotion : DEFAULT_CONFIG.reducedMotion,
    showContextBadge: isBoolean(raw.showContextBadge) ? raw.showContextBadge : DEFAULT_CONFIG.showContextBadge,
    showDiagnostics: isBoolean(raw.showDiagnostics) ? raw.showDiagnostics : DEFAULT_CONFIG.showDiagnostics,
    customThresholdsEnabled: isBoolean(raw.customThresholdsEnabled)
      ? raw.customThresholdsEnabled
      : DEFAULT_CONFIG.customThresholdsEnabled,
    customThresholds: sanitizeCustomThresholdsText(raw.customThresholds),
    seed: intOr(raw.seed, DEFAULT_CONFIG.seed, CONFIG_LIMITS.seed.min, CONFIG_LIMITS.seed.max),
  }
}

export function sameAuraConfig(left: AuraConfig, right: AuraConfig): boolean {
  return CONFIG_FIELDS.every(field => left[field] === right[field])
}

/** Build the persisted mutation for restoring every field to the schema default. */
export function resetConfigOperations(): Array<{ op: 'unset'; path: [AuraConfigKey] }> {
  return CONFIG_FIELDS.map(field => ({ op: 'unset', path: [field] }))
}
