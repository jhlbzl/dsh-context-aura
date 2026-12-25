import type { EffectFrame, EffectRenderer } from './base.ts'
import { rgba } from './color.ts'
import { reachAtPoint, RoundedPerimeter, strokeRoundedBand, type PerimeterPoint } from './geometry.ts'
import { flowVector2D, mulberry32, periodicNoise } from './noise.ts'
import { clamp, clamp01 } from '../utils/math.ts'

interface GravityParticle {
  readonly u: number
  readonly order: number
  readonly depthFrac: number
  readonly size: number
  readonly alpha: number
  readonly driftSpeed: number
  readonly twinkle: number
  readonly phase: number
  readonly phase2: number
  readonly swayNormal: number
  readonly layer: 0 | 1 | 2
  readonly hasTrail: boolean
}

interface FieldStreamArc {
  readonly startU: number
  readonly spanU: number
  readonly depthFrac: number
  readonly speed: number
  readonly phase: number
  readonly activation: number
  readonly samples: number
}

interface GravityLayout {
  readonly key: string
  readonly perimeter: RoundedPerimeter
  readonly particles: GravityParticle[]
  readonly streams: FieldStreamArc[]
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

function buildLayout(frame: EffectFrame): GravityLayout {
  const { width, height, radii, config, seed } = frame
  const perimeter = new RoundedPerimeter(width, height, radii)
  const density = config.textureDensity / 100
  const poolSize = Math.round(145 + 195 * density)
  const rng = mulberry32(
    (seed
      ^ Math.imul(Math.round(width * 9), 0x27d4eb2d)
      ^ Math.imul(Math.round(height * 13), 0x165667b1)
      ^ Math.round(density * 733)) | 0,
  )

  const particles: GravityParticle[] = []
  for (let index = 0; index < poolSize; index++) {
    const roll = rng()
    // 55% dense rim energy dust, 31% orbital mid-field nodes, 14% sparse deep inner motes.
    const layer: 0 | 1 | 2 = roll < 0.55 ? 0 : roll < 0.86 ? 1 : 2
    const depthFrac = layer === 0
      ? 0.04 + 0.30 * Math.pow(rng(), 1.4)
      : layer === 1
        ? 0.28 + 0.42 * Math.pow(rng(), 1.05)
        : 0.64 + 0.34 * rng()
    const size = layer === 0
      ? 0.52 + 0.88 * Math.pow(rng(), 2.0)
      : layer === 1
        ? 0.72 + 1.18 * Math.pow(rng(), 1.85)
        : 0.58 + 0.96 * Math.pow(rng(), 1.75)
    particles.push({
      u: (index + 0.12 + 0.76 * rng()) / poolSize,
      order: clamp01(rng() * 0.72 + layer * 0.12),
      depthFrac,
      size,
      alpha: 0.60 + 0.40 * rng(),
      driftSpeed: (0.0018 + 0.0036 * rng()) * (layer === 2 ? -0.72 : 1),
      twinkle: 0.35 + 0.70 * rng(),
      phase: rng() * Math.PI * 2,
      phase2: rng() * Math.PI * 2,
      swayNormal: 0.25 + 0.75 * rng(),
      layer,
      hasTrail: layer === 1 && rng() < 0.42,
    })
  }

  // Smooth equipotential gravitational arcs wrapping the perimeter.
  const streamCount = Math.round(9 + 11 * density)
  const streams: FieldStreamArc[] = Array.from({ length: streamCount }, (_, i) => ({
    startU: (i + 0.10 + 0.80 * rng()) / streamCount,
    spanU: 0.07 + 0.11 * rng(),
    depthFrac: 0.18 + 0.62 * (i % 3) / 2 + (rng() - 0.5) * 0.07,
    speed: (0.0024 + 0.0036 * rng()) * (i % 2 === 0 ? 1 : -0.8),
    phase: rng() * Math.PI * 2,
    activation: 0.12 + 0.52 * rng(),
    samples: 20,
  }))

  return { key: layoutKey(frame), perimeter, particles, streams }
}

function drawFieldStream(
  ctx: CanvasRenderingContext2D,
  layout: GravityLayout,
  arc: FieldStreamArc,
  frame: EffectFrame,
  alpha: number,
): void {
  const { mapping, palette, dark, time, seed } = frame
  const offsetU = ((arc.startU + time * arc.speed) % 1 + 1) % 1
  const pts: Array<[number, number]> = []
  for (let i = 0; i <= arc.samples; i++) {
    const frac = i / arc.samples
    const u = (offsetU + arc.spanU * frac) % 1
    const pt: PerimeterPoint = layout.perimeter.sampleU(u)
    const reachHere = reachAtPoint(pt, mapping.depthX, mapping.depthY)
    if (reachHere <= 1.2) continue
    const wave = 0.86 + 0.28 * periodicNoise(seed + 41, u + time * 0.005, 5, 2)
    const d = clamp(reachHere * arc.depthFrac * wave, 1.2, reachHere * 0.94)
    pts.push([pt.x + pt.nx * d, pt.y + pt.ny * d])
  }
  if (pts.length < 3) return

  const first = pts[0]!
  const last = pts[pts.length - 1]!
  const grad = ctx.createLinearGradient(first[0], first[1], last[0], last[1])
  const color = dark ? palette.bright : palette.edge
  grad.addColorStop(0, rgba(color, 0))
  grad.addColorStop(0.24, rgba(color, alpha))
  grad.addColorStop(0.76, rgba(color, alpha))
  grad.addColorStop(1, rgba(color, 0))

  ctx.beginPath()
  ctx.moveTo(first[0], first[1])
  for (let i = 1; i < pts.length - 1; i++) {
    const curr = pts[i]!
    const next = pts[i + 1]!
    ctx.quadraticCurveTo(curr[0], curr[1], (curr[0] + next[0]) * 0.5, (curr[1] + next[1]) * 0.5)
  }
  ctx.lineTo(last[0], last[1])
  ctx.strokeStyle = grad
  ctx.lineWidth = 0.85
  ctx.lineCap = 'round'
  ctx.stroke()
}

export function createGravityEffect(): EffectRenderer {
  let layout: GravityLayout | null = null

  return {
    id: 'gravity',
    render(ctx, frame) {
      const key = layoutKey(frame)
      let rebuilt = false
      if (layout === null || layout.key !== key) {
        layout = buildLayout(frame)
        rebuilt = true
      }

      const amount = clamp01(frame.mapping.particleAmount)
      if (amount <= 0.0005) return
      const { mapping, palette, dark, time, seed } = frame

      let activePrimitives = 0

      // 1. Subtle layered ambient gravity well along the rounded rim.
      const rimDepth = Math.min(mapping.depthX, mapping.depthY) * 0.72
      if (rimDepth > 0.6) {
        ctx.save()
        ctx.strokeStyle = rgba(palette.soft, mapping.opacity * (dark ? 0.085 : 0.065))
        strokeRoundedBand(ctx, frame.width, frame.height, frame.radii, rimDepth)
        ctx.strokeStyle = rgba(palette.mid, mapping.opacity * (dark ? 0.075 : 0.055))
        strokeRoundedBand(ctx, frame.width, frame.height, frame.radii, rimDepth * 0.42)
        ctx.restore()
      }

      // 2. Curved equipotential gravitational field arcs.
      ctx.save()
      for (const stream of layout.streams) {
        if (mapping.progress < stream.activation) continue
        const fade = clamp01((mapping.progress - stream.activation) / 0.22)
        const pulse = 0.74 + 0.26 * Math.sin(time * 0.45 + stream.phase)
        const lineAlpha = mapping.opacity * fade * pulse * (dark ? 0.28 : 0.22)
        if (lineAlpha > 0.004) {
          drawFieldStream(ctx, layout, stream, frame, lineAlpha)
          activePrimitives += 1
        }
      }
      ctx.restore()

      // 3. Layered orbital particles constrained by the rounded-rect SDF.
      const densityScale = frame.config.textureDensity / 100
      if (densityScale <= 0.001) {
        if (frame.metrics !== undefined) {
          frame.metrics.primitiveCount = activePrimitives
          frame.metrics.cacheRebuild = rebuilt
        }
        return
      }

      ctx.save()
      for (const p of layout.particles) {
        const margin = amount - p.order
        if (margin <= 0) continue
        const fade = clamp01(margin / 0.12)

        const u = ((p.u + time * p.driftSpeed) % 1 + 1) % 1
        const point = layout.perimeter.sampleU(u)
        const reachHere = reachAtPoint(point, mapping.depthX, mapping.depthY)
        if (reachHere <= 0.6) continue

        const [fx, fy] = flowVector2D(point.x * 0.015 + time * 0.04, point.y * 0.015, seed + 61)
        const normalSway = Math.sin(time * 0.55 + p.phase2) * p.swayNormal * Math.min(2.6, reachHere * 0.11)
        const baseDepth = reachHere * p.depthFrac
        const depth = clamp(baseDepth + normalSway + (fx * point.nx + fy * point.ny) * 2.0, 1.0, Math.max(1.2, reachHere))
        const tangentOffset = (fx * point.tx + fy * point.ty) * 3.0

        const x = point.x + point.nx * depth + point.tx * tangentOffset
        const y = point.y + point.ny * depth + point.ty * tangentOffset
        const reachScale = clamp01(reachHere / 18)
        const radius = p.size * (0.72 + 0.28 * reachScale)
        const shimmer = 0.84 + 0.16 * Math.sin(time * p.twinkle + p.phase)
        const alpha = mapping.opacity * p.alpha * fade * shimmer * (dark ? 1.0 : 0.92)

        if (p.hasTrail && alpha > 0.05) {
          const trailLen = 6.5 + 7.5 * reachScale
          const dir = p.driftSpeed >= 0 ? -1 : 1
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + point.tx * trailLen * dir, y + point.ty * trailLen * dir)
          ctx.strokeStyle = rgba(palette.mid, alpha * 0.28)
          ctx.lineWidth = Math.max(0.5, radius * 0.68)
          ctx.lineCap = 'round'
          ctx.stroke()
        }

        // Three-tier luminous photon (delicate fine stardust, crisp in light & dark mode).
        ctx.beginPath()
        ctx.arc(x, y, radius * 3.1, 0, Math.PI * 2)
        ctx.fillStyle = rgba(palette.soft, alpha * (dark ? 0.11 : 0.11))
        ctx.fill()

        ctx.beginPath()
        ctx.arc(x, y, radius * 1.75, 0, Math.PI * 2)
        ctx.fillStyle = rgba(palette.mid, alpha * (dark ? 0.28 : 0.32))
        ctx.fill()

        ctx.beginPath()
        ctx.arc(x, y, Math.max(0.50, radius), 0, Math.PI * 2)
        ctx.fillStyle = rgba(dark ? palette.bright : palette.edge, alpha * 0.94)
        ctx.fill()

        activePrimitives += 1
      }
      ctx.restore()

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
