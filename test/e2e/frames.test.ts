// glint in iframes: keys work in a focused frame, and hints cover every
// visible frame with labels unique across the tab.
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { Frame, Page } from 'puppeteer'
import { start, type Harness } from './harness'
import { waitForHints, waitForNoHints } from './hintkit'

let h: Harness

beforeAll(async () => {
  h = await start()
  await h.browser.defaultBrowserContext().overridePermissions(h.baseUrl, ['clipboard-read', 'clipboard-sanitized-write'])
})

afterAll(async () => {
  await h?.close()
})

async function open(): Promise<Page> {
  // One tab at a time: focus inside a frame doesn't hold across several open tabs headless.
  for (const old of await h.browser.pages()) await old.close()
  const page = await h.open('frames.html')
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

function frame(page: Page, name: 'same' | 'cross' | 'doc' | 'far' | 'gone'): Frame {
  const found = page.frames().find((f) => (name === 'doc' ? f.url() === 'about:srcdoc' : new URL(f.url()).search === `?${name}`))
  if (!found) throw new Error(`no ${name} frame`)
  return found
}

// [element id, label] for every hinted element in one frame.
const labels = (f: Frame) =>
  f.evaluate(() => [...document.querySelectorAll('[data-glint-target]')].map((el) => [el.id, el.getAttribute('data-glint-target')!] as const))

const labelIn = async (f: Frame, id: string): Promise<string> => {
  await f.waitForSelector(`#${id}[data-glint-target]`, { timeout: 5_000 })
  return f.$eval(`#${id}`, (el) => el.getAttribute('data-glint-target')!)
}

// Headless Chrome sometimes drops focus a frame just took from a click, so
// click until the frame really holds it.
async function focusFrame(f: Frame): Promise<void> {
  await f.page().bringToFront()
  for (let i = 0; i < 5; i++) {
    await (await f.$('#spot'))!.click()
    if (await f.waitForFunction(() => document.hasFocus(), { timeout: 300 }).then(() => true, () => false)) break
  }
  await f.waitForSelector('html[data-glint="ready"]', { timeout: 5_000 })
}

test('hints cover the top frame and every visible child frame, with labels unique across all', async () => {
  const page = await open()
  await page.keyboard.press('f')
  await waitForHints(page)
  const same = await labelIn(frame(page, 'same'), 'c1')
  const cross = await labelIn(frame(page, 'cross'), 'c1')
  const doc = await labelIn(frame(page, 'doc'), 'd1')
  const top = await labels(page.mainFrame())
  expect(top.map(([id]) => id)).toEqual(['top-link'])

  const all = [
    ...top, ...(await labels(frame(page, 'same'))), ...(await labels(frame(page, 'cross'))), ...(await labels(frame(page, 'doc'))),
  ].map(([, label]) => label)
  expect(new Set(all).size).toBe(all.length)
  expect(all).toEqual(expect.arrayContaining([same, cross, doc]))
  expect(all.length).toBe(Number(await page.evaluate(() => document.documentElement.dataset.glintHints)))

  // Off screen and display:none frames get nothing.
  expect(await labels(frame(page, 'far'))).toEqual([])
  expect(await labels(frame(page, 'gone'))).toEqual([])

  await page.keyboard.press('Escape')
  await waitForNoHints(page)
  await frame(page, 'cross').waitForFunction(() => !document.querySelector('[data-glint-target]'))
})

test('typing a child frame label clicks in that frame', async () => {
  const page = await open()
  await page.keyboard.press('f')
  const label = await labelIn(frame(page, 'cross'), 'c2')
  await page.keyboard.type(label)
  await frame(page, 'cross').waitForFunction(() => location.hash === '#two', { timeout: 5_000 })
  await waitForNoHints(page)
  expect(await page.evaluate(() => location.hash)).toBe('')
})

test('child frames stay idle until they get focus', async () => {
  const page = await open()
  const ready = (f: Frame) => f.evaluate(() => document.documentElement.dataset.glint ?? '')
  expect(await ready(frame(page, 'same'))).toBe('')
  expect(await ready(frame(page, 'cross'))).toBe('')
  await focusFrame(frame(page, 'cross'))
  expect(await ready(frame(page, 'cross'))).toBe('ready')
  expect(await ready(frame(page, 'same'))).toBe('')
})

test('j scrolls the focused child frame, not the page', async () => {
  const page = await open()
  const child = frame(page, 'cross')
  await focusFrame(child)
  await page.keyboard.press('j')
  await child.waitForFunction(() => scrollY > 0, { timeout: 5_000 })
  expect(await page.evaluate(() => scrollY)).toBe(0)
  expect(await child.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([])
})

test('f in a focused child frame hints every frame, and its keys pick a top frame link', async () => {
  const page = await open()
  const child = frame(page, 'same')
  await focusFrame(child)
  await page.keyboard.press('f')
  await waitForHints(page)
  const label = await page.$eval('#top-link', (el) => el.getAttribute('data-glint-target')!)
  await labelIn(frame(page, 'cross'), 'c1')
  await page.keyboard.type(label)
  await page.waitForFunction(() => location.hash === '#top', { timeout: 5_000 })
  // The child page never saw the keys glint used.
  expect(await child.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([])
})

test('Shift in a focused child frame tints the hints in every frame', async () => {
  const page = await open()
  await focusFrame(frame(page, 'same'))
  await page.keyboard.press('f')
  await labelIn(frame(page, 'cross'), 'c1')
  const mode = (f: Frame) => f.evaluate(() => document.querySelector('glint-ui')?.shadowRoot?.querySelector<HTMLElement>('.layer')?.dataset.mode)
  await page.keyboard.down('Shift')
  await frame(page, 'cross').waitForFunction(
    () => document.querySelector('glint-ui')?.shadowRoot?.querySelector<HTMLElement>('.layer')?.dataset.mode === 'background',
    { timeout: 5_000 },
  )
  expect(await mode(page.mainFrame())).toBe('background')
  await page.keyboard.up('Shift')
  await page.keyboard.press('Escape')
  await waitForNoHints(page)
})

test('yf copies a child frame link URL', async () => {
  const page = await open()
  await page.keyboard.press('y')
  await page.keyboard.press('f')
  const label = await labelIn(frame(page, 'same'), 'c2')
  await page.keyboard.type(label)
  await page.waitForFunction(async () => (await navigator.clipboard.readText()).endsWith('/frame-child.html?same#two'), { timeout: 5_000 })
})

test('? in a focused child frame opens help in the top frame, and Escape closes it', async () => {
  const page = await open()
  await focusFrame(frame(page, 'cross'))
  await page.keyboard.press('?')
  await page.waitForSelector('html[data-glint-help="open"]', { timeout: 5_000 })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.documentElement.dataset.glintHelp, { timeout: 5_000 })
})

test('an orphaned script in a focused child frame throws nothing and hands keys back', async () => {
  const page = await open()
  const child = frame(page, 'same')
  await focusFrame(child)
  const errors: string[] = []
  const cdp = await page.createCDPSession()
  cdp.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text))
  await cdp.send('Runtime.enable')

  const worker = await h.worker()
  await worker.evaluate(() => chrome.runtime.reload()).catch(() => {})
  await new Promise((d) => setTimeout(d, 1_000))

  for (const key of ['j', 'f', 'g', 'g', '?']) await page.keyboard.press(key as never)
  await new Promise((d) => setTimeout(d, 300))
  expect(errors).toEqual([])
  expect(await child.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(['j', 'f', 'g', 'g', '?'])
})
