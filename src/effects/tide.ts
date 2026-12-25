import type { EffectFrame, EffectRenderer } from './base.ts'
import { rgba, type Rgb } from './color.ts'
import { reachAtPoint, RoundedPerimeter, type PerimeterPoint } from './geometry.ts'
import { fbm2D } from './noise.ts'
import { clamp } from '../utils/math.ts'

interface TideLayerSpec {
  readonly factor: number
  readonly alpha: number
  readonly speed: number
  readonly phase: number
  readonly warpScale: number
  readonly highlight: boolean
}

const TIDE_LAYERS: readonly TideLayerSpec[] = [
  { factor: 1.00, alpha: 0.062, speed: 0.15, phase: 0.0, warpScale: 0.26, highlight: true },
  { factor: 0.79, alpha: 0.080, speed: 0.21, phase: 1.7, warpScale: 0.22, highlight: false },
  { factor: 0.59, alpha: 0.098, speed: -0.18, phase: 3.1, warpScale: 0.19, highlight: true },
  { factor: 0.40, alpha: 0.106, speed: 0.24, phase: 4.5, warpScale: 0.16, highlight: false },
  { factor: 0.22, alpha: 0.102, speed: -0.22, phase: 5.8, warpScale: 0.13, highlight: false },
]

interface TideLayout {
  readonly key: string
  readonly perimeter: RoundedPerimeter
  readonly samples: PerimeterPoint[]
  readonly baseReach: Float32Array
  readonly staticNoise: Float32Array
  readonly cyclesA: number
  readonly cyclesB: number
}

function layoutKey(frame: EffectFrame): string {
  return [
    Math.round(frame.width),
    Math.round(frame.height),
    frame.radii.map(r => Math.round(r)).join(','),
    frame.config.textureDensity,
    frame.seed,
  ].join(':')
}

function buildLayout(frame: EffectFrame): TideLayout {
  const { width, height, radii, mapping, seed } = frame
  const perimeter = new RoundedPerimeter(width, height, radii)
  const sampleCount = Math.max(108, Math.min(360, Math.ceil(perimeter.length / 6.0)))
  const samples = perimeter.sampleEven(sampleCount)
  const baseReach = new Float32Array(sampleCount)
  const staticNoise = new Float32Array(sampleCount)

  // Constrain corner curvature depth so inward offset normals around rounded corners
  // NEVER cross each other or self-intersect even at 100% maxPenetration!
  const halfH = height * 0.44
  const halfW = width * 0.44
  const maxSafeCorner = Math.min(halfH, halfW)

  for (let i = 0; i < sampleCount; i++) {
    const p = samples[i]!
    const rawReach = reachAtPoint(p, mapping.bandX, mapping.bandY)
    // Smoothly cap inward normal offset near corner arcs where |nx| and |ny| are both large.
    const cornerness = Math.abs(p.nx * p.ny) * 2
    const cornerCap = maxSafeCorner * (1 - 0.18 * cornerness)
    baseReach[i] = Math.min(rawReach, cornerCap)
    staticNoise[i] = fbm2D(p.x * 0.012, p.y * 0.012, seed + 131, 3) - 0.5
  }

  const shortest = Math.max(1, Math.min(width, height))
  const cyclesA = clamp(Math.round(perimeter.length / Math.max(190, shortest * 2.1)), 3, 9)
  const cyclesB = Math.max(cyclesA + 2, Math.round(cyclesA * 1.7))
  return { key: layoutKey(frame), perimeter, samples, baseReach, staticNoise, cyclesA, cyclesB }
}

function layerColor(layerIndex: number, dark: boolean, palette: EffectFrame['palette']): Rgb {
  if (layerIndex === 0) return palette.soft
  if (layerIndex === 1) return palette.mid
  if (layerIndex === 2) return palette.mid
  if (layerIndex === 3) return palette.edge
  return dark ? palette.bright : palette.base
}

/**
 * Push a perimeter point inward while strictly clamping to stay on its side of the
 * box centerlines, mathematically preventing any corner loop self-intersection.
 */
function safeInwardPoint(
  p: PerimeterPoint,
  depth: number,
  width: number,
  height: number,
): [number, number] {
  const cx = width * 0.5
  const cy = height * 0.5
  let x = p.x + p.nx * depth
  let y = p.y + p.ny * depth
  const padX = Math.min(18, width * 0.08)
  const padY = Math.min(14, height * 0.14)
  if (p.nx > 0.01) x = Math.min(x, cx - padX)
  else if (p.nx < -0.01) x = Math.max(x, cx + padX)
  if (p.ny > 0.01) y = Math.min(y, cy - padY)
  else if (p.ny < -0.01) y = Math.max(y, cy + padY)
  return [x, y]
}

