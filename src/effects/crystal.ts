import type { EffectFrame, EffectRenderer } from './base.ts'
import { rgba, type Rgb } from './color.ts'
import { reachAtPoint, RoundedPerimeter, strokeRoundedBand } from './geometry.ts'
import { hash01, mulberry32 } from './noise.ts'
import { clamp, clamp01, lerp } from '../utils/math.ts'

interface CrystalSegment {
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
  /** Inward depth at both ends, normalized by this anchor's safe-band depth. */
  readonly d1: number
  readonly d2: number
  readonly width: number
  readonly level: 0 | 1 | 2
  readonly phase: number
  readonly length: number
}

interface CrystalFacet {
  readonly pts: ReadonlyArray<readonly [number, number]>
  readonly ridgeA: readonly [number, number]
  readonly ridgeB: readonly [number, number]
  readonly revealDepth: number
  readonly alphaWeight: number
  readonly phase: number
}

interface RimFracture {
  readonly x1: number
  readonly y1: number
  readonly mx: number
  readonly my: number
  readonly x2: number
  readonly y2: number
  readonly revealDepth: number
}

interface CrystalLayout {
  readonly key: string
  readonly perimeter: RoundedPerimeter
  readonly segments: CrystalSegment[]
  readonly facets: CrystalFacet[]
  readonly fractures: RimFracture[]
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

function buildLayout(frame: EffectFrame): CrystalLayout {
  const { width, height, radii, config, mapping, seed } = frame
  const perimeter = new RoundedPerimeter(width, height, radii)
  const density = config.textureDensity / 100
  // Richer cluster density along all 4 sides and rounded corners.
  const spacing = lerp(46, 17, density)
  const anchors = Math.max(18, Math.round(perimeter.length / spacing))
  const combinedSeed = (
    seed
    ^ Math.imul(Math.round(width * 7), 0x45d9f3b)
    ^ Math.imul(Math.round(height * 11), 0x119de1f3)
    ^ Math.round(density * 997)
  ) | 0
  const rng = mulberry32(combinedSeed)

  const segments: CrystalSegment[] = []
  const facets: CrystalFacet[] = []
  const fractures: RimFracture[] = []
  const anchorPoints: Array<{ x: number; y: number; nx: number; ny: number; depth: number }> = []

  const forkChance = 0.42 + 0.36 * density
  const maxPerAnchor = Math.round(18 + 30 * density)

  for (let anchorIndex = 0; anchorIndex < anchors; anchorIndex++) {
    // Organic clustering: jitter spacing wider and gently cluster mineral nuclei
    // instead of evenly spaced tufts, keeping full coverage around all 4 sides & corners.
    const baseU = (anchorIndex + 0.08 + 0.84 * rng()) / anchors
    const clusterWarp = 0.012 * Math.sin(baseU * Math.PI * 2 * 5 + seed * 0.1)
    const point = perimeter.sampleU(((baseU + clusterWarp) % 1 + 1) % 1)
    // Varied natural crystal sizes (short frost needles mixed with deeper mineral veins).
    const sizeVariation = 0.52 + 0.56 * Math.pow(rng(), 0.85)
    const maxDepth = reachAtPoint(point, mapping.bandX, mapping.bandY) * sizeVariation
    if (maxDepth < 5) continue
    anchorPoints.push({ x: point.x, y: point.y, nx: point.nx, ny: point.ny, depth: maxDepth })

    const start = segments.length
    const trunkWidth = clamp(maxDepth / 36, 0.72, 1.65)
    const toGlobal = (v: number, d: number): [number, number] => [
      point.x + point.tx * v + point.nx * d,
      point.y + point.ty * v + point.ny * d,
    ]

    const addFacet = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      widthHere: number,
      revealDepth: number,
      phase: number,
    ): void => {
      const dx = x2 - x1
      const dy = y2 - y1
      const len = Math.hypot(dx, dy)
      if (len < 2.6) return
      const ux = dx / len
      const uy = dy / len
      const px = -uy
      const py = ux
      const halfL = Math.min(9.5, len * (0.48 + 0.28 * rng()))
      const wLeft = Math.max(1.6, widthHere * (2.2 + 1.8 * rng()))
      const wRight = Math.max(1.2, widthHere * (1.4 + 1.5 * rng()))
      const skew = (rng() - 0.5) * halfL * 0.42
      const cx = (x1 + x2) * 0.5 + ux * halfL * 0.18
      const cy = (y1 + y2) * 0.5 + uy * halfL * 0.18
      const tip: [number, number] = [cx + ux * halfL, cy + uy * halfL]
      const tail: [number, number] = [cx - ux * halfL * 0.85, cy - uy * halfL * 0.85]
      const left: [number, number] = [cx + ux * skew + px * wLeft, cy + uy * skew + py * wLeft]
      const right: [number, number] = [cx - ux * skew * 0.55 - px * wRight, cy - uy * skew * 0.55 - py * wRight]
      facets.push({
        pts: [tip, left, tail, right],
        ridgeA: tail,
        ridgeB: tip,
        revealDepth,
        alphaWeight: 0.65 + 0.35 * rng(),
        phase,
      })
    }

    const addBranch = (
      startV: number,
      startD: number,
      theta: number,
      length: number,
      lineWidth: number,
      level: 0 | 1 | 2,
      steps: number,
    ): void => {
      let v = startV
      let d = startD
      for (let step = 0; step < steps; step++) {
        if (segments.length - start >= maxPerAnchor) return
        // Crisp faceted kinks (mineral crystal axes) while staying monotonically inward.
        const direction = clamp(theta + (rng() - 0.5) * 0.28, -1.14, 1.14)
        const stepLength = (length / steps) * (0.80 + 0.40 * rng())
        const nextV = v + Math.sin(direction) * stepLength
        const nextD = Math.min(maxDepth, d + Math.max(0.35, Math.cos(direction) * stepLength))
        if (nextD <= d + 0.12) return
        const [x1, y1] = toGlobal(v, d)
        const [x2, y2] = toGlobal(nextV, nextD)
        const phase = hash01(anchorIndex * 131 + step * 17 + level * 7 + seed) * Math.PI * 2
        const d1 = d / maxDepth
        const d2 = nextD / maxDepth
        segments.push({
          x1, y1, x2, y2,
          d1, d2,
          width: lineWidth,
          level,
          phase,
          length: Math.hypot(x2 - x1, y2 - y1),
        })

        if ((level === 0 && step >= 1 && rng() < 0.42) || (level === 1 && rng() < 0.45)) {
          addFacet(x1, y1, x2, y2, lineWidth, d2, phase)
        }

        v = nextV
        d = nextD

        if (level < 2 && step < steps - 1 && rng() < forkChance) {
          // Asymmetric mineral branching (~36°–68°), never symmetric snowflakes.
          const sign = rng() < 0.5 ? -1 : 1
          const childDir = clamp(direction + sign * (0.58 + 0.46 * rng()), -1.16, 1.16)
          const childLevel = (level + 1) as 1 | 2
          addBranch(
            v,
            d,
            childDir,
            length * (0.48 + 0.24 * rng()),
            Math.max(0.48, lineWidth * 0.64),
            childLevel,
            Math.max(2, steps - 1),
          )
          if (level === 0 && rng() < 0.34 * density) {
            const spurDir = clamp(direction - sign * (0.66 + 0.38 * rng()), -1.16, 1.16)
            addBranch(
              v,
              d,
              spurDir,
              length * (0.32 + 0.18 * rng()),
              Math.max(0.45, lineWidth * 0.52),
              2,
              2,
            )
          }
        }
      }
    }

    // Wider diagonal crystal growth angles produce natural frost-crack intersections
    // instead of vertical grass-like stems.
    const trunkTheta = (rng() - 0.5) * 1.12
    addBranch(0, 0, trunkTheta, maxDepth * (0.82 + 0.22 * rng()), trunkWidth, 0, 4 + Math.floor(rng() * 2))
    // Occasional paired angled crystal blade emerging from the same mineral nucleus.
    if (rng() < 0.38 + 0.20 * density) {
      const pairSign = trunkTheta >= 0 ? -1 : 1
      const pairTheta = clamp(trunkTheta + pairSign * (0.58 + 0.42 * rng()), -1.16, 1.16)
      addBranch(0, 0, pairTheta, maxDepth * (0.52 + 0.26 * rng()), Math.max(0.55, trunkWidth * 0.74), 1, 3)
    }
  }

