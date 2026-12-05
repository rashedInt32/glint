// Find mode: / searches as you type, Enter keeps the search, n and N step.
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { KeyInput, Page } from 'puppeteer'
import { start, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await start()
})

afterAll(async () => {
  await h?.close()
})

async function open(fixture = 'find.html'): Promise<Page> {
  const page = await h.open(fixture)
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key as KeyInput)
}

// The find bar's text, searched across every glint host on the page.
const bar = (page: Page) =>
  page.evaluate(() => {
    for (const host of document.querySelectorAll('glint-ui')) {
      const box = host.shadowRoot?.querySelector('.findbar')
      if (box) return box.textContent
    }
    return null
  })

const found = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintFind ?? '')
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen)
const active = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '')

const inView = (page: Page, selector: string) =>
  page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= innerHeight
  })

test('typing finds visible matches as you type, and leaves the page DOM alone', async () => {
  const page = await open()
  const before = await page.evaluate(() => document.body.innerHTML)
  await press(page, '/')
  expect(await bar(page)).toBe('/')
  await page.keyboard.type('need')
  expect(await found(page)).toBe('1/4')
  await page.keyboard.type('le')
  // Hidden, invisible, textarea and script text are skipped.
  expect(await found(page)).toBe('1/4')
  expect(await bar(page)).toBe('/needle1 of 4')
  expect(await page.evaluate(() => document.body.innerHTML)).toBe(before)
  // The highlights live in the page's own registry, painted without new nodes.
  expect(await page.evaluate(() => CSS.highlights.get('glint-find')?.size)).toBe(4)
})

test('smartcase: an uppercase letter makes the search case-sensitive', async () => {
  const page = await open()
  await press(page, '/')
  await page.keyboard.type('Needle')
  expect(await found(page)).toBe('1/1')
})

test('matches run across inline tags and any whitespace', async () => {
  const page = await open()
  await press(page, '/')
  await page.keyboard.type('read the docs')
  expect(await found(page)).toBe('1/1')
})

test('Enter keeps the search; n and N step with wraparound; Esc gives n back to the page', async () => {
  const page = await open()
  // No search yet: n belongs to the page.
  await press(page, 'n')
  expect(await seen(page)).toEqual(['n'])

  await press(page, '/')
  await page.keyboard.type('needle')
  await press(page, 'Enter')
  expect(await bar(page)).toBeNull()
  expect(await found(page)).toBe('1/4')

  await press(page, 'n')
  expect(await found(page)).toBe('2/4')
  // A match inside a link focuses the link, so Enter would follow it.
  expect(await active(page)).toBe('inlink')
  await press(page, 'n')
  expect(await found(page)).toBe('3/4')
  expect(await active(page)).not.toBe('inlink')
  await press(page, 'n')
  expect(await found(page)).toBe('4/4')
  expect(await inView(page, '#far')).toBe(true)
  await press(page, 'n')
  expect(await found(page)).toBe('1/4')
  await press(page, 'N')
  expect(await found(page)).toBe('4/4')
  await press(page, '2', 'N')
  expect(await found(page)).toBe('2/4')
  // glint kept /, the query and every n and N. The count's 2 still reached the page.
  expect(await seen(page)).toEqual(['n', '2'])

  await press(page, 'Escape')
  expect(await found(page)).toBe('')
  expect(await page.evaluate(() => CSS.highlights.size)).toBe(0)
  await press(page, 'n')
  expect((await seen(page)).filter((k) => k === 'n')).toHaveLength(2)
})

test('Esc in the bar clears the search and scrolls back to where it started', async () => {
  const page = await open()
  await press(page, '/')
  await page.keyboard.type('far needle')
  expect(await found(page)).toBe('1/1')
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(1000)
  await press(page, 'Escape')
  expect(await bar(page)).toBeNull()
  expect(await found(page)).toBe('')
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('Backspace edits the query, and on an empty query closes the bar', async () => {
  const page = await open()
  await press(page, '/')
  await page.keyboard.type('Nx')
  expect(await bar(page)).toBe('/NxNo matches')
  await press(page, 'Backspace')
  expect(await found(page)).toBe('1/1')
  await press(page, 'Backspace', 'Backspace')
  expect(await bar(page)).toBeNull()
  // Enter with no match just closes, leaving n to the page.
  await press(page, '/')
  await page.keyboard.type('zzz')
  await press(page, 'Enter', 'n')
  expect((await seen(page)).at(-1)).toBe('n')
})

test('a big page stays fast to search', async () => {
  const page = await open('findbig.html')
  await press(page, '/')
  // A person pauses after /. glint reads the page then.
  await new Promise((done) => setTimeout(done, 300))
  const times: number[] = []
  for (const ch of 'elit') {
    await page.keyboard.type(ch)
    times.push(Number(await page.evaluate(() => document.documentElement.dataset.glintFindMs)))
  }
  expect(await bar(page)).toBe('/elit1 of 1000+')
  // Measured at ~4ms for the first key and ~2ms after, on 20,000 paragraphs.
  expect(times[0]).toBeLessThan(40)
  for (const ms of times.slice(1)) expect(ms).toBeLessThan(25)
})
