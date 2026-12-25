import { useEffect, useRef } from 'react'
import type { AuraConfig, AuraThemeId } from '../config/defaults.ts'
import { UnifiedVisualRenderer } from '../visual/renderer.ts'

export interface ThemeThumbnailProps {
  readonly theme: AuraThemeId
  readonly config: AuraConfig
  readonly dark: boolean
}

const THUMB_W = 196
const THUMB_H = 56
const THUMB_RADIUS = 13

/**
 * Real static thumbnail rendered once per visual change using the production
 * `UnifiedVisualRenderer` at 74% occupancy. Uses ZERO requestAnimationFrame loops.
 */
export function ThemeThumbnail({ theme, config, dark }: ThemeThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const ctx = canvas.getContext('2d')
    if (ctx === null) return
    const dpr = Math.max(1, Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1))
    canvas.width = Math.round(THUMB_W * dpr)
    canvas.height = Math.round(THUMB_H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, THUMB_W, THUMB_H)

    const renderer = new UnifiedVisualRenderer()
    try {
      renderer.render(ctx, {
        usageRatio: 0.74,
        displayedRatio: 0.74,
        width: THUMB_W,
        height: THUMB_H,
        borderRadius: THUMB_RADIUS,
        theme,
        color: config.color,
        intensity: Math.max(62, config.intensity),
        penetration: Math.max(52, config.maxPenetration),
        textureDensity: Math.max(55, config.textureDensity),
        animationSpeed: config.animationSpeed,
        startThreshold: 0,
        responseGamma: config.responseGamma,
        ambientAnimation: false,
        compactionAnimation: false,
        adaptiveTheme: config.adaptiveTheme,
        darkMode: dark,
        seed: config.seed,
        reducedMotion: true,
        time: 0,
      })
    } finally {
      renderer.dispose()
    }
  }, [
    theme,
    config.color,
    config.intensity,
    config.maxPenetration,
    config.textureDensity,
    config.animationSpeed,
    config.responseGamma,
    config.adaptiveTheme,
    config.seed,
    dark,
  ])

  return (
    <div className={`dsh-aura-thumb${dark ? ' dsh-aura-thumb-dark' : ' dsh-aura-thumb-light'}`} aria-hidden="true">
      <canvas ref={canvasRef} className="dsh-aura-thumb-canvas" />
      <span className="dsh-aura-thumb-line" />
      <span className="dsh-aura-thumb-line dsh-aura-thumb-line-short" />
    </div>
  )
}
