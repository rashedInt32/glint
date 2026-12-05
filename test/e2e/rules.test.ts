import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'
import type { Page, WebWorker } from 'puppeteer'
import { start, type Harness } from './harness'

let h: Harness
let worker: WebWorker

beforeAll(async () => {
  h = await start()
  worker = await h.worker()
})

afterEach(async () => {
  await worker.evaluate(() => chrome.storage.sync.clear())
})

afterAll(async () => {
  await h?.close()
})

const setStorage = (items: Record<string, unknown>) => worker.evaluate((i) => chrome.storage.sync.set(i), items)

async function open(): Promise<Page> {
  const page = await h.open('keys.html')
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

const last = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintLast ?? '')
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen)
const tick = () => new Promise((done) => setTimeout(done, 100))

test('an off rule passes every key, live, and removing it brings glint back', async () => {
  const page = await open()
  await setStorage({ rules: [{ host: '127.0.0.1', mode: 'off' }] })
  await tick()
  await page.keyboard.press('j')
  expect(await seen(page)).toContain('keydown:j')
  expect(await last(page)).toBe('')

  await setStorage({ rules: [] })
  await tick()
  await page.keyboard.press('j')
  expect(await last(page)).toBe('scrollDown:1')
})

test('a pass rule hands only its keys to the page', async () => {
  const page = await open()
  await setStorage({ rules: [{ host: '127.0.0.1', mode: 'pass', keys: 'j' }] })
  await tick()
  await page.keyboard.press('j')
  expect(await seen(page)).toContain('keydown:j')
  await page.keyboard.press('k')
  expect(await last(page)).toBe('scrollUp:1')
})

test('a wildcard covers hosts by suffix, an unrelated rule does not', async () => {
  const page = await open()
  await setStorage({ rules: [{ host: '*.0.0.1', mode: 'off' }, { host: 'mail.google.com', mode: 'off' }] })
  await tick()
  await page.keyboard.press('j')
  // "*.0.0.1" covers 127.0.0.1 by suffix, so this site is off.
  expect(await last(page)).toBe('')
  await setStorage({ rules: [{ host: 'mail.google.com', mode: 'off' }] })
  await tick()
  await page.keyboard.press('j')
  expect(await last(page)).toBe('scrollDown:1')
})

test('remapped keys apply live', async () => {
  const page = await open()
  await setStorage({ keymap: { n: 'scrollDown' } })
  await tick()
  await page.keyboard.press('n')
  expect(await last(page)).toBe('scrollDown:1')
})

test('smoothScroll off makes j instant', async () => {
  const page = await h.open('scrollers.html')
  await page.waitForSelector('html[data-glint="ready"]')
  await setStorage({ smoothScroll: false })
  await tick()
  await page.keyboard.press('j')
  // Instant scrolling lands within the same task, no frames needed.
  expect(await page.evaluate(() => scrollY)).toBe(60)
})

test('the toolbar popup turns this site off and back on', async () => {
  const page = await open()
  const [extension] = (await h.browser.extensions()).values()
  await page.bringToFront()
  await page.triggerExtensionAction(extension!)
  const target = await h.browser.waitForTarget((t) => t.url().endsWith('/popup.html'))
  const popup = (await target.asPage())!
  await popup.waitForSelector('#toggle:not([hidden])')
  expect(await popup.$eval('#status', (el) => el.textContent)).toBe('On for 127.0.0.1')

  await popup.click('#toggle')
  await popup.waitForFunction(() => document.getElementById('status')!.textContent!.startsWith('Off'))
  await tick()
  await page.keyboard.press('j')
  expect(await last(page)).toBe('')

  await popup.click('#toggle')
  await popup.waitForFunction(() => document.getElementById('status')!.textContent!.startsWith('On'))
  await tick()
  await page.keyboard.press('j')
  expect(await last(page)).toBe('scrollDown:1')
})
