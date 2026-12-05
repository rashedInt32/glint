import { afterAll, beforeAll, expect, test } from 'vitest'
import { start, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await start()
})

afterAll(async () => {
  await h?.close()
})

test('service worker starts', async () => {
  const worker = await h.worker()
  expect(worker.url()).toMatch(/^chrome-extension:\/\/[a-p]{32}\/background\.js$/)
})

test('content script runs on a fixture page', async () => {
  const page = await h.open('basic.html')
  await page.waitForSelector('html[data-glint="ready"]', { timeout: 5_000 })
})

test('fixture server refuses paths outside test/fixtures', async () => {
  const res = await fetch(`${h.baseUrl}/..%2Fe2e%2Fharness.ts`)
  expect(res.status).toBe(404)
})
