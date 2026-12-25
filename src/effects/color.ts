import { clamp01, lerp } from '../utils/math.ts'

export interface Rgb {
  readonly r: number
  readonly g: number
  readonly b: number
}

export interface AuraPalette {
  readonly base: Rgb
  readonly soft: Rgb
  readonly mid: Rgb
  readonly edge: Rgb
  readonly bright: Rgb
  readonly dark: boolean
  readonly adaptive: boolean
}

const FALLBACK: Rgb = Object.freeze({ r: 215, g: 81, b: 85 })
const WHITE: Rgb = Object.freeze({ r: 255, g: 255, b: 255 })
const BLACK: Rgb = Object.freeze({ r: 0, g: 0, b: 0 })

export function parseHexColor(value: string): Rgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value)
  if (match === null) return FALLBACK
  return {
    r: parseInt(match[1] ?? 'd7', 16),
    g: parseInt(match[2] ?? '51', 16),
    b: parseInt(match[3] ?? '55', 16),
  }
}

export function mixRgb(from: Rgb, to: Rgb, amount: number): Rgb {
  const t = clamp01(amount)
  return {
    r: Math.round(lerp(from.r, to.r, t)),
    g: Math.round(lerp(from.g, to.g, t)),
    b: Math.round(lerp(from.b, to.b, t)),
  }
}

export function rgba(color: Rgb, alpha: number): string {
  return `rgba(${color.r},${color.g},${color.b},${clamp01(alpha).toFixed(4)})`
}

export function rgbToHsl(color: Rgb): { h: number; s: number; l: number } {
  const r = color.r / 255
  const g = color.g / 255
  const b = color.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const delta = max - min
  if (delta === 0) return { h: 0, s: 0, l }
  const s = delta / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === r) h = ((g - b) / delta) % 6
  else if (max === g) h = (b - r) / delta + 2
  else h = (r - g) / delta + 4
  h *= 60
  if (h < 0) h += 360
  return { h, s, l }
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360
  const saturation = clamp01(s)
  const lightness = clamp01(l)
  const c = (1 - Math.abs(2 * lightness - 1)) * saturation
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = lightness - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (hue < 60) [r, g, b] = [c, x, 0]
  else if (hue < 120) [r, g, b] = [x, c, 0]
  else if (hue < 180) [r, g, b] = [0, c, x]
  else if (hue < 240) [r, g, b] = [0, x, c]
  else if (hue < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  }
}

/** Build light and dark adaptations of the user's single HEX color. */
export function createAuraPalette(hex: string, dark: boolean, adaptive: boolean): AuraPalette {
  const base = parseHexColor(hex)
  if (adaptive && dark) {
    // The DSH composer surface is dark, so lightening the ink keeps the same hue
    // legible without turning every theme into neon.
    const soft = mixRgb(base, WHITE, 0.22)
    const mid = mixRgb(base, WHITE, 0.32)
    const edge = mixRgb(base, WHITE, 0.46)
    const bright = mixRgb(base, WHITE, 0.62)
    return { base, soft, mid, edge, bright, dark, adaptive }
  }
  if (adaptive) {
    return {
      base,
      soft: mixRgb(base, WHITE, 0.24),
      mid: mixRgb(base, WHITE, 0.08),
      edge: mixRgb(base, BLACK, 0.16),
      bright: mixRgb(base, WHITE, 0.38),
      dark,
      adaptive,
    }
  }
  return {
    base,
    soft: mixRgb(base, WHITE, 0.14),
    mid: base,
    edge: mixRgb(base, BLACK, dark ? 0.08 : 0.14),
    bright: mixRgb(base, WHITE, 0.32),
    dark,
    adaptive,
  }
}
