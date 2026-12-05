import { expect, test } from 'vitest'
import { byWeight, labelSet, weight } from '../../src/content/hints/labels'
import type { Box, Kind } from '../../src/content/hints/types'

const chars = 'sadfjklewcmpgh'

const prefixFree = (labels: string[]): boolean =>
  labels.every((a, i) => labels.every((b, j) => i === j || !b.startsWith(a)))

test('one label per target, all distinct and prefix-free', () => {
  for (const n of [1, 2, 13, 14, 15, 27, 100, 196, 197, 500]) {
    const labels = labelSet(n, chars)
    expect(labels, `n=${n}`).toHaveLength(n)
    expect(new Set(labels).size).toBe(n)
    expect(prefixFree(labels), `n=${n}`).toBe(true)
  }
})

test('14 letters and up to 14 targets: every label is one letter', () => {
  expect(labelSet(14, chars).every((l) => l.length === 1)).toBe(true)
})

test('labels never grow longer than the count needs', () => {
  expect(Math.max(...labelSet(196, chars).map((l) => l.length))).toBe(2)
  expect(Math.max(...labelSet(197, chars).map((l) => l.length))).toBe(3)
})

test('labels come shortest first, and singles keep the earliest letters', () => {
  const labels = labelSet(20, chars)
  const lengths = labels.map((l) => l.length)
  expect(lengths).toEqual([...lengths].sort((a, b) => a - b))
  expect(labels[0]).toBe('s')
  expect(labels[1]).toBe('a')
})

test('no labels for nothing, or for a one-letter alphabet', () => {
  expect(labelSet(0, chars)).toEqual([])
  expect(labelSet(5, 'a')).toEqual([])
})

const box = (w: number, h: number, top = 0, left = 0): Box => ({ left, top, right: left + w, bottom: top + h })
const item = (kind: Kind, b: Box) => ({ kind, box: b })

test('a heavier target never gets a longer label than a lighter one', () => {
  const items = Array.from({ length: 60 }, (_, i) => item(i % 2 ? 'link' : 'pointer', box(10 + i * 3, 20, i * 25)))
  const sorted = byWeight(items)
  const labels = labelSet(sorted.length, chars)
  for (let i = 1; i < sorted.length; i++) {
    if (weight(sorted[i - 1]!) > weight(sorted[i]!)) expect(labels[i - 1]!.length).toBeLessThanOrEqual(labels[i]!.length)
  }
})

test('weight favors surer kinds, and huge boxes are capped', () => {
  expect(weight(item('link', box(100, 20)))).toBeGreaterThan(weight(item('pointer', box(100, 20))))
  expect(weight(item('link', box(2000, 1000)))).toBe(weight(item('link', box(1000, 1000))))
})

test('equal weights keep reading order', () => {
  const a = item('link', box(50, 20, 100, 0))
  const b = item('link', box(50, 20, 10, 300))
  const c = item('link', box(50, 20, 10, 10))
  expect(byWeight([a, b, c])).toEqual([c, b, a])
})
