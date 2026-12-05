import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Page } from 'puppeteer'
import { start, type Harness } from './harness'

let h: Harness
let page: Page

beforeAll(async () => {
  h = await start()
})

afterAll(async () => {
  await h?.close()
})

beforeEach(async () => {
  page = await h.open('keys.html')
  await page.waitForSelector('html[data-glint="ready"]')
})

const last = () => page.evaluate(() => document.documentElement.dataset.glintLast ?? '')
const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen)

test('mapped key runs and the page never sees it', async () => {
  await page.keyboard.press('j')
  expect(await last()).toBe('scrollDown:1')
  expect(await seen()).toEqual([])
})

test('gg resolves and neither g reaches the page', async () => {
  await page.keyboard.press('g')
  await page.keyboard.press('g')
  expect(await last()).toBe('scrollTop:1')
  expect(await seen()).toEqual([])
})

test('shifted keys map by character', async () => {
  await page.keyboard.down('Shift')
  await page.keyboard.press('KeyG')
  await page.keyboard.up('Shift')
  expect(await last()).toBe('scrollBottom:1')
})

test('? opens the key list, Escape closes it, and the page sees neither', async () => {
  await page.keyboard.press('?')
  await page.waitForFunction(() => document.documentElement.dataset.glintHelp === 'open')
  const text = await page.evaluate(() => document.querySelector('glint-ui')!.shadowRoot!.querySelector('.panel')!.textContent)
  expect(text).toContain('Scroll down')
  expect(text).toContain('Open in a new background tab')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.documentElement.dataset.glintHelp === '')
  expect(await seen()).toEqual([])
})

test('any other key closes the key list and still does its job', async () => {
  await page.keyboard.press('?')
  await page.waitForFunction(() => document.documentElement.dataset.glintHelp === 'open')
  await page.keyboard.press('q')
  await page.waitForFunction(() => document.documentElement.dataset.glintHelp === '')
  expect(await seen()).toContain('keydown:q')
})

test('unmapped key reaches the page', async () => {
  await page.keyboard.press('q')
  expect(await seen()).toContain('keydown:q')
  expect(await last()).toBe('')
})

test('typing in an input goes to the input, Escape blurs it', async () => {
  await page.focus('#field')
  await page.keyboard.type('jk')
  expect(await page.$eval('#field', (el) => (el as HTMLInputElement).value)).toBe('jk')
  expect(await last()).toBe('')
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

test('typing in contenteditable goes to the page', async () => {
  await page.click('#editor')
  await page.keyboard.press('j')
  expect(await last()).toBe('')
})

test('insert mode passes keys until Escape', async () => {
  await page.keyboard.press('i')
  await page.keyboard.press('j')
  expect(await seen()).toContain('keydown:j')
  expect(await last()).toBe('')
  await page.keyboard.press('Escape')
  await page.keyboard.press('j')
  expect(await last()).toBe('scrollDown:1')
})

test('a page cannot drive glint with synthetic key events', async () => {
  await page.evaluate(() => {
    for (const key of ['x', 'g', 'g', 'j']) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }
  })
  expect(await last()).toBe('')
})
