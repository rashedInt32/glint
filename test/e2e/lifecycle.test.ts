// After the extension reloads or updates, Chrome doesn't remove the old content
// script from open tabs. It keeps running, and every chrome.* call it makes
// throws "Extension context invalidated".
import { afterAll, beforeAll, expect, test } from 'vitest'
import { start, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await start()
})

afterAll(async () => {
  await h?.close()
})

const seen = (page: Awaited<ReturnType<Harness['open']>>) =>
  page.evaluate(() => (window as unknown as { seen: string[] }).seen)

test('an orphaned content script throws nothing and hands keys back to the page', async () => {
  const page = await h.open('custom.html')
  await page.waitForSelector('html[data-glint="ready"]')
  const errors: string[] = []
  const cdp = await page.createCDPSession()
  cdp.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text))
  await cdp.send('Runtime.enable')

  // Before the reload, glint owns j.
  await page.keyboard.press('j')
  expect(await seen(page)).toEqual([])

  const worker = await h.worker()
  await worker.evaluate(() => chrome.runtime.reload()).catch(() => {})
  await new Promise((d) => setTimeout(d, 1_000))

  for (const key of ['j', 'f', 'g', 'g', '?']) await page.keyboard.press(key as never)
  await new Promise((d) => setTimeout(d, 300))

  expect(errors).toEqual([])
  expect(await seen(page)).toEqual(['j', 'f', 'g', 'g', '?'])
})
