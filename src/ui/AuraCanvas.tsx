import { useEffect, useRef } from 'react'
import { AuraEngine, type AuraActivity } from '../renderer/AuraEngine.ts'
import type { AuraConfig } from '../config/defaults.ts'
import type { DisplayRatioRegistry, VisualTarget } from '../context/types.ts'

export interface AuraCanvasProps {
  readonly sessionId: string
  readonly visual: VisualTarget
  readonly config: AuraConfig
  readonly dark: boolean
  readonly activity?: AuraActivity
  /** Preview only: keep the preview alive even while the real overlay is disabled. */
  readonly forceActive?: boolean
  readonly registry?: DisplayRatioRegistry | null
  readonly onDisplayedRatioChange?: (displayedRatio: number) => void
  readonly className?: string
}

/**
 * Shared by the live DSH composer overlay and the settings preview.
 * Directly wraps the single unified `AuraEngine` shared with Context Aura Lab.
 */
export function AuraCanvas(props: AuraCanvasProps) {
  const {
    sessionId,
    visual,
    config,
    dark,
    activity = 'preview',
    forceActive = false,
    registry = null,
    onDisplayedRatioChange,
  } = props
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<AuraEngine | null>(null)
  const callbackRef = useRef(onDisplayedRatioChange)
  callbackRef.current = onDisplayedRatioChange

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    let lastReport = 0
    let engine: AuraEngine
    try {
      engine = new AuraEngine(canvas, {
        registry,
        seed: config.seed,
        onFrameUpdate: (displayedRatio) => {
          const cb = callbackRef.current
          if (cb === undefined) return
          const now = performance.now()
          if (now - lastReport >= 140) {
            lastReport = now
            cb(displayedRatio)
          }
        },
      })
    } catch (error) {
      console.error('[dsh-context-aura] failed to initialize renderer', error)
      return
    }
    engineRef.current = engine
    return () => {
      engine.dispose()
      if (engineRef.current === engine) engineRef.current = null
    }
  }, [registry])

  useEffect(() => {
    const engine = engineRef.current
    if (engine === null) return
    // Ordering matters: while disabled, a visual is only remembered. Enabling in
    // setConfig then starts the growth from zero toward this freshly recorded target.
    engine.setSeed(config.seed)
    engine.setSession(sessionId)
    engine.setVisual(sessionId, visual)
    engine.setConfig(config, dark, activity, forceActive)
  }, [sessionId, visual, config, dark, activity, forceActive])

  return (
    <canvas
      ref={canvasRef}
      className={props.className === undefined ? 'dsh-aura-canvas' : `dsh-aura-canvas ${props.className}`}
      data-dsh-context-aura="true"
      aria-hidden="true"
    />
  )
}
