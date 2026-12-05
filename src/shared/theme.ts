// PRISM hint themes, from glass hooks/palette.ts, plus the color math the
// contrast tests use.
import type { Theme } from './settings'

export type Tokens = {
  bg: string
  fg: string
  typed: string
  border: string
  outline: string
  shadow: string
  // While Shift or Ctrl sends the link to a new tab, the whole pill fills
  // teal. A brightness change, not just a hue change, so it reads without color.
  newtab: string
  newtabFg: string
  newtabBorder: string
}

export const prism: Readonly<Record<'dark' | 'light', Tokens>> = {
  dark: {
    bg: 'rgba(14, 42, 58, 0.92)', // #0e2a3a, glass "water" card
    fg: '#dcdcdc',
    typed: '#a3a3a3', // 4.6:1 even on a pill over white images, still dimmer than the label
    border: '#8c6ff0', // the band's purple, solid: 5.2:1 on dark pages, 3.7:1 on white
    outline: '#8c6ff0',
    shadow: 'rgba(0, 0, 0, 0.45)',
    newtab: '#43b581', // PRISM emerald teal
    newtabFg: '#0a1f30',
    newtabBorder: '#43b581',
  },
  light: {
    bg: 'rgba(255, 255, 255, 0.95)',
    fg: '#0a1f30', // PRISM ground, as text
    typed: '#6c6c6c',
    border: '#7a5ce6', // 4.7:1 on white
    outline: '#8c6ff0',
    shadow: 'rgba(10, 31, 48, 0.25)',
    newtab: '#43b581',
    newtabFg: '#0a1f30',
    newtabBorder: '#1f7a52', // 5.3:1 on white, so the pill's edge shows
  },
}

export type Rgba = [r: number, g: number, b: number, a: number]

// Parses the forms used in this file: #rrggbb and rgb()/rgba() with commas.
export function parseRgb(css: string): Rgba | null {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(css)
  if (hex) return [parseInt(hex[1]!, 16), parseInt(hex[2]!, 16), parseInt(hex[3]!, 16), 1]
  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(css)
  if (fn) return [Number(fn[1]), Number(fn[2]), Number(fn[3]), fn[4] === undefined ? 1 : Number(fn[4])]
  return null
}

// A translucent color drawn over an opaque one.
export const over = (top: Rgba, bottom: Rgba): Rgba => {
  const a = top[3]
  return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1]
}

// WCAG relative luminance, 0 for black to 1 for white.
export function luminance([r, g, b]: Rgba): number {
  const f = (c: number): number => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

export function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

// Below this relative luminance a page counts as dark.
export const darkPageBelow = 0.4

export const tokensFor = (theme: Theme, pageIsDark: () => boolean): Tokens =>
  prism[theme === 'auto' ? (pageIsDark() ? 'dark' : 'light') : theme]
