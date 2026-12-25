import type { EffectFrame, EffectRenderer } from './base.ts'
import { mixRgb, rgba, type Rgb } from './color.ts'
import {
  normalizedBandDepth,
  reachAtPoint,
  RoundedPerimeter,
  type PerimeterPoint,
} from './geometry.ts'
import { fbm2D, mulberry32, valueNoise2D, warpedFbm2D } from './noise.ts'
import { clamp01, smootherstep } from '../utils/math.ts'

interface InkCapillary {
  readonly u: number
  readonly activation: number
  readonly depthFrac: number
  readonly length: number
  readonly bend: number
  readonly width: number
  readonly shade: 0 | 1 | 2
}

interface InkFieldCache {
  readonly key: string
  readonly gridW: number
  readonly gridH: number
  /** Normalized diffusion arrival threshold in [0, 1]; > 1.5 means outside safe zone. */
  readonly arrival: Float32Array
  /** Smooth harmonic depth in [0, 1.5] from outer border to inner safe zone. */
  readonly normDepth: Float32Array
  /** Static paper tooth & watercolor pigment granulation in [0, 1]. */
  readonly grain: Float32Array
  /** Macro pigment cloud variation for organic watercolor blotches. */
  readonly cloud: Float32Array
  /** Subtle ambient modulation phase per pixel. */
  readonly phase: Float32Array
  readonly offscreen: HTMLCanvasElement | null
  readonly offCtx: CanvasRenderingContext2D | null
  readonly imageData: ImageData | null
  lastPaintKey: string
  readonly perimeter: RoundedPerimeter
  readonly capillaries: InkCapillary[]
}

function cacheKey(frame: EffectFrame): string {
  return [
    Math.round(frame.width),
    Math.round(frame.height),
    frame.radii.map(r => Math.round(r)).join(','),
    frame.config.textureDensity,
    frame.seed,
  ].join(':')
}

function buildFieldCache(frame: EffectFrame): InkFieldCache {
  const { width, height, radii, config, mapping, seed } = frame
  const density = config.textureDensity / 100
  const area = Math.max(1, width * height)
  const scale = Math.max(0.36, Math.min(0.70, Math.sqrt(34_000 / area)))
  const gridW = Math.max(64, Math.round(width * scale))
  const gridH = Math.max(28, Math.round(height * scale))
  const count = gridW * gridH

  const arrival = new Float32Array(count)
  const normDepth = new Float32Array(count)
  const grain = new Float32Array(count)
  const cloud = new Float32Array(count)
  const phase = new Float32Array(count)

  // Slightly generous harmonic band so irregular plumes can breathe organically
  // without ever hitting a hard box edge or obscuring central composer text.
  const bandX = Math.max(18, mapping.bandX * 1.18)
  const bandY = Math.max(16, mapping.bandY * 1.18)

  const macroFreq = 0.0155
  const midFreq = 0.048
  const microFreq = 0.145
  const grainFreq = 0.31

  for (let py = 0; py < gridH; py++) {
    const y = ((py + 0.5) / gridH) * height
    const rowOffset = py * gridW
    for (let px = 0; px < gridW; px++) {
      const idx = rowOffset + px
      const x = ((px + 0.5) / gridW) * width
      const dn = normalizedBandDepth(x, y, width, height, radii, bandX, bandY)

      if (dn < 0 || dn > 1.28) {
        arrival[idx] = 2.0
        normDepth[idx] = 2.0
        continue
      }

      const macro = warpedFbm2D(x * macroFreq, y * macroFreq, seed + 17, 1.18, 3)
      const mid = fbm2D(x * midFreq, y * midFreq, seed + 89, 3)
      const fiber = valueNoise2D(x * microFreq, y * microFreq, seed + 193) * 0.62
        + valueNoise2D(x * grainFreq, y * grainFreq, seed + 307) * 0.38

      // Organic Xuan-paper plumes: subtle boundary irregularity even at 10-25% occupancy so
      // low-usage ink blooms unevenly like real watercolor rather than a uniform tinted border.
      const irregularity = (macro - 0.5) * 0.78
        + (mid - 0.5) * (0.30 + 0.16 * density)
        + (fiber - 0.5) * (0.12 + 0.22 * density)

      const warpedDn = dn - irregularity * (0.28 + 0.72 * clamp01(dn * 1.15))
      arrival[idx] = Math.max(0.002, warpedDn / 1.05)
      normDepth[idx] = dn
      grain[idx] = clamp01(0.42 * mid + 0.38 * fiber + 0.20 * macro)
      cloud[idx] = clamp01(0.65 * macro + 0.35 * mid)
      phase[idx] = macro * Math.PI * 2
    }
  }

  let offscreen: HTMLCanvasElement | null = null
  let offCtx: CanvasRenderingContext2D | null = null
  let imageData: ImageData | null = null
  if (typeof document !== 'undefined') {
    offscreen = document.createElement('canvas')
    offscreen.width = gridW
    offscreen.height = gridH
    offCtx = offscreen.getContext('2d')
    if (offCtx !== null) {
      imageData = offCtx.createImageData(gridW, gridH)
    }
  }

  // Deterministic high-resolution paper capillary fibers along the wet edge.
  const perimeter = new RoundedPerimeter(width, height, radii)
  const capCount = Math.round(44 + 88 * density)
  const rng = mulberry32((seed ^ Math.imul(Math.round(width), 0x45d9f3b) ^ Math.imul(Math.round(height), 0x119de1f3)) | 0)
  const capillaries: InkCapillary[] = Array.from({ length: capCount }, (_, i) => ({
    u: (i + 0.10 + 0.80 * rng()) / capCount,
    activation: 0.06 + 0.86 * rng(),
    depthFrac: 0.25 + 0.72 * rng(),
    length: 3.0 + 8.5 * rng(),
    bend: (rng() - 0.5) * 5.8,
    width: 0.42 + 0.52 * rng(),
    shade: (i % 3) as 0 | 1 | 2,
  }))

  return {
    key: cacheKey(frame),
    gridW,
    gridH,
    arrival,
    normDepth,
    grain,
    cloud,
    phase,
    offscreen,
    offCtx,
    imageData,
    lastPaintKey: '',
    perimeter,
    capillaries,
  }
}

