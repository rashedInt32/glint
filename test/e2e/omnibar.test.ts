// o, O, b, B, T, p and P. Test builds hold the optional permissions as
// required ones. "Not granted yet" is faked with a testDenied list in local storage.
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'
import type { Frame, Page, WebWorker } from 'puppeteer'
import { inflateSync } from 'node:zlib'
import { start, type Harness } from './harness'

// RGB of the first pixel of a PNG. For the first pixel every PNG row filter
// leaves the bytes as they are, so no unfiltering is needed.
function firstPixel(png: Uint8Array): number[] {
  const buf = Buffer.from(png)
  const data: Buffer[] = []
  for (let at = 8; at < buf.length;) {
    const length = buf.readUInt32BE(at)
    if (buf.toString('ascii', at + 4, at + 8) === 'IDAT') data.push(buf.subarray(at + 8, at + 8 + length))
    at += 12 + length
  }
  return [...inflateSync(Buffer.concat(data)).subarray(1, 4)]
}

let h: Harness
let worker: WebWorker

beforeAll(async () => {
  h = await start()
  worker = await h.worker()
  await h.browser.defaultBrowserContext().overridePermissions(h.baseUrl, ['clipboard-read', 'clipboard-sanitized-write'])
  // Searches go to the fixture host, which has no https server: the request
  // fails fast and never leaves the machine.
  await worker.evaluate(() => chrome.storage.sync.set({ searchUrl: 'https://glint.test/search?q=%s' }))
})

afterEach(async () => {
  await worker.evaluate(() => chrome.storage.local.remove('testDenied'))
})

afterAll(async () => {
  await h?.close()
})

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

// Each check gets a second. An evaluate in an iframe that's still attaching
// can hang rather than fail, and a hung check must not eat the whole test.
const until = async (check: () => Promise<boolean>, what = 'condition') => {
  for (let i = 0; i < 80; i++) {
    if (await Promise.race([check().catch(() => false), sleep(1000).then(() => false)])) return
    await sleep(50)
  }
  throw new Error(`${what} never became true`)
}

async function open(name: string): Promise<Page> {
  const page = await h.open(`basic.html?${name}`)
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

const deny = (...permissions: string[]) => worker.evaluate((p) => chrome.storage.local.set({ testDenied: p }), permissions)

async function omnibar(page: Page, ...keys: string[]): Promise<Frame> {
  for (const key of keys) await page.keyboard.press(key as never)
  let frame: Frame | undefined
  await until(async () => {
    frame = page.frames().find((f) => f.url().includes('/omnibar.html#'))
    return !!frame && (await frame.evaluate(() => document.documentElement.dataset.ready === '1'))
  }, 'omnibar ready')
  return frame!
}

type RowInfo = [kind: string, title: string, url: string]
const rows = (frame: Frame): Promise<RowInfo[]> =>
  frame.evaluate(() => JSON.parse(document.documentElement.dataset.rows ?? '[]') as [string, string, string][])

const omnibarOpen = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintOmnibar ?? '')

// Esc removes the iframe while its keydown is still being handled. Sending
// the keyup to a frame that no longer exists can hang the test driver, so
// the key goes down, the omnibar closes, then the key comes up on the page.
async function escape(page: Page): Promise<void> {
  await page.keyboard.down('Escape')
  await until(async () => (await omnibarOpen(page)) === '', 'closed')
  await page.keyboard.up('Escape')
}

const tabUrls = () => worker.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url ?? ''))

test('o takes focus in a transparent iframe, and Esc closes it and gives the page its keys back', async () => {
  const page = await open('esc')
  await page.evaluate(() => (document.body.style.background = 'rgb(0, 0, 0)'))
  const frame = await omnibar(page, 'o')
  expect(await omnibarOpen(page)).toBe('url')
  expect(await frame.evaluate(() => document.hasFocus())).toBe(true)
  // Outside the box the page still shows through.
  await page.bringToFront()
  const shot = await page.screenshot({ clip: { x: 5, y: 5, width: 1, height: 1 }, encoding: 'binary' })
  expect(firstPixel(shot)).toEqual([0, 0, 0])
  await escape(page)
  expect(await page.evaluate(() => document.querySelector('glint-ui'))).toBeNull()
  await page.keyboard.press('j')
  await until(async () => (await page.evaluate(() => document.documentElement.dataset.glintLast ?? '')).startsWith('scrollDown'))
})

