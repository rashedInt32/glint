// Hint quality on an x.com-like timeline: count, merging, placement, speed.
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { Page } from 'puppeteer'
import { start, type Harness } from './harness'
import { expected, firstCharRect, hintRects, hinted, labelOf, overlaps, waitForHints } from './hintkit'

let h: Harness
let page: Page

beforeAll(async () => {
  h = await start()
  page = await h.open('timeline.html')
  await page.setViewport({ width: 1000, height: 900 })
  await page.waitForSelector('html[data-glint="ready"]')
  await page.keyboard.press('f')
  await waitForHints(page)
})

afterAll(async () => {
  await h?.close()
})

test('exactly the expected targets: one per tweet body, one per author per tweet, no ghosts', async () => {
  expect(await hinted(page)).toEqual(await expected(page))
})

test('no two hints overlap', async () => {
  const rects = await hintRects(page)
  for (let i = 0; i < rects.length; i++) {
    for (let j = 0; j < i; j++) expect(overlaps(rects[i]!, rects[j]!), `${rects[i]!.label} vs ${rects[j]!.label}`).toBe(false)
  }
})

test('text links with room keep their first letter uncovered', async () => {
  const rects = await hintRects(page)
  for (const selector of ['#roomy', '#t1-mention', '#inline', '#t1-time']) {
    const label = await labelOf(page, selector)
    const hint = rects.find((r) => r.label === label)!
    const glyph = await firstCharRect(page, selector)
    expect(overlaps(hint, glyph), `${selector} hint ${hint.slot}`).toBe(false)
  }
})

test('a link with empty space on its left gets its hint there', async () => {
  const label = await labelOf(page, '#roomy')
  expect((await hintRects(page)).find((r) => r.label === label)!.slot).toBe('left')
})

test('hints appear in under 50ms on the fixture', async () => {
  const ms = Number(await page.evaluate(() => document.documentElement.dataset.glintHintMs))
  expect(ms).toBeLessThan(50)
})