function paintOffscreenField(cache: InkFieldCache, frame: EffectFrame): void {
  if (cache.offCtx === null || cache.imageData === null) return
  const { mapping, palette, config, dark } = frame
  const reachNorm = clamp01((config.maxPenetration / 100) * mapping.penetration * 1.12)
  const breath = Math.sin(frame.time * 0.52) * 0.015
  const quantizedReach = Math.round((reachNorm + breath) * 400) / 400
  const quantizedOpacity = Math.round(mapping.opacity * 250) / 250
  const paintKey = `${quantizedReach}|${quantizedOpacity}|${config.color}|${dark}|${config.adaptiveTheme}|${config.textureDensity}`
  if (cache.lastPaintKey === paintKey) return
  cache.lastPaintKey = paintKey

  const data = cache.imageData.data
  const arrival = cache.arrival
  const normDepth = cache.normDepth
  const grain = cache.grain
  const cloud = cache.cloud
  const phase = cache.phase
  const total = cache.gridW * cache.gridH

  const density = config.textureDensity / 100
  const effectiveReach = Math.max(0, reachNorm + breath)
  const feather = 0.095 + 0.095 * (1 - density * 0.35)
  const maxVisibleArrival = effectiveReach + feather
  const rimWidth = 0.048 + 0.032 * mapping.progress

  const washRgb: Rgb = palette.soft
  const bodyRgb: Rgb = palette.mid
  const rimRgb: Rgb = dark ? palette.bright : palette.edge
  const baseStrength = mapping.opacity * (dark ? 0.54 : 0.49)
  const timeWave = frame.time * 0.40

  for (let i = 0; i < total; i++) {
    const a = arrival[i]!
    const o = i * 4
    if (a > maxVisibleArrival || effectiveReach <= 0.002) {
      data[o + 3] = 0
      continue
    }

    const localReach = effectiveReach + Math.sin(timeWave + phase[i]!) * 0.011 * mapping.progress
    const cov = smootherstep(localReach + feather, localReach - feather * 0.82, a)
    if (cov <= 0.002) {
      data[o + 3] = 0
      continue
    }

    const dn = normDepth[i]!
    const g = grain[i]!
    const c = cloud[i]!
    // Smooth dilution from outer perimeter toward inner watercolor front.
    const depthFade = 1 - 0.62 * clamp01(dn / Math.max(0.14, localReach + 0.18))
    // Authentic watercolor capillary wet-edge backrun right behind the advancing front.
    const rimDelta = (a - (localReach - rimWidth * 0.42)) / rimWidth
    const wetRim = Math.exp(-rimDelta * rimDelta * 1.9) * (0.34 + 0.44 * mapping.contrast)
    // Paper tooth + organic watercolor pigment pooling.
    const granulation = (0.64 + (0.46 + 0.24 * density) * g) * (0.78 + 0.44 * c)

    const alphaFloat = clamp01(cov * baseStrength * (depthFade * 0.84 + wetRim * 0.52) * granulation)
    if (alphaFloat <= 0.002) {
      data[o + 3] = 0
      continue
    }

    const pigmentDepth = clamp01((1 - dn / Math.max(0.16, localReach)) * 0.58 + wetRim * 0.62 + c * 0.22)
    let r: number
    let gr: number
    let b: number
    if (pigmentDepth < 0.5) {
      const t = pigmentDepth * 2
      r = washRgb.r + (bodyRgb.r - washRgb.r) * t
      gr = washRgb.g + (bodyRgb.g - washRgb.g) * t
      b = washRgb.b + (bodyRgb.b - washRgb.b) * t
    } else {
      const t = (pigmentDepth - 0.5) * 2
      r = bodyRgb.r + (rimRgb.r - bodyRgb.r) * t
      gr = bodyRgb.g + (rimRgb.g - bodyRgb.g) * t
      b = bodyRgb.b + (rimRgb.b - bodyRgb.b) * t
    }

    data[o] = Math.round(r)
    data[o + 1] = Math.round(gr)
    data[o + 2] = Math.round(b)
    data[o + 3] = Math.round(alphaFloat * 255)
  }

  cache.offCtx.putImageData(cache.imageData, 0, 0)
}

