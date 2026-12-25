import type { AuraConfig, AuraThemeId } from '../config/defaults.ts'
import type { CornerRadii } from '../effects/geometry.ts'

/**
 * Standardized, DSH-independent input state for the Context Aura visual engine.
 * Shared identically by Context Aura Lab, DSH composer overlay, and static theme thumbnails.
 */
export interface VisualState {
  readonly usageRatio: number
  readonly displayedRatio: number
  readonly width: number
  readonly height: number
  readonly borderRadius: number | CornerRadii
  readonly theme: AuraThemeId
  readonly color: string
  readonly intensity: number
  readonly penetration: number
  readonly textureDensity: number
  readonly animationSpeed: number
  readonly startThreshold: number
  readonly responseGamma?: number
  readonly ambientAnimation: boolean
  readonly compactionAnimation: boolean
  readonly adaptiveTheme: boolean
  readonly darkMode: boolean
  readonly seed: number
  readonly reducedMotion: boolean
  readonly time: number
}

export interface RenderPerformanceSnapshot {
  readonly width: number
  readonly height: number
  readonly dpr: number
  readonly theme: AuraThemeId
  readonly lastDrawMs: number
  readonly avgDrawMs: number
  readonly maxDrawMs: number
  readonly drawCount: number
  readonly primitiveCount: number
  readonly cacheRebuilds: number
  readonly displayedRatio: number
  readonly targetRatio: number
}

export interface ThemePreset {
  readonly id: string
  readonly name: string
  readonly nameEn: string
  readonly description: string
  readonly theme: AuraThemeId
  readonly config: Partial<AuraConfig>
}

/**
 * Sanitized visual-only configuration export envelope.
 * Deliberately excludes credentials, session IDs, paths, or private custom thresholds.
 */
export interface VisualConfigEnvelope {
  readonly schema: 'dsh-context-aura/visual-config'
  readonly version: 1 | 2
  readonly config: Pick<
    AuraConfig,
    | 'enabled'
    | 'theme'
    | 'color'
    | 'intensity'
    | 'maxPenetration'
    | 'textureDensity'
    | 'animationSpeed'
    | 'startThreshold'
    | 'responseGamma'
    | 'compactionAnimation'
    | 'ambientAnimation'
    | 'adaptiveTheme'
    | 'reducedMotion'
    | 'showContextBadge'
  >
  readonly seed?: number
}