function traceSmoothRibbon(
  ctx: CanvasRenderingContext2D,
  samples: readonly PerimeterPoint[],
  innerX: Float32Array,
  innerY: Float32Array,
): void {
  const n = samples.length
  ctx.beginPath()
  for (let i = 0; i < n; i++) {
    const p = samples[i]!
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.closePath()

  const lastX = innerX[n - 1]!
  const lastY = innerY[n - 1]!
  const prevX = innerX[n - 2]!
  const prevY = innerY[n - 2]!
  ctx.moveTo((lastX + prevX) * 0.5, (lastY + prevY) * 0.5)
  for (let i = n - 2; i >= 0; i--) {
    const nextIdx = i === 0 ? n - 1 : i - 1
    const mx = (innerX[i]! + innerX[nextIdx]!) * 0.5
    const my = (innerY[i]! + innerY[nextIdx]!) * 0.5
    ctx.quadraticCurveTo(innerX[i]!, innerY[i]!, mx, my)
  }
  ctx.quadraticCurveTo(lastX, lastY, (lastX + prevX) * 0.5, (lastY + prevY) * 0.5)
  ctx.closePath()
}

function traceSmoothInnerContour(
  ctx: CanvasRenderingContext2D,
  innerX: Float32Array,
  innerY: Float32Array,
): void {
  const n = innerX.length
  const sx = (innerX[0]! + innerX[n - 1]!) * 0.5
  const sy = (innerY[0]! + innerY[n - 1]!) * 0.5
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n
    const mx = (innerX[i]! + innerX[next]!) * 0.5
    const my = (innerY[i]! + innerY[next]!) * 0.5
    ctx.quadraticCurveTo(innerX[i]!, innerY[i]!, mx, my)
  }
  ctx.closePath()
}

export function createTideEffect(): EffectRenderer {
  let layout: TideLayout | null = null

  return {
    id: 'tide',
    render(ctx, frame) {
      const key = layoutKey(frame)
      let rebuilt = false
      if (layout === null || layout.key !== key) {
        layout = buildLayout(frame)
        rebuilt = true
      }

      const { mapping, palette, dark, time, config, width, height } = frame
      if (Math.max(mapping.depthX, mapping.depthY) < 0.35) return

      const density = config.textureDensity / 100
      const activeLayerCount = Math.max(3, Math.min(TIDE_LAYERS.length, Math.round(3 + density * 2)))
      const reachSetting = config.maxPenetration / 100
      const basePenetration = mapping.penetration * reachSetting
      const samples = layout.samples
      const n = samples.length
      const innerX = new Float32Array(n)
      const innerY = new Float32Array(n)
      const skirtX = new Float32Array(n)
      const skirtY = new Float32Array(n)

      let activePrimitives = 0

      for (let layerIndex = 0; layerIndex < activeLayerCount; layerIndex++) {
        const layer = TIDE_LAYERS[layerIndex]!
        const color = layerColor(layerIndex, dark, palette)
        const cA = layout.cyclesA + (layerIndex % 3) - 1
        const cB = layout.cyclesB + ((layerIndex + 1) % 3) - 1

        for (let i = 0; i < n; i++) {
          const p = samples[i]!
          const tau = p.u * Math.PI * 2
          const spatialWarp = layout.staticNoise[i]! * layer.warpScale * 2.1
          const swell1 = Math.sin(tau * cA + time * layer.speed + layer.phase + spatialWarp * 4.0)
          const swell2 = Math.sin(tau * cB - time * layer.speed * 0.68 + layer.phase * 1.61)
          const swell3 = Math.sin(tau * (cA + cB) * 0.5 + time * layer.speed * 0.41 - layer.phase)
          const wave = clamp(
            0.76 + 0.14 * swell1 + 0.08 * swell2 + 0.04 * swell3 + spatialWarp * 0.50,
            0.34,
            1.02,
          )
          const depth = layout.baseReach[i]! * basePenetration * layer.factor * wave
          const [ix, iy] = safeInwardPoint(p, depth, width, height)
          innerX[i] = ix
          innerY[i] = iy

          const skirtDepth = depth * 1.16 + 1.8 * mapping.progress
          const [sx, sy] = safeInwardPoint(p, skirtDepth, width, height)
          skirtX[i] = sx
          skirtY[i] = sy
        }

        const alphaScale = dark ? 1.24 : 1.04
        const layerAlpha = layer.alpha * mapping.opacity * alphaScale

        traceSmoothRibbon(ctx, samples, skirtX, skirtY)
        ctx.fillStyle = rgba(color, layerAlpha * 0.40)
        ctx.fill('evenodd')

        traceSmoothRibbon(ctx, samples, innerX, innerY)
        ctx.fillStyle = rgba(color, layerAlpha)
        ctx.fill('evenodd')
        activePrimitives += 2

        if (layer.highlight && mapping.opacity > 0.05) {
          const glint = 0.78 + 0.22 * Math.sin(time * 0.55 + layer.phase)
          traceSmoothInnerContour(ctx, innerX, innerY)
          ctx.strokeStyle = rgba(
            dark ? palette.bright : palette.edge,
            mapping.opacity * glint * (layerIndex === 0 ? 0.14 : 0.10),
          )
          ctx.lineWidth = layerIndex === 0 ? 0.9 + 0.5 * mapping.progress : 0.7 + 0.35 * mapping.progress
          ctx.lineCap = 'round'
          ctx.stroke()
          activePrimitives += 1
        }
      }

      if (frame.metrics !== undefined) {
        frame.metrics.primitiveCount = activePrimitives
        frame.metrics.cacheRebuild = rebuilt
      }
    },
    dispose() {
      layout = null
    },
  }
}

export const TIDE_INTERNALS = { TIDE_LAYERS }
