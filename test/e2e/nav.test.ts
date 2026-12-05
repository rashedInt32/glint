// ]] [[ gu gU, marks and counts.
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

async function open(fixture: string): Promise<Page> {
  const page = await h.open(fixture)
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key as KeyInput)
}

const navigates = async (page: Page, ...keys: string[]) => {
  await Promise.all([page.waitForNavigation(), press(page, ...keys)])
  return page.url()
}

const settle = (page: Page, want: number) =>
  page.waitForFunction(`Math.round(scrollY) === ${want}`, { timeout: 3_000 })

const toast = (page: Page) => page.waitForFunction(() => document.documentElement.dataset.glintToast, { timeout: 3_000 }).then((h) => h.jsonValue())

test(']] follows the Next link, skipping long sentences and hidden links', async () => {
  const page = await open('pager.html')
  expect(await navigates(page, ']', ']')).toMatch(/\/pager\.html\?page=2$/)
})

test('[[ follows the Previous link', async () => {
  const page = await open('pager.html')
  expect(await navigates(page, '[', '[')).toMatch(/\/pager\.html\?page=0$/)
})

test('a rel=next link wins over link text', async () => {
  const page = await open('pager.html?rel')
  expect(await navigates(page, ']', ']')).toMatch(/\/basic\.html\?rel-next$/)
})

test(']] with no pager link says so and stays', async () => {
  const page = await open('pager.html?none')
  await press(page, ']', ']')
  expect(await toast(page)).toBe('No next page link here')
  expect(page.url()).toMatch(/\?none$/)
})

// The fixture server has no page at /, so read where the request went.
const requested = async (page: Page, ...keys: string[]) => {
  const [response] = await Promise.all([page.waitForNavigation(), press(page, ...keys)])
  return response?.url()
}

test('gu goes up a level, gU to the root', async () => {
  const page = await open('basic.html?q=1#x')
  expect(await requested(page, 'g', 'u')).toBe(`${h.baseUrl}/`)
  const again = await open('basic.html')
  expect(await requested(again, 'g', 'U')).toBe(`${h.baseUrl}/`)
})

test('a count scrolls that many steps, and the digits still reach the page', async () => {
  const page = await open('scrollers.html')
  await page.evaluate(() => {
    ;(window as unknown as { keys: string[] }).keys = []
    addEventListener('keydown', (e) => (window as unknown as { keys: string[] }).keys.push(e.key))
  })
  await press(page, '3', 'j')
  await settle(page, 180)
  expect(await page.evaluate(() => (window as unknown as { keys: string[] }).keys)).toEqual(['3'])
  await press(page, '2', 'd')
  await page.waitForFunction(`Math.round(scrollY) === 180 + innerHeight`, { timeout: 3_000 })
})

test('m saves a spot, ` jumps to it, ` ` jumps back', async () => {
  const page = await open('scrollers.html')
  await press(page, 'j', 'j')
  await settle(page, 120)
  await press(page, 'm', 'a')
  expect(await toast(page)).toBe('Saved mark a')
  await press(page, 'G')
  await page.waitForFunction(() => scrollY > 1000, { timeout: 3_000 })
  const bottom = await page.evaluate(() => Math.round(scrollY))
  await press(page, '`', 'a')
  await settle(page, 120)
  await press(page, '`', '`')
  await settle(page, bottom)
  // gg is a jump too, so ` ` comes back from it.
  await press(page, 'g', 'g')
  await settle(page, 0)
  await press(page, '`', '`')
  await settle(page, bottom)
})

test('a missing mark says so, and Escape cancels a mark without touching the page', async () => {
  const page = await open('scrollers.html')
  await press(page, '`', 'q')
  expect(await toast(page)).toBe('No mark q on this page')
  await press(page, 'm', 'Escape', 'j')
  await settle(page, 60)
})