test('o opens a typed URL in this tab, and words become a search', async () => {
  const page = await open('typed')
  await omnibar(page, 'o')
  await page.keyboard.type(`127.0.0.1:${new URL(h.baseUrl).port}/basic.html?went`)
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')])
  expect(page.url()).toBe(`${h.baseUrl}/basic.html?went`)

  await page.waitForSelector('html[data-glint="ready"]')
  const frame = await omnibar(page, 'o')
  await page.keyboard.type('hello world')
  await until(async () => (await rows(frame))[0]?.[0] === 'search')
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().startsWith('https://glint.test/search')),
    page.keyboard.press('Enter'),
  ])
  expect(request.url()).toBe('https://glint.test/search?q=hello%20world')
})

test('O opens in a new tab, and javascript: text is only ever a search', async () => {
  const page = await open('newtab')
  const frame = await omnibar(page, 'O')
  await page.keyboard.type('javascript:alert(1)')
  await until(async () => (await rows(frame))[0]?.[0] === 'search')
  expect((await rows(frame))[0]![2]).toBe('https://glint.test/search?q=javascript%3Aalert(1)')
  await frame.$eval('#query', (el) => {
    ;(el as HTMLInputElement).value = ''
    el.dispatchEvent(new Event('input'))
  })
  await page.keyboard.type(`${h.baseUrl}/basic.html?opened-new`)
  await page.keyboard.press('Enter')
  await until(async () => (await tabUrls()).some((u) => u.endsWith('?opened-new')), 'new tab')
  expect(page.url()).toMatch(/\?newtab$/)
})

test('o suggests history and bookmarks, highlighted, without touching the page DOM', async () => {
  const visited = await open('visited-page')
  await visited.evaluate(() => (document.title = 'Zebra history page'))
  await worker.evaluate((url) => chrome.history.addUrl({ url }), `${h.baseUrl}/basic.html?visited-page`)
  const page = await open('suggest')
  const frame = await omnibar(page, 'o')
  await page.keyboard.type('visited-page')
  await until(async () => (await rows(frame)).some(([kind, , url]) => kind === 'history' && url.endsWith('?visited-page')), 'history row')
  expect(await frame.$$eval('mark', (m) => m.map((x) => x.textContent))).toContain('visited-page')
  // The page's own DOM, shadow root included, holds none of it.
  const pageText = await page.evaluate(() => document.documentElement.outerHTML + (document.querySelector('glint-ui')?.shadowRoot?.innerHTML ?? ''))
  expect(pageText).not.toContain('visited-page"')
  expect(pageText).not.toContain('Zebra')
  await escape(page)
})

test('o without history access offers one Allow row, and Enter on it brings suggestions in', async () => {
  await deny('history', 'bookmarks')
  const page = await open('allow-history')
  const frame = await omnibar(page, 'o')
  expect(await rows(frame)).toEqual([['allow', 'Show history and bookmarks here', 'Press Enter on this row, then Chrome asks once.']])
  await page.keyboard.press('Enter')
  await until(async () => (await rows(frame)).every(([kind]) => kind !== 'allow'), 'allowed')
  expect(await worker.evaluate(async () => (await chrome.storage.local.get('testDenied')).testDenied)).toEqual([])
  await escape(page)
})

test('T finds a tab by title and switches to it', async () => {
  const target = await open('zebra-tab')
  await target.evaluate(() => (document.title = 'Quokka dashboard'))
  const page = await open('switcher')
  const frame = await omnibar(page, 'T')
  await page.keyboard.type('quokka')
  await until(async () => (await rows(frame))[0]?.[1] === 'Quokka dashboard', 'tab row')
  await page.keyboard.press('Enter')
  await until(() => target.evaluate(() => document.visibilityState === 'visible'), 'switched')
  await until(async () => (await omnibarOpen(page)) === '', 'closed')
})

test('T without tab access shows only the Allow row', async () => {
  await deny('tabs')
  const page = await open('no-tabs')
  const frame = await omnibar(page, 'T')
  expect((await rows(frame)).map(([kind]) => kind)).toEqual(['allow'])
  await escape(page)
})

test('b searches bookmarks and opens one, B in a new tab', async () => {
  const url = `${h.baseUrl}/basic.html?bookmarked`
  await worker.evaluate((u) => chrome.bookmarks.create({ title: 'Glint fixture bookmark', url: u }), url)
  await worker.evaluate(() => chrome.bookmarks.create({ title: 'Glint bookmarklet', url: 'javascript:alert(1)' }))
  const page = await open('bookmarks')
  const frame = await omnibar(page, 'b')
  await page.keyboard.type('glint')
  await until(async () => (await rows(frame)).some(([, title]) => title === 'Glint fixture bookmark'), 'bookmark row')
  // Bookmarklets never show: they'd run script.
  expect((await rows(frame)).some(([, title]) => title === 'Glint bookmarklet')).toBe(false)
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')])
  expect(page.url()).toBe(url)
})

