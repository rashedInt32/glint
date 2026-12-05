// Visual mode: v selects by character, V by line, y copies.
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { KeyInput, Page } from 'puppeteer'
import { start, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await start()
  await h.browser.defaultBrowserContext().overridePermissions(h.baseUrl, ['clipboard-read', 'clipboard-sanitized-write'])
})

afterAll(async () => {
  await h?.close()
})

async function open(): Promise<Page> {
  const page = await h.open('visual.html')
  await page.setViewport({ width: 1000, height: 700 })
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key as KeyInput)
}

const selected = (page: Page) => page.evaluate(() => getSelection()?.toString() ?? '')
const mode = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintVisual ?? '')

test('v starts on the first text on screen, l extends, y copies and leaves', async () => {
  const page = await open()
  await press(page, 'v')
  expect(await mode(page)).toBe('char')
  expect(await selected(page)).toBe('a')
  await press(page, 'l', 'l')
  expect(await selected(page)).toBe('alp')
  await press(page, 'y')
  expect(await mode(page)).toBe('')
  expect(await selected(page)).toBe('')
  await page.waitForFunction(async () => (await navigator.clipboard.readText()) === 'alp')
})

test('w moves to the next word, counts repeat, o swaps the ends, Esc clears', async () => {
  const page = await open()
  await press(page, 'v', 'w')
  expect(await selected(page)).toBe('alpha ')
  await press(page, 'w', 'b')
  expect(await selected(page)).toBe('alpha ')
  // b back to the start leaves the selection empty: browser selections don't
  // keep the first character the way Vim does.
  await press(page, 'b', '3', 'l')
  expect(await selected(page)).toBe('alp')
  // o moves the other end: now l shrinks the selection from the left.
  await press(page, 'o', 'l')
  expect(await selected(page)).toBe('lp')
  // The anchor stays after p, so $ selects from there to the end of the line.
  await press(page, '$')
  expect(await selected(page)).toBe('ha beta gamma')
  await press(page, 'Escape')
  expect(await selected(page)).toBe('')
  expect(await mode(page)).toBe('')
})

test('V selects whole lines; j and k add and drop lines; v switches to characters', async () => {
  const page = await open()
  await press(page, 'V')
  expect(await mode(page)).toBe('line')
  expect(await selected(page)).toBe('alpha beta gamma')
  await press(page, 'j')
  expect((await selected(page)).replace(/\s+/g, ' ')).toBe('alpha beta gamma delta epsilon zeta')
  await press(page, 'k')
  expect(await selected(page)).toBe('alpha beta gamma')
  await press(page, 'v')
  expect(await mode(page)).toBe('char')
  await press(page, 'v')
  expect(await mode(page)).toBe('')
})

test('G and gg extend to the ends of the page', async () => {
  const page = await open()
  await press(page, 'v', 'G')
  expect((await selected(page)).trim().endsWith('needle here')).toBe(true)
  await press(page, 'g', 'g')
  expect(await selected(page)).toBe('')
  await press(page, 'l')
  expect(await selected(page)).toBe('a')
})

test('v after a search starts on the match and ends the search', async () => {
  const page = await open()
  await press(page, '/')
  await page.keyboard.type('needle')
  await press(page, 'Enter', 'v')
  expect(await selected(page)).toBe('needle')
  expect(await page.evaluate(() => document.documentElement.dataset.glintFind)).toBe('')
  await press(page, 'l')
  expect(await selected(page)).toBe('needle ')
})
