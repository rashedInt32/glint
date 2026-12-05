import { afterAll, beforeAll, expect, test } from 'vitest'
import type { Page } from 'puppeteer'
import { start, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await start()
})

afterAll(async () => {
  await h?.close()
})

async function open(hash = ''): Promise<Page> {
  const page = await h.open(`scrollers.html${hash}`)
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

// Smooth scrolling takes a few frames, so wait for the value instead of reading once.
const settle = (page: Page, expr: string, want: number) =>
  page.waitForFunction(`Math.round(${expr}) === ${want}`, { timeout: 3_000 })

const inner = 'document.getElementById("inner").scrollTop'

test('j and k step the page by 60px', async () => {
  const page = await open()
  await page.keyboard.press('j')
  await settle(page, 'scrollY', 60)
  await page.keyboard.press('k')
  await settle(page, 'scrollY', 0)
})

test('l steps the page sideways', async () => {
  const page = await open()
  await page.keyboard.press('l')
  await settle(page, 'scrollX', 60)
})

test('d moves half a viewport, G and gg hit the ends', async () => {
  const page = await open()
  const { half, max } = await page.evaluate(() => ({
    half: Math.round(innerHeight / 2),
    max: document.documentElement.scrollHeight - innerHeight,
  }))
  await page.keyboard.press('d')
  await settle(page, 'scrollY', half)
  await page.keyboard.press('G')
  await settle(page, 'scrollY', max)
  await page.keyboard.press('g')
  await page.keyboard.press('g')
  await settle(page, 'scrollY', 0)
})

test('j scrolls the inner scroller under the viewport center, not the page', async () => {
  const page = await open('#inner')
  await page.keyboard.press('j')
  await settle(page, inner, 60)
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('an inner scroller at its end hands j to the page', async () => {
  const page = await open('#inner')
  await page.evaluate(() => {
    const el = document.getElementById('inner')!
    el.scrollTop = el.scrollHeight
  })
  await page.keyboard.press('j')
  await settle(page, 'scrollY', 60)
})

test('a held key scrolls continuously and the loop stops on keyup', async () => {
  const page = await open()
  await page.keyboard.down('j')
  for (let i = 0; i < 10; i++) {
    await new Promise((done) => setTimeout(done, 40))
    await page.keyboard.down('j') // a second down() is sent as a key repeat
  }
  expect(await page.evaluate(() => document.documentElement.dataset.glintHold)).toBe('1')
  await page.keyboard.up('j')
  await page.waitForFunction(() => document.documentElement.dataset.glintHold === '')
  const a = await page.evaluate(() => scrollY)
  await new Promise((done) => setTimeout(done, 200))
  const b = await page.evaluate(() => scrollY)
  expect(a).toBeGreaterThan(120)
  expect(b).toBe(a)
})

test('quick presses add up: j j j lands at 180px, not short', async () => {
  const page = await open()
  await page.keyboard.press('j')
  await page.keyboard.press('j')
  await page.keyboard.press('j')
  await settle(page, 'scrollY', 180)
  await new Promise((d) => setTimeout(d, 600))
  expect(await page.evaluate(() => Math.round(scrollY))).toBe(180)
})
