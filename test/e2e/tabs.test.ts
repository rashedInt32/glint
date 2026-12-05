import { afterAll, beforeAll, expect, test } from 'vitest'
import type { KeyInput, Page, WebWorker } from 'puppeteer'
import { start, type Harness } from './harness'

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

// Without the `tabs` permission the worker sees no URLs, only ids and positions.
// That's the point of leaving it out, so tests find tabs by position.
// Puppeteer always appends a new page as the last tab.
type TabInfo = { index: number; active: boolean }

const tabs = (): Promise<TabInfo[]> =>
  worker.evaluate(async () => (await chrome.tabs.query({ currentWindow: true })).map((t) => ({ index: t.index, active: t.active })))

const count = async (): Promise<number> => (await tabs()).length
const activeIndex = async (): Promise<number> => (await tabs()).find((t) => t.active)?.index ?? -1

async function open(name: string): Promise<{ page: Page; index: number }> {
  const page = await h.open(`basic.html?${name}`)
  await page.waitForSelector('html[data-glint="ready"]')
  return { page, index: (await count()) - 1 }
}

const press = async (page: Page, ...keys: KeyInput[]) => {
  for (const key of keys) await page.keyboard.press(key)
}

const until = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 50; i++) {
    if (await check()) return
    await new Promise((done) => setTimeout(done, 50))
  }
  throw new Error('condition never became true')
}

test('K, J, g0 and g$ switch tabs', async () => {
  await open('a')
  const b = await open('b')
  await open('c')
  const last = (await count()) - 1

  await press(b.page, 'K')
  await until(async () => (await activeIndex()) === b.index + 1)
  await press(b.page, 'J')
  await until(async () => (await activeIndex()) === b.index - 1)
  await press(b.page, 'g', '0')
  await until(async () => (await activeIndex()) === 0)
  await press(b.page, 'g', '$')
  await until(async () => (await activeIndex()) === last)
})

test('x closes the tab, X brings it back', async () => {
  const { page } = await open('closeme')
  const before = await count()
  // The tab closes on keydown, so there's no page left to send keyup to.
  await page.keyboard.down('x')
  await until(async () => (await count()) === before - 1)
  const other = await open('other')
  await press(other.page, 'X')
  await until(async () => (await count()) === before + 1)
})

test('t opens an active tab right of the current one', async () => {
  const me = await open('new')
  const before = await count()
  await press(me.page, 't')
  await until(async () => (await count()) === before + 1)
  await until(async () => (await activeIndex()) === me.index + 1)
})

test('yt duplicates the tab next to it', async () => {
  const me = await open('dup')
  const before = await count()
  await press(me.page, 'y', 't')
  await until(async () => (await count()) === before + 1)
  const copy = (await h.browser.pages()).find((p) => p !== me.page && p.url().endsWith('?dup'))
  expect(copy).toBeDefined()
})

test('H and L walk history, r reloads', async () => {
  const { page } = await open('one')
  await page.goto(`${h.baseUrl}/basic.html?two`)
  await page.waitForSelector('html[data-glint="ready"]')
  await Promise.all([page.waitForNavigation(), press(page, 'H')])
  expect(page.url()).toMatch(/\?one$/)
  await Promise.all([page.waitForNavigation(), press(page, 'L')])
  expect(page.url()).toMatch(/\?two$/)
  await page.evaluate(() => ((window as unknown as { mark: number }).mark = 1))
  await Promise.all([page.waitForNavigation(), press(page, 'r')])
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBeUndefined()
})

test('gi focuses the first text field', async () => {
  const page = await h.open('keys.html')
  await page.waitForSelector('html[data-glint="ready"]')
  await press(page, 'g', 'i')
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('field')
})

test('yy copies the URL on a secure page', async () => {
  const { page } = await open('copy-secure')
  await press(page, 'y', 'y')
  await until(async () => (await page.evaluate(() => navigator.clipboard.readText())).endsWith('?copy-secure'))
})

test('yy copies the URL on a plain-http page', async () => {
  const page = await h.open(`${h.insecureUrl}/basic.html?copy-insecure`)
  await page.waitForSelector('html[data-glint="ready"]')
  expect(await page.evaluate(() => isSecureContext)).toBe(false)
  await press(page, 'y', 'y')
  const reader = await open('reader')
  await until(async () => (await reader.page.evaluate(() => navigator.clipboard.readText())).endsWith('?copy-insecure'))
})

type TabState = { id: number; index: number; pinned: boolean; muted: boolean }
const states = (): Promise<TabState[]> =>
  worker.evaluate(async () =>
    (await chrome.tabs.query({ currentWindow: true })).map((t) => ({ id: t.id!, index: t.index, pinned: t.pinned, muted: !!t.mutedInfo?.muted })))
const stateAt = async (index: number) => (await states()).find((t) => t.index === index)!
const byId = async (id: number) => (await states()).find((t) => t.id === id)

const alt = async (page: Page, code: KeyInput) => {
  await page.keyboard.down('Alt')
  await page.keyboard.press(code)
  await page.keyboard.up('Alt')
}

test('a count moves several tabs: 2K', async () => {
  const a = await open('count-a')
  await open('count-b')
  await open('count-c')
  await worker.evaluate(async (i) => {
    const [t] = await chrome.tabs.query({ currentWindow: true, index: i })
    await chrome.tabs.update(t!.id!, { active: true })
  }, a.index)
  await press(a.page, '2', 'K')
  await until(async () => (await activeIndex()) === a.index + 2)
})

test('^ goes back to the tab used last', async () => {
  const a = await open('last-a')
  const b = await open('last-b')
  await press(b.page, 'J')
  await until(async () => (await activeIndex()) === a.index)
  await press(a.page, '^')
  await until(async () => (await activeIndex()) === b.index)
})

test('>> and << move the tab', async () => {
  const a = await open('move-a')
  await open('move-b')
  const id = (await stateAt(a.index)).id
  await press(a.page, '>', '>')
  await until(async () => (await byId(id))?.index === a.index + 1)
  await press(a.page, '<', '<')
  await until(async () => (await byId(id))?.index === a.index)
})

test('Alt+p pins and unpins, Alt+m mutes and unmutes', async () => {
  const a = await open('pin')
  const id = (await stateAt(a.index)).id
  await alt(a.page, 'KeyP')
  await until(async () => (await byId(id))?.pinned === true)
  await alt(a.page, 'KeyP')
  await until(async () => (await byId(id))?.pinned === false)
  await alt(a.page, 'KeyM')
  await until(async () => (await byId(id))?.muted === true)
  await alt(a.page, 'KeyM')
  await until(async () => (await byId(id))?.muted === false)
})

test('W moves the tab to a new window', async () => {
  const a = await open('window')
  const windows = () => worker.evaluate(async () => (await chrome.windows.getAll()).length)
  const before = await windows()
  await press(a.page, 'W')
  await until(async () => (await windows()) === before + 1)
})

test('3x closes this tab and the two to its right, 3X brings all three back', async () => {
  const keep = await open('keep')
  const first = await open('close-1')
  await open('close-2')
  await open('close-3')
  const before = await count()
  await first.page.keyboard.press('3')
  await first.page.keyboard.down('x')
  await until(async () => (await count()) === before - 3)
  await press(keep.page, '3', 'X')
  await until(async () => (await count()) === before)
})
