import { afterAll, beforeAll, expect, test } from 'vitest'
import type { Page, WebWorker } from 'puppeteer'
import { start, type Harness } from './harness'
import { expected, hintCount, hinted, labelOf, shiftType, waitForHints, waitForNoHints } from './hintkit'

let h: Harness
let worker: WebWorker

beforeAll(async () => {
  h = await start()
  worker = await h.worker()
  await h.browser.defaultBrowserContext().overridePermissions(h.baseUrl, ['clipboard-read', 'clipboard-sanitized-write'])
})

afterAll(async () => {
  await h?.close()
})

async function open(): Promise<Page> {
  const page = await h.open('controls.html')
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

async function hints(page: Page, ...keys: string[]): Promise<void> {
  for (const key of keys) await page.keyboard.press(key as never)
  await waitForHints(page)
}

const tabCount = () => worker.evaluate(async () => (await chrome.tabs.query({ currentWindow: true })).length)
const activeIndex = () => worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]!.index)
const win = <T>(page: Page, name: string) => page.evaluate((n) => (window as unknown as Record<string, T>)[n], name)

test('f hints exactly the reachable controls, shadow roots included', async () => {
  const page = await open()
  await hints(page, 'f')
  expect(await hinted(page)).toEqual(await expected(page))
  // Plus one button in an open shadow root and one in a closed one.
  expect(await hintCount(page)).toBe((await expected(page)).length + 2)
  expect(await page.evaluate(() => document.querySelector('#open-host')!.shadowRoot!.querySelector('#shadow-open')!.hasAttribute('data-glint-target'))).toBe(true)
})

test('typing a label clicks it and closes hint mode', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.keyboard.type(await labelOf(page, '#button'))
  await waitForNoHints(page)
  expect(await win(page, 'clicks')).toBe(1)
})

test('f on a link follows it', async () => {
  const page = await open()
  await hints(page, 'f')
  await Promise.all([page.waitForNavigation(), page.keyboard.type(await labelOf(page, '#link'))])
  expect(page.url()).toMatch(/\/basic\.html#from-controls$/)
})

test('F opens a link in a background tab next to this one', async () => {
  const page = await open()
  const before = await tabCount()
  await hints(page, 'F')
  await page.keyboard.type(await labelOf(page, '#link'))
  await page.waitForFunction(() => true)
  for (let i = 0; i < 40 && (await tabCount()) === before; i++) await new Promise((d) => setTimeout(d, 50))
  expect(await tabCount()).toBe(before + 1)
  expect(page.url()).toMatch(/controls\.html$/)
  const opened = (await h.browser.pages()).find((p) => p.url().endsWith('#from-controls'))
  expect(opened).toBeDefined()
})

test('F on a javascript: link runs it in the page and opens no tab', async () => {
  const page = await open()
  const before = await tabCount()
  await hints(page, 'F')
  await page.keyboard.type(await labelOf(page, '#js'))
  await page.waitForFunction(() => (window as unknown as { jsran?: number }).jsran === 1)
  expect(await tabCount()).toBe(before)
})

test('f on a javascript: link runs it in the page', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.keyboard.type(await labelOf(page, '#js'))
  await page.waitForFunction(() => (window as unknown as { jsran?: number }).jsran === 1)
})

test('yf copies the link URL', async () => {
  const page = await open()
  await hints(page, 'y', 'f')
  await page.keyboard.type(await labelOf(page, '#link'))
  await page.waitForFunction(async () => (await navigator.clipboard.readText()).endsWith('/basic.html#from-controls'))
})

test('f on a text field focuses it with the caret at the end', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.keyboard.type(await labelOf(page, '#text'))
  const state = await page.$eval('#text', (el) => ({
    focused: document.activeElement === el,
    caret: (el as HTMLInputElement).selectionStart,
    length: (el as HTMLInputElement).value.length,
  }))
  expect(state.focused).toBe(true)
  expect(state.caret).toBe(state.length)
})

test('f toggles a checkbox and clicks an onclick region', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.keyboard.type(await labelOf(page, '#checkbox'))
  expect(await page.$eval('#checkbox', (el) => (el as HTMLInputElement).checked)).toBe(true)
  await hints(page, 'f')
  await page.keyboard.type(await labelOf(page, '#onclick'))
  expect(await win(page, 'divClicks')).toBe(1)
})

test('/ filters by text and a unique match acts at once', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.keyboard.press('/')
  await page.keyboard.type('onc')
  await waitForNoHints(page)
  expect(await win(page, 'divClicks')).toBe(1)
})

test('a button inside a closed shadow root can be clicked', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.keyboard.press('/')
  await page.keyboard.type('shadow c')
  await waitForNoHints(page)
  expect(await win(page, 'closedClicks')).toBe(1)
})

test('after filtering, Tab goes back to typing labels on what is left', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.keyboard.press('/')
  await page.keyboard.type('link')
  await page.keyboard.press('Tab')
  expect(await hinted(page)).toEqual(['inner-link', 'js', 'link'])
  await Promise.all([page.waitForNavigation(), page.keyboard.type(await labelOf(page, '#inner-link'))])
  expect(page.url()).toMatch(/#inner$/)
})

