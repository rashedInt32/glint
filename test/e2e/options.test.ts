import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'
import type { Page, WebWorker } from 'puppeteer'
import { start, type Harness } from './harness'

let h: Harness
let worker: WebWorker
let page: Page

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

const stored = () => worker.evaluate(() => chrome.storage.sync.get(null))

async function open(): Promise<Page> {
  const id = new URL(worker.url()).host
  page = await h.browser.newPage()
  await page.goto(`chrome-extension://${id}/options.html`)
  await page.waitForFunction(() => (document.getElementById('hintChars') as HTMLInputElement).value !== '')
  return page
}

async function replace(selector: string, value: string): Promise<void> {
  await page.$eval(selector, (el) => ((el as HTMLInputElement).value = ''))
  await page.type(selector, value)
}

const status = () => page.$eval('#status', (el) => ({ text: el.textContent ?? '', kind: el.className }))

test('shows the current settings and the key list', async () => {
  await open()
  expect(await page.$eval('#hintChars', (el) => (el as HTMLInputElement).value)).toBe('sadfjklewcmpgh')
  expect(await page.$eval('input[name="theme"]:checked', (el) => (el as HTMLInputElement).value)).toBe('auto')
  const keys = await page.$eval('#keys', (el) => el.textContent ?? '')
  expect(keys).toContain('Scroll down')
  expect(keys).toContain('Open in a new background tab')
})

test('saves valid changes', async () => {
  await open()
  await replace('#hintChars', 'asdfjkl')
  await page.click('input[name="theme"][value="dark"]')
  await page.click('#smoothScroll')
  await replace('#scrollStep', '80')
  await page.click('#save')
  await page.waitForFunction(() => document.getElementById('status')!.className === 'ok')
  expect(await stored()).toMatchObject({ hintChars: 'asdfjkl', theme: 'dark', smoothScroll: false, scrollStep: 80 })
})

test('refuses bad values and keeps storage unchanged', async () => {
  await open()
  await replace('#hintChars', 'aa')
  await replace('#scrollStep', '5')
  await page.click('#save')
  const s = await status()
  expect(s.kind).toBe('error')
  expect(s.text).toContain('Hint letters')
  expect(s.text).toContain('Step')
  expect(await stored()).toEqual({})
})

test('adds rules from bare hosts or pasted URLs, and removes them', async () => {
  await open()
  await page.type('#rule-host', 'https://Mail.Google.com/mail/u/0/')
  await page.click('#add-rule button')
  await page.select('#rule-mode', 'pass')
  await page.type('#rule-host', 'x.com')
  await page.type('#rule-keys', 'jk')
  await page.click('#add-rule button')
  await page.click('#save')
  await page.waitForFunction(() => document.getElementById('status')!.className === 'ok')
  expect((await stored()).rules).toEqual([{ host: 'mail.google.com', mode: 'off' }, { host: 'x.com', mode: 'pass', keys: 'jk' }])

  await page.click('#rules tbody tr:first-child button')
  await page.click('#save')
  await page.waitForFunction(() => document.getElementById('status')!.textContent!.startsWith('Saved'))
  expect((await stored()).rules).toEqual([{ host: 'x.com', mode: 'pass', keys: 'jk' }])
})

test('rejects a rule that is not a site name', async () => {
  await open()
  await page.type('#rule-host', 'not a host!')
  await page.click('#add-rule button')
  expect((await status()).kind).toBe('error')
  expect(await page.$$eval('#rules tbody tr', (rows) => rows.length)).toBe(0)
})

test('the preview follows the theme choice', async () => {
  await open()
  await page.click('input[name="theme"][value="light"]')
  const bg = await page.$eval('#preview-dark .hint', (el) => getComputedStyle(el).backgroundColor)
  expect(bg).toBe('rgba(255, 255, 255, 0.95)')
})
