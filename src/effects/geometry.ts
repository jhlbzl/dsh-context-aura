import { clamp } from '../utils/math.ts'

export type CornerRadii = readonly [number, number, number, number]

export interface PerimeterPoint {
  readonly x: number
  readonly y: number
  /** Unit inward normal. */
  readonly nx: number
  readonly ny: number
  /** Unit tangent in clockwise traversal order. */
  readonly tx: number
  readonly ty: number
  /** Clockwise arc-length position in [0, length). */
  readonly s: number
  /** Normalized perimeter position in [0, 1). */
  readonly u: number
}

export interface SdfSample {
  /** Signed distance: negative inside the rounded rect, 0 on boundary, positive outside. */
  readonly sdf: number
  /** Positive distance inward from the nearest boundary (0 on or outside boundary). */
  readonly inward: number
  /** Unit inward normal pointing away from the nearest boundary into the interior. */
  readonly nx: number
  readonly ny: number
}

interface LineSegment {
  readonly kind: 'line'
  readonly start: number
  readonly length: number
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
  readonly nx: number
  readonly ny: number
  readonly tx: number
  readonly ty: number
}

interface ArcSegment {
  readonly kind: 'arc'
  readonly start: number
  readonly length: number
  readonly cx: number
  readonly cy: number
  readonly radius: number
  readonly from: number
  readonly to: number
}

type Segment = LineSegment | ArcSegment

export function normalizeRadii(width: number, height: number, radii: CornerRadii): CornerRadii {
  const limit = Math.max(0, Math.min(width, height) / 2)
  return [
    clamp(radii[0], 0, limit),
    clamp(radii[1], 0, limit),
    clamp(radii[2], 0, limit),
    clamp(radii[3], 0, limit),
  ]
}

/**
 * Exact Signed Distance Field for a rounded rectangle with per-corner radii `[tl, tr, br, bl]`.
 *
 * Returns `< 0` strictly inside, `0` on the boundary, `> 0` outside.
 * Uses the standard IQ quadrant-radius formulation so corners and straight edges
 * form a single C1-continuous distance field with zero corner seams.
 */
export function roundedRectSdf(
  x: number,
  y: number,
  width: number,
  height: number,
  radii: CornerRadii,
): number {
  const halfW = width * 0.5
  const halfH = height * 0.5
  const px = x - halfW
  const py = y - halfH
  // Quadrant selection: [tl, tr, br, bl]
  const r = px >= 0
    ? (py >= 0 ? radii[2] : radii[1])
    : (py >= 0 ? radii[3] : radii[0])
  const qx = Math.abs(px) - halfW + r
  const qy = Math.abs(py) - halfH + r
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
  const inside = Math.min(Math.max(qx, qy), 0)
  return outside + inside - r
}

/** Positive inward distance from the rounded rectangle boundary (0 outside). */
export function inwardDistance(
  x: number,
  y: number,
  width: number,
  height: number,
  radii: CornerRadii,
): number {
  return Math.max(0, -roundedRectSdf(x, y, width, height, radii))
}

/**
 * Compute both exact SDF inward distance and smooth inward normal via analytical
 * finite differences over the rounded-rect SDF.
 */
export function sampleRoundedRectSdf(
  x: number,
  y: number,
  width: number,
  height: number,
  radii: CornerRadii,
): SdfSample {
  const sdf = roundedRectSdf(x, y, width, height, radii)
  const eps = 0.75
  // Gradient of (-sdf) points inward from the boundary.
  const gx = -(roundedRectSdf(x + eps, y, width, height, radii) - roundedRectSdf(x - eps, y, width, height, radii))
  const gy = -(roundedRectSdf(x, y + eps, width, height, radii) - roundedRectSdf(x, y - eps, width, height, radii))
  const len = Math.hypot(gx, gy)
  if (len <= 1e-6) {
    return { sdf, inward: Math.max(0, -sdf), nx: 0, ny: 1 }
  }
  return {
    sdf,
    inward: Math.max(0, -sdf),
    nx: gx / len,
    ny: gy / len,
  }
}