function drawCapillary(
  ctx: CanvasRenderingContext2D,
  sample: PerimeterPoint,
  reach: number,
  cap: InkCapillary,
  frame: EffectFrame,
  color: Rgb,
): void {
  const depth = reach * cap.depthFrac
  if (depth <= 0.6) return
  const x = sample.x + sample.nx * depth
  const y = sample.y + sample.ny * depth
  const len = cap.length * (0.35 + 0.65 * frame.mapping.progress)
  const x2 = x + sample.nx * len + sample.tx * cap.bend
  const y2 = y + sample.ny * len + sample.ty * cap.bend
  const cx = x + sample.nx * len * 0.52 + sample.tx * cap.bend * 0.72
  const cy = y + sample.ny * len * 0.52 + sample.ty * cap.bend * 0.72
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo(cx, cy, x2, y2)
  ctx.strokeStyle = rgba(color, (frame.dark ? 0.16 : 0.12) * frame.mapping.opacity)
  ctx.lineWidth = cap.width * (0.65 + 0.35 * frame.mapping.progress)
  ctx.lineCap = 'round'
  ctx.stroke()
}

export function createInkEffect(): EffectRenderer {
  let cache: InkFieldCache | null = null

  return {
    id: 'ink',
    render(ctx, frame) {
      const key = cacheKey(frame)
      let rebuilt = false
      if (cache === null || cache.key !== key) {
        cache = buildFieldCache(frame)
        rebuilt = true
      }

      const { mapping, palette } = frame
      if (cache.offscreen !== null) {
        paintOffscreenField(cache, frame)
        ctx.save()
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(cache.offscreen, 0, 0, frame.width, frame.height)
        ctx.restore()
      }

      let activeFibers = 0
      const fiberBudget = Math.min(1, mapping.texture * 1.15 + mapping.visibility * 0.15)
      if (fiberBudget > 0.04) {
        const edgeMix = mixRgb(palette.mid, palette.edge, 0.5)
        ctx.save()
        for (const cap of cache.capillaries) {
          if (cap.activation > fiberBudget) continue
          const sample = cache.perimeter.sampleU(cap.u)
          const reachHere = reachAtPoint(sample, mapping.depthX, mapping.depthY)
          if (reachHere <= 1.2) continue
          const color = cap.shade === 0 ? palette.mid : cap.shade === 1 ? edgeMix : palette.edge
          drawCapillary(ctx, sample, reachHere, cap, frame, color)
          activeFibers += 1
        }
        ctx.restore()
      }

      if (frame.metrics !== undefined) {
        frame.metrics.primitiveCount = cache.gridW * cache.gridH + activeFibers
        frame.metrics.cacheRebuild = rebuilt
      }
    },
    dispose() {
      cache = null
    },
  }
}
