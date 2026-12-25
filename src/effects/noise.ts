/**
 * Deterministic procedural noise & PRNG suite.
 * No Math.random(); every noise field is reproducible from an integer seed.
 */

/** Deterministic integer hash in [0, 1). */
export function hash01(seed: number): number {
  let x = (seed | 0) ^ 0x9e3779b9
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad)
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
  x ^= x >>> 15
  return (x >>> 0) / 0x1_0000_0000
}

export function hash2(a: number, b: number): number {
  return hash01((Math.imul(a | 0, 0x45d9f3b) ^ Math.imul(b | 0, 0x119de1f3)) | 0)
}

export function hash3(a: number, b: number, c: number): number {
  return hash01(
    (Math.imul(a | 0, 0x45d9f3b) ^ Math.imul(b | 0, 0x119de1f3) ^ Math.imul(c | 0, 0x27d4eb2d)) | 0,
  )
}

/** Fast deterministic PRNG for layout & texture synthesis. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000
  }
}

/** Quintic fade curve `6t^5 - 15t^4 + 10t^3` for C2-continuous interpolation. */
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/** Smooth 2D Value Noise in [0, 1]. */
export function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = fade(xf)
  const v = fade(yf)
  const n00 = hash3(xi, yi, seed)
  const n10 = hash3(xi + 1, yi, seed)
  const n01 = hash3(xi, yi + 1, seed)
  const n11 = hash3(xi + 1, yi + 1, seed)
  const nx0 = n00 + (n10 - n00) * u
  const nx1 = n01 + (n11 - n01) * u
  return nx0 + (nx1 - nx0) * v
}

/** 12-direction unit gradient table for smooth isotropic 2D gradient noise. */
const GRAD2_X = [1, -1, 1, -1, 1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071]
const GRAD2_Y = [0, 0, 1, 1, -1, -1, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071]

function gradDot(ix: number, iy: number, dx: number, dy: number, seed: number): number {
  let h = (Math.imul(ix | 0, 0x45d9f3b) ^ Math.imul(iy | 0, 0x119de1f3) ^ Math.imul(seed | 0, 0x27d4eb2d)) | 0
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad)
  h ^= h >>> 15
  const idx = (h >>> 0) % 12
  return GRAD2_X[idx]! * dx + GRAD2_Y[idx]! * dy
}

/** Smooth 2D Gradient (Perlin-style) Noise normalized to [0, 1]. */
export function gradientNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = fade(xf)
  const v = fade(yf)
  const g00 = gradDot(xi, yi, xf, yf, seed)
  const g10 = gradDot(xi + 1, yi, xf - 1, yf, seed)
  const g01 = gradDot(xi, yi + 1, xf, yf - 1, seed)
  const g11 = gradDot(xi + 1, yi + 1, xf - 1, yf - 1, seed)
  const nx0 = g00 + (g10 - g00) * u
  const nx1 = g01 + (g11 - g01) * u
  const val = nx0 + (nx1 - nx0) * v
  return Math.min(1, Math.max(0, 0.5 + val * 0.55))
}

/**
 * 2D Fractal Brownian Motion (fBm) in [0, 1] using rotated octaves to eliminate
 * grid-alignment artifacts.
 */
export function fbm2D(
  x: number,
  y: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.02,
  gain = 0.5,
): number {
  let sum = 0
  let norm = 0
  let amp = 0.5
  let px = x
  let py = y
  for (let i = 0; i < octaves; i++) {
    sum += amp * gradientNoise2D(px, py, seed + i * 97)
    norm += amp
    // Rotate by ~37 degrees each octave so axis-aligned streaks never appear.
    const rx = (px * 0.8 - py * 0.6) * lacunarity
    const ry = (px * 0.6 + py * 0.8) * lacunarity
    px = rx + 13.7
    py = ry - 7.3
    amp *= gain
  }
  return norm > 0 ? sum / norm : 0.5
}

/**
 * Domain-warped 2D fBm in [0, 1]: warps sampling coordinates with a lower-frequency
 * fBm pair, producing authentic organic watercolor / ink pigment tongues and eddies.
 */
export function warpedFbm2D(
  x: number,
  y: number,
  seed: number,
  warpStrength = 0.72,
  octaves = 4,
): number {
  const qx = fbm2D(x, y, seed + 31, 2) - 0.5
  const qy = fbm2D(x + 5.2, y + 1.3, seed + 73, 2) - 0.5
  return fbm2D(x + qx * warpStrength, y + qy * warpStrength, seed + 157, octaves)
}

/**
 * Divergence-free 2D curl-like flow vector for slow organic particle & liquid drift.
 */
export function flowVector2D(x: number, y: number, seed: number): [number, number] {
  const eps = 0.08
  const n1 = gradientNoise2D(x, y + eps, seed)
  const n2 = gradientNoise2D(x, y - eps, seed)
  const n3 = gradientNoise2D(x + eps, y, seed)
  const n4 = gradientNoise2D(x - eps, y, seed)
  const vx = (n1 - n2) / (2 * eps)
  const vy = -(n3 - n4) / (2 * eps)
  return [vx, vy]
}

/**
 * Periodic multi-octave sine noise in [0, 1]. `u` is wrapped, so every integer
 * `cycles` has no seam at u=0/1.
 */
export function periodicNoise(seed: number, u: number, cycles: number, octaves = 3): number {
  const wrapped = ((u % 1) + 1) % 1
  let value = 0
  let norm = 0
  let amplitude = 0.56
  let frequency = Math.max(1, Math.round(cycles))
  for (let index = 0; index < octaves; index++) {
    const phase = hash2(seed + index * 17, frequency) * Math.PI * 2
    value += amplitude * (0.5 + 0.5 * Math.sin(wrapped * Math.PI * 2 * frequency + phase))
    norm += amplitude
    amplitude *= 0.5
    frequency *= 2
  }
  return value / norm
}

/** Smooth periodic blob noise in [0, 1] with fewer high-frequency details than periodicNoise. */
export function periodicWave(seed: number, u: number, cycles: number): number {
  const wrapped = ((u % 1) + 1) % 1
  return 0.5 + 0.28 * Math.sin(wrapped * Math.PI * 2 * cycles + hash01(seed) * Math.PI * 2)
    + 0.16 * Math.sin(wrapped * Math.PI * 2 * cycles * 2.13 + hash01(seed + 1) * Math.PI * 2)
    + 0.06 * Math.sin(wrapped * Math.PI * 2 * cycles * 4.37 + hash01(seed + 2) * Math.PI * 2)
}