  // Shallow faceted Voronoi-like rim fracture cracks linking adjacent crystal bases.
  for (let i = 0; i < anchorPoints.length; i++) {
    const a = anchorPoints[i]!
    const b = anchorPoints[(i + 1) % anchorPoints.length]!
    const dist = Math.hypot(b.x - a.x, b.y - a.y)
    if (dist > 5 && dist < 56 && rng() < 0.58 + 0.22 * density) {
      const inset = Math.min(a.depth, b.depth) * (0.10 + 0.18 * rng())
      const mx = (a.x + b.x) * 0.5 + (a.nx + b.nx) * 0.5 * inset
      const my = (a.y + b.y) * 0.5 + (a.ny + b.ny) * 0.5 * inset
      fractures.push({
        x1: a.x + a.nx * 1.2,
        y1: a.y + a.ny * 1.2,
        mx,
        my,
        x2: b.x + b.nx * 1.2,
        y2: b.y + b.ny * 1.2,
        revealDepth: 0.03 + 0.16 * rng(),
      })
    }
  }

  return { key: layoutKey(frame), perimeter, segments, facets, fractures }
}

function drawFacet(
  ctx: CanvasRenderingContext2D,
  facet: CrystalFacet,
  alpha: number,
  fillColor: Rgb,
  glintColor: Rgb,
): void {
  const [p0, p1, p2, p3] = facet.pts
  if (p0 === undefined || p1 === undefined || p2 === undefined || p3 === undefined) return
  ctx.beginPath()
  ctx.moveTo(p0[0], p0[1])
  ctx.lineTo(p1[0], p1[1])
  ctx.lineTo(p2[0], p2[1])
  ctx.lineTo(p3[0], p3[1])
  ctx.closePath()
  ctx.fillStyle = rgba(fillColor, alpha * 0.28)
  ctx.fill()
  ctx.strokeStyle = rgba(glintColor, alpha * 0.42)
  ctx.lineWidth = 0.72
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(facet.ridgeA[0], facet.ridgeA[1])
  ctx.lineTo(facet.ridgeB[0], facet.ridgeB[1])
  ctx.strokeStyle = rgba(glintColor, alpha * 0.48)
  ctx.lineWidth = 0.58
  ctx.stroke()
}