/**
 * Smooth, medial-axis-free normalized inward depth in `[0, 1]` between the outer
 * rounded rectangle and an inner safe-zone rounded rectangle inset by `(bandX, bandY)`.
 *
 * - Returns `< 0` outside the composer.
 * - Returns `0` on the outer rounded boundary (including all 4 corners).
 * - Returns `1` on and inside the protected central safe zone.
 * - C1-continuous everywhere inside the border band with ZERO 45° diagonal V-notches.
 */
export function normalizedBandDepth(
  x: number,
  y: number,
  width: number,
  height: number,
  radii: CornerRadii,
  bandX: number,
  bandY: number,
): number {
  const outerSdf = roundedRectSdf(x, y, width, height, radii)
  if (outerSdf > 0) return -1
  const dOut = -outerSdf

  const bx = Math.min(Math.max(1, bandX), width * 0.42)
  const by = Math.min(Math.max(1, bandY), height * 0.42)
  const innerW = Math.max(2, width - bx * 2)
  const innerH = Math.max(2, height - by * 2)
  const minInset = Math.min(bx, by)
  const innerRadii = normalizeRadii(innerW, innerH, [
    Math.max(2, radii[0] - minInset * 0.45),
    Math.max(2, radii[1] - minInset * 0.45),
    Math.max(2, radii[2] - minInset * 0.45),
    Math.max(2, radii[3] - minInset * 0.45),
  ])
  const innerSdf = roundedRectSdf(x - bx, y - by, innerW, innerH, innerRadii)
  if (innerSdf <= 0) return 1.0 + Math.min(0.5, -innerSdf / Math.max(8, minInset))
  const dIn = innerSdf
  return dOut / (dOut + dIn + 1e-6)
}

/**
 * Ellipsoidal smooth safe-band reach along a unit inward normal `(nx, ny)`.
 *
 * Unlike `|nx|*depthX + |ny|*depthY` (which bulges by √2 ≈ 1.414 at 45° corners),
 * `sqrt((nx*depthX)^2 + (ny*depthY)^2)` interpolates smoothly from `depthX` on
 * vertical edges to `depthY` on horizontal edges with zero corner bulge.
 */
export function reachAlongNormal(nx: number, ny: number, depthX: number, depthY: number): number {
  return Math.hypot(nx * depthX, ny * depthY)
}

/** Depth available along a sampled perimeter point's inward normal; smooth around corners. */
export function reachAtPoint(point: PerimeterPoint, depthX: number, depthY: number): number {
  return reachAlongNormal(point.nx, point.ny, depthX, depthY)
}

/**
 * Clockwise sampler for a rounded rectangle boundary. Covers the corner arcs
 * seamlessly, not four separate edges.
 */
export class RoundedPerimeter {
  readonly width: number
  readonly height: number
  readonly radii: CornerRadii
  readonly length: number
  private readonly segments: Segment[]