test('Shift + label opens a link in a background tab, like Vimium', async () => {
  const page = await open()
  const before = await tabCount()
  await hints(page, 'f')
  await shiftType(page, await labelOf(page, '#link'))
  for (let i = 0; i < 40 && (await tabCount()) === before; i++) await new Promise((d) => setTimeout(d, 50))
  expect(await tabCount()).toBe(before + 1)
  expect(page.url()).toMatch(/controls\.html$/)
  expect(await activeIndex()).toBe(before - 1) // still on this page
})

test('in F mode, Shift + label opens in this tab instead', async () => {
  const page = await open()
  await hints(page, 'F')
  await Promise.all([page.waitForNavigation(), shiftType(page, await labelOf(page, '#link'))])
  expect(page.url()).toMatch(/#from-controls$/)
})

test('Ctrl + label opens a link in a new front tab', async () => {
  const page = await open()
  const before = await tabCount()
  await hints(page, 'f')
  const label = await labelOf(page, '#link')
  await page.keyboard.down('Control')
  for (const ch of label) await page.keyboard.press(`Key${ch.toUpperCase()}` as never)
  await page.keyboard.up('Control')
  for (let i = 0; i < 40 && (await tabCount()) === before; i++) await new Promise((d) => setTimeout(d, 50))
  expect(await tabCount()).toBe(before + 1)
  // This page was the last tab, so the new one sits right after it, at index `before`.
  expect(await activeIndex()).toBe(before)
  const opened = (await h.browser.pages()).find((p) => p.url().endsWith('#from-controls'))
  expect(opened).toBeDefined()
})

test('holding Shift tints the hints, letting go untints them', async () => {
  const page = await open()
  await hints(page, 'f')
  const mode = () => page.evaluate(() => (document.querySelector('glint-ui')!.shadowRoot!.querySelector('.layer') as HTMLElement).dataset.mode)
  expect(await mode()).toBe('click')
  await page.keyboard.down('Shift')
  expect(await mode()).toBe('background')
  const fill = await page.evaluate(() => getComputedStyle(document.querySelector('glint-ui')!.shadowRoot!.querySelector('.hint')!).backgroundColor)
  expect(fill).toBe('rgb(67, 181, 129)') // filled teal, not just a border
  await page.keyboard.up('Shift')
  expect(await mode()).toBe('click')
  await page.keyboard.down('Control')
  expect(await mode()).toBe('foreground')
  await page.keyboard.up('Control')
})

test('Backspace undoes a typed letter, Escape closes', async () => {
  const page = await open()
  await hints(page, 'f')
  const label = await labelOf(page, '#button')
  if (label.length > 1) {
    await page.keyboard.press(label[0] as never)
    await page.keyboard.press('Backspace')
  }
  await page.keyboard.press('Escape')
  await waitForNoHints(page)
  expect(await win(page, 'clicks')).toBeUndefined()
})

test('scrolling the page closes hint mode', async () => {
  const page = await open()
  await hints(page, 'f')
  await page.evaluate(() => scrollBy(0, 200))
  await waitForNoHints(page)
})

test('a page cannot drive hint mode with fake keys', async () => {
  const page = await open()
  await hints(page, 'f')
  const label = await labelOf(page, '#button')
  await page.evaluate((l) => {
    for (const key of l) window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  }, label)
  expect(await hintCount(page)).toBeGreaterThan(0)
  expect(await win(page, 'clicks')).toBeUndefined()
})

const alt = async (page: Page, code: 'KeyF' | 'KeyP' | 'KeyM') => {
  await page.keyboard.down('Alt')
  await page.keyboard.press(code)
  await page.keyboard.up('Alt')
}

test('Alt+f opens several links in background tabs, hints come back until Escape', async () => {
  const page = await open()
  const before = await tabCount()
  await alt(page, 'KeyF')
  await waitForHints(page)
  await page.keyboard.type(await labelOf(page, '#link'))
  for (let i = 0; i < 40 && (await tabCount()) === before; i++) await new Promise((d) => setTimeout(d, 50))
  expect(await tabCount()).toBe(before + 1)
  await waitForHints(page)
  await page.keyboard.type(await labelOf(page, '#inner-link'))
  for (let i = 0; i < 40 && (await tabCount()) === before + 1; i++) await new Promise((d) => setTimeout(d, 50))
  expect(await tabCount()).toBe(before + 2)
  await waitForHints(page)
  await page.keyboard.press('Escape')
  await waitForNoHints(page)
  expect(page.url()).toMatch(/controls\.html$/)
})

test('gh hovers without clicking, and the next hover leaves the first', async () => {
  const page = await h.open('hover.html')
  await page.waitForSelector('html[data-glint="ready"]')
  await hints(page, 'g', 'h')
  const first = await page.$eval('#one button', (el) => el.getAttribute('data-glint-target')!)
  await page.keyboard.type(first)
  await waitForNoHints(page)
  expect(await page.$eval('#one', (el) => el.classList.contains('open'))).toBe(true)
  await hints(page, 'g', 'h')
  await page.keyboard.type(await page.$eval('#two button', (el) => el.getAttribute('data-glint-target')!))
  await waitForNoHints(page)
  expect(await win<string[]>(page, 'log')).toEqual(['enter one', 'leave one', 'enter two'])
})
