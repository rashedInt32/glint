import { expect, test } from 'vitest'
import { place, slotRect, type Size } from '../../src/content/hints/place'
import { intersects, type Box } from '../../src/content/hints/types'

const vp = { width: 1000, height: 800 }
const size: Size = { width: 20, height: 17 }
const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })
const always = () => true
const never = () => false

test('first choice is left of the target', () => {
  const [p] = place([box(100, 100, 80, 20)], [size], vp, always)
  expect(p!.slot).toBe('left')
  expect(p!.right).toBeLessThanOrEqual(100)
})

test('above when the left side is taken', () => {
  const freeOnlyAbove = (_r: Box, _i: number, slot: string) => slot === 'above'
  const [p] = place([box(100, 100, 80, 20)], [size], vp, freeOnlyAbove)
  expect(p!.slot).toBe('above')
  expect(p!.bottom).toBeLessThanOrEqual(100)
})

test('beside, over neighboring text, when no space is empty', () => {
  const [p] = place([box(100, 100, 80, 20)], [size], vp, never)
  expect(p!.slot).toBe('beside')
  expect(p!.right).toBeLessThanOrEqual(100)
})

test('over the line above when a neighbor link blocks beside', () => {
  // "Atari ST, MS-DOS": the previous link sits where "beside" would go.
  const [p] = place([box(100, 100, 80, 20), box(60, 100, 38, 20)], [size, size], vp, never)
  expect(p!.slot).toBe('over')
  expect(p!.bottom).toBeLessThanOrEqual(100)
})

test('inside the corner when neighbors block beside and over', () => {
  const targets = [box(100, 100, 80, 20), box(60, 100, 38, 20), box(100, 70, 80, 28)]
  const [p] = place(targets, targets.map(() => size), vp, never)
  expect(p!.slot).toBe('inside')
  expect(p!.left).toBe(100)
  expect(p!.top).toBe(100)
})

test('a hint at the left edge of the viewport cannot go left', () => {
  const [p] = place([box(0, 100, 80, 20)], [size], vp, always)
  expect(p!.slot).toBe('above')
})

test('a hint never covers another target', () => {
  // Two buttons side by side: the right one's left slot would sit on the left one.
  const targets = [box(100, 100, 40, 20), box(141, 100, 40, 20)]
  const placed = place(targets, [size, size], vp, always)
  for (const p of placed) {
    for (const t of targets) expect(intersects(p, t) && p.slot !== 'inside').toBe(false)
  }
})

test('a hint may sit over a card that encloses its target', () => {
  const card = box(50, 50, 600, 300)
  const link = box(200, 100, 80, 20)
  const [, p] = place([card, link], [size, size], vp, always)
  expect(p!.slot).toBe('left')
})

test('overlapping hints get nudged apart', () => {
  const targets = Array.from({ length: 6 }, (_, i) => box(300, 300 + i * 4, 40, 4))
  const placed = place(targets, targets.map(() => size), vp, never)
  for (let i = 0; i < placed.length; i++) {
    for (let j = 0; j < i; j++) expect(intersects(placed[i]!, placed[j]!), `${i} vs ${j}`).toBe(false)
  }
})

test('hints stay inside the viewport', () => {
  const targets = [box(990, 790, 10, 10), box(0, 0, 10, 10)]
  for (const p of place(targets, [size, size], vp, never)) {
    expect(p.left).toBeGreaterThanOrEqual(0)
    expect(p.top).toBeGreaterThanOrEqual(0)
    expect(p.right).toBeLessThanOrEqual(vp.width)
    expect(p.bottom).toBeLessThanOrEqual(vp.height)
  }
})

test('left slot centers on the first line of a tall target', () => {
  const r = slotRect('left', box(100, 100, 300, 200), size)
  expect(r.top).toBeLessThan(110)
})