  constructor(
    width: number,
    height: number,
    radii: CornerRadii,
  ) {
    this.width = width
    this.height = height
    const normalized = normalizeRadii(width, height, radii)
    this.radii = normalized
    const [tl, tr, br, bl] = normalized
    const segments: Segment[] = []
    let cursor = 0
    const line = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, tx: number, ty: number): void => {
      const length = Math.hypot(x1 - x0, y1 - y0)
      if (length <= 1e-6) return
      segments.push({ kind: 'line', start: cursor, length, x0, y0, x1, y1, nx, ny, tx, ty })
      cursor += length
    }
    const arc = (cx: number, cy: number, radius: number, from: number, to: number): void => {
      const length = Math.max(0, Math.abs(to - from) * radius)
      if (length <= 1e-6) return
      segments.push({ kind: 'arc', start: cursor, length, cx, cy, radius, from, to })
      cursor += length
    }
    // top -> top-right arc -> right -> bottom-right arc -> bottom -> bottom-left arc -> left -> top-left arc
    line(tl, 0, width - tr, 0, 0, 1, 1, 0)
    arc(width - tr, tr, tr, -Math.PI / 2, 0)
    line(width, tr, width, height - br, -1, 0, 0, 1)
    arc(width - br, height - br, br, 0, Math.PI / 2)
    line(width - br, height, bl, height, 0, -1, -1, 0)
    arc(bl, height - bl, bl, Math.PI / 2, Math.PI)
    line(0, height - bl, 0, tl, 1, 0, 0, -1)
    arc(tl, tl, tl, Math.PI, Math.PI * 1.5)
    this.segments = segments
    this.length = cursor
  }

  sampleAt(s: number): PerimeterPoint {
    if (this.segments.length === 0 || this.length <= 0) {
      return { x: 0, y: 0, nx: 0, ny: 0, tx: 1, ty: 0, s: 0, u: 0 }
    }
    let wrapped = s % this.length
    if (wrapped < 0) wrapped += this.length
    let chosen = this.segments[this.segments.length - 1]!
    for (const segment of this.segments) {
      if (wrapped < segment.start + segment.length) {
        chosen = segment
        break
      }
    }
    const local = clamp(wrapped - chosen.start, 0, chosen.length)
    const t = chosen.length <= 0 ? 0 : local / chosen.length
    if (chosen.kind === 'line') {
      return {
        x: chosen.x0 + (chosen.x1 - chosen.x0) * t,
        y: chosen.y0 + (chosen.y1 - chosen.y0) * t,
        nx: chosen.nx,
        ny: chosen.ny,
        tx: chosen.tx,
        ty: chosen.ty,
        s: wrapped,
        u: wrapped / this.length,
      }
    }
    const angle = chosen.from + (chosen.to - chosen.from) * t
    const cs = Math.cos(angle)
    const sn = Math.sin(angle)
    return {
      x: chosen.cx + chosen.radius * cs,
      y: chosen.cy + chosen.radius * sn,
      nx: -cs,
      ny: -sn,
      tx: -sn,
      ty: cs,
      s: wrapped,
      u: wrapped / this.length,
    }
  }

  sampleU(u: number): PerimeterPoint {
    return this.sampleAt(u * this.length)
  }

  /** Evenly spaced boundary points with a seamless last->first closure. */
  sampleEven(count: number): PerimeterPoint[] {
    const n = Math.max(3, Math.floor(count))
    return Array.from({ length: n }, (_, index) => this.sampleAt(this.length * index / n))
  }
}

/** Trace the rounded rectangle clockwise using only widely supported Canvas primitives. */
export function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  radii: CornerRadii,
): void {
  const [tl, tr, br, bl] = normalizeRadii(width, height, radii)
  ctx.beginPath()
  ctx.moveTo(tl, 0)
  ctx.lineTo(width - tr, 0)
  if (tr > 0) ctx.arcTo(width, 0, width, tr, tr)
  else ctx.lineTo(width, 0)
  ctx.lineTo(width, height - br)
  if (br > 0) ctx.arcTo(width, height, width - br, height, br)
  else ctx.lineTo(width, height)
  ctx.lineTo(bl, height)
  if (bl > 0) ctx.arcTo(0, height, 0, height - bl, bl)
  else ctx.lineTo(0, height)
  ctx.lineTo(0, tl)
  if (tl > 0) ctx.arcTo(0, 0, tl, 0, tl)
  else ctx.lineTo(0, 0)
  ctx.closePath()
}

/**
 * Stroke a rounded rectangle so only its inner half survives the outer clip.
 * The result is a uniform edge band that follows the corner arcs exactly.
 */
export function strokeRoundedBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  radii: CornerRadii,
  depth: number,
): void {
  if (depth <= 0) return
  traceRoundedRect(ctx, width, height, radii)
  ctx.lineWidth = depth * 2
  ctx.stroke()
}
