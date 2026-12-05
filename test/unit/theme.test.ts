import { expect, test } from 'vitest'
import { contrast, luminance, over, parseRgb, prism, tokensFor, type Rgba } from '../../src/shared/theme'

const white: Rgba = [255, 255, 255, 1]
const black: Rgba = [0, 0, 0, 1]

test('color math matches WCAG reference values', () => {
  expect(luminance(white)).toBeCloseTo(1)
  expect(luminance(black)).toBeCloseTo(0)
  expect(contrast(white, black)).toBeCloseTo(21)
})

test('hint text reads at 4.5:1 or better in both themes, over any page', () => {
  for (const [name, t] of Object.entries(prism)) {
    const bg = parseRgb(t.bg)!
    const fg = parseRgb(t.fg)!
    // The pill is translucent, so check it over the two extreme page colors.
    for (const page of [white, black]) {
      expect(contrast(fg, over(bg, page)), `${name} over ${page}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})

test('auto picks by page darkness, fixed themes ignore it', () => {
  expect(tokensFor('auto', () => true)).toBe(prism.dark)
  expect(tokensFor('auto', () => false)).toBe(prism.light)
  expect(tokensFor('dark', () => false)).toBe(prism.dark)
  expect(tokensFor('light', () => true)).toBe(prism.light)
})

test('parseRgb reads hex and rgb()/rgba()', () => {
  expect(parseRgb('#8c6ff0')).toEqual([140, 111, 240, 1])
  expect(parseRgb('rgba(14, 42, 58, 0.92)')).toEqual([14, 42, 58, 0.92])
  expect(parseRgb('rgb(1,2,3)')).toEqual([1, 2, 3, 1])
  expect(parseRgb('oklch(0.5 0.1 200)')).toBeNull()
})

const darkPages: Rgba[] = [[0, 0, 0, 1], [15, 15, 15, 1], [13, 17, 23, 1]] // x.com, YouTube, GitHub

test('typed letters read at 4.5:1 or better in both themes', () => {
  for (const [name, t] of Object.entries(prism)) {
    for (const page of [white, black]) {
      expect(contrast(parseRgb(t.typed)!, over(parseRgb(t.bg)!, page)), `${name} over ${page}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})

test('the pill edge shows at 3:1 or better: dark theme on dark pages and white images, light theme on white', () => {
  for (const page of [...darkPages, white]) expect(contrast(parseRgb(prism.dark.border)!, page)).toBeGreaterThanOrEqual(3)
  expect(contrast(parseRgb(prism.light.border)!, white)).toBeGreaterThanOrEqual(3)
})

test('new-tab mode reads without color: a big brightness change and readable text', () => {
  for (const [name, t] of Object.entries(prism)) {
    expect(contrast(parseRgb(t.newtabFg)!, parseRgb(t.newtab)!), name).toBeGreaterThanOrEqual(4.5)
  }
  for (const page of darkPages) {
    expect(contrast(parseRgb(prism.dark.newtab)!, over(parseRgb(prism.dark.bg)!, page))).toBeGreaterThanOrEqual(3)
  }
  expect(contrast(parseRgb(prism.light.newtabBorder)!, white)).toBeGreaterThanOrEqual(3)
})