test('p opens the copied URL in this tab, P in a new one, and the page never sees the text', async () => {
  const page = await open('paste')
  await page.evaluate((u) => navigator.clipboard.writeText(u), `${h.baseUrl}/basic.html?from-clipboard`)
  await Promise.all([page.waitForNavigation(), page.keyboard.press('p')])
  expect(page.url()).toBe(`${h.baseUrl}/basic.html?from-clipboard`)

  await page.waitForSelector('html[data-glint="ready"]')
  await page.evaluate((u) => navigator.clipboard.writeText(u), `${h.baseUrl}/basic.html?from-clipboard-new`)
  await page.keyboard.press('P')
  await until(async () => (await tabUrls()).some((u) => u.endsWith('?from-clipboard-new')), 'new tab')
})

test('p with an empty clipboard says so', async () => {
  const page = await open('empty-clip')
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.keyboard.press('p')
  await until(async () => (await page.evaluate(() => document.documentElement.dataset.glintToast)) === 'The clipboard is empty', 'toast')
})

test('p without clipboard access asks once in the omnibar, then opens the URL', async () => {
  await deny('clipboardRead')
  const page = await open('grant-clip')
  await page.evaluate((u) => navigator.clipboard.writeText(u), `${h.baseUrl}/basic.html?after-grant`)
  const frame = await omnibar(page, 'p')
  expect(await omnibarOpen(page)).toBe('clipboard')
  expect((await rows(frame)).map(([kind]) => kind)).toEqual(['allow'])
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')])
  expect(page.url()).toBe(`${h.baseUrl}/basic.html?after-grant`)
})

test('a page that navigates the omnibar frame loses it at once', async () => {
  const page = await open('hijack')
  await omnibar(page, 'o')
  // Test builds leave the shadow root open, so the page can reach the frame here.
  await page.evaluate(() => {
    const frame = document.querySelector('glint-ui')!.shadowRoot!.querySelector('iframe')!
    frame.src = 'about:blank'
  })
  await until(async () => (await omnibarOpen(page)) === '', 'closed after navigation')
})

test('the omnibar page shows nothing unless glint opened it, and pages cannot load it by its static URL', async () => {
  const id = new URL(worker.url()).host
  const direct = await h.browser.newPage()
  await direct.goto(`chrome-extension://${id}/omnibar.html`)
  expect(await direct.evaluate(() => (document.querySelector('.box') as HTMLElement).hidden)).toBe(true)
  await direct.close()
  const page = await open('static')
  const fetched = await page.evaluate((u) => fetch(u).then(() => 'loaded', () => 'blocked'), `chrome-extension://${id}/omnibar.html`)
  expect(fetched).toBe('blocked')
})

test('options lists each optional permission with its state, and refuses a non-https search URL', async () => {
  await deny('tabs')
  const id = new URL(worker.url()).host
  const options = await h.browser.newPage()
  await options.goto(`chrome-extension://${id}/options.html`)
  await options.waitForFunction(() => document.querySelectorAll('#permissions tbody tr').length === 4)
  const states = await options.$$eval('#permissions tbody tr', (rows) => rows.map((r) => [r.querySelector('strong')!.textContent, r.children[1]!.textContent, r.querySelector('button')!.textContent]))
  expect(states).toEqual([
    ['Tab search', 'Not allowed', 'Allow'],
    ['History and bookmarks in o', 'Allowed', 'Remove'],
    ['Bookmarks', 'Allowed', 'Remove'],
    ['Clipboard', 'Allowed', 'Remove'],
  ])
  // A click is a user gesture, so Allow can ask Chrome.
  await options.click('#permissions button[data-permissions="tabs"]')
  await options.waitForFunction(() => document.querySelector('#permissions tbody tr td:nth-child(2)')?.textContent === 'Allowed')

  await options.$eval('#searchUrl', (el) => ((el as HTMLInputElement).value = 'http://example.com/?q=%s'))
  await options.click('#save')
  await options.waitForFunction(() => document.getElementById('status')!.textContent!.includes('https://'))
  expect(await worker.evaluate(async () => (await chrome.storage.sync.get('searchUrl')).searchUrl)).toBe('https://glint.test/search?q=%s')
  await options.close()
})

test('the omnibar still opens on a page whose CSP allows no frames', async () => {
  const page = await h.open('csp.html')
  await page.waitForSelector('html[data-glint="ready"]')
  const frame = await omnibar(page, 'o')
  expect(await frame.evaluate(() => document.hasFocus())).toBe(true)
  await escape(page)
})