export function createCrystalEffect(): EffectRenderer {
  let layout: CrystalLayout | null = null

  return {
    id: 'crystal',
    render(ctx, frame) {
      const key = layoutKey(frame)
      let rebuilt = false
      if (layout === null || layout.key !== key) {
        layout = buildLayout(frame)
        rebuilt = true
      }

      const { mapping, palette, dark } = frame
      const reachNorm = clamp01((frame.config.maxPenetration / 100) * mapping.penetration)
      if (reachNorm <= 0.001) return

      // Frosted rim crust around the rounded perimeter.
      const seam = Math.min(mapping.depthX, mapping.depthY) * 0.42
      if (seam > 0.3) {
        ctx.save()
        ctx.strokeStyle = rgba(palette.soft, mapping.opacity * (dark ? 0.13 : 0.10))
        ctx.lineCap = 'round'
        strokeRoundedBand(ctx, frame.width, frame.height, frame.radii, seam)
        ctx.restore()
      }

      let activePrimitives = 0

      // 1. Hairline rim fractures.
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'miter'
      for (const crack of layout.fractures) {
        if (reachNorm <= crack.revealDepth) continue
        const fade = clamp01((reachNorm - crack.revealDepth) / 0.12)
        ctx.beginPath()
        ctx.moveTo(crack.x1, crack.y1)
        ctx.lineTo(crack.mx, crack.my)
        ctx.lineTo(crack.x2, crack.y2)
        ctx.strokeStyle = rgba(dark ? palette.bright : palette.mid, mapping.opacity * fade * (dark ? 0.34 : 0.28))
        ctx.lineWidth = 0.72
        ctx.stroke()
        activePrimitives += 1
      }
      ctx.restore()

      // 2. Translucent crystalline mineral facets.
      ctx.save()
      for (const facet of layout.facets) {
        if (reachNorm <= facet.revealDepth - 0.02) continue
        const reveal = clamp01((reachNorm - (facet.revealDepth - 0.02)) / 0.10)
        const glint = 0.78 + 0.22 * Math.sin(frame.time * 0.75 + facet.phase)
        const alpha = mapping.opacity * facet.alphaWeight * reveal * glint
        drawFacet(ctx, facet, alpha, palette.soft, dark ? palette.bright : palette.edge)
        activePrimitives += 1
      }
      ctx.restore()

      // 3. Multi-tier mineral dendrites growing segment-by-segment inward.
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (const segment of layout.segments) {
        if (segment.d1 >= reachNorm) continue
        const span = Math.max(1e-5, segment.d2 - segment.d1)
        const t = clamp((reachNorm - segment.d1) / span, 0, 1)
        if (t <= 0.015) continue
        const x2 = lerp(segment.x1, segment.x2, t)
        const y2 = lerp(segment.y1, segment.y2, t)
        const front = clamp01((reachNorm - segment.d1) / 0.065)
        const levelWeight = segment.level === 0 ? 1.0 : segment.level === 1 ? 0.80 : 0.60
        const shimmer = 0.86 + 0.14 * Math.sin(frame.time * 0.68 + segment.phase)
        const alpha = mapping.opacity * levelWeight * front * shimmer * (dark ? 0.76 : 0.66)
        const lineWidth = segment.width * (0.64 + 0.36 * front)

        ctx.beginPath()
        ctx.moveTo(segment.x1, segment.y1)
        ctx.lineTo(x2, y2)
        ctx.strokeStyle = rgba(palette.soft, alpha * 0.36)
        ctx.lineWidth = lineWidth * 2.5
        ctx.stroke()

        ctx.beginPath()
        ctx.moveTo(segment.x1, segment.y1)
        ctx.lineTo(x2, y2)
        ctx.strokeStyle = rgba(
          segment.level === 0 ? (dark ? palette.bright : palette.edge) : palette.mid,
          alpha,
        )
        ctx.lineWidth = Math.max(0.5, lineWidth)
        ctx.stroke()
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
