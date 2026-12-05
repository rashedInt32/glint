import { afterAll, beforeAll, expect, test } from 'vitest'
import type { Page } from 'puppeteer'
import { start, type Harness } from './harness'
import { expected, hinted, waitForHints } from './hintkit'

let h: Harness

beforeAll(async () => {
  h = await start()
})

afterAll(async () => {
  await h?.close()
})

async function hintsOn(fixture: string): Promise<Page> {
  const page = await h.open(fixture)
  await page.waitForSelector('html[data-glint="ready"]')
  await page.keyboard.press('f')
  await waitForHints(page)
  return page
}

const layerState = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector('glint-ui')!
    const layer = host.shadowRoot!.querySelector('.layer')!
    const hint = host.shadowRoot!.querySelector('.hint')!
    const style = getComputedStyle(hint)
    return {
      hostDisplay: getComputedStyle(host).display,
      inTopLayer: layer.matches(':popover-open'),
      backdrop: getComputedStyle(layer, '::backdrop').display,
      fontSize: style.fontSize,
      letterSpacing: style.letterSpacing,
      color: style.color,
      background: style.backgroundColor,
    }
  })

test('with a modal open, only the modal gets hints, drawn in the top layer above it', async () => {
  const page = await hintsOn('modal.html')
  expect(await hinted(page)).toEqual(await expected(page))
  expect((await layerState(page)).inTopLayer).toBe(true)
})

test('hostile page CSS does not reach the hints', async () => {
  const page = await hintsOn('hostile.html')
  const s = await layerState(page)
  expect(s.hostDisplay).toBe('block')
  expect(s.inTopLayer).toBe(true)
  expect(s.backdrop).toBe('none')
  expect(s.fontSize).toBe('11px')
  expect(s.color).not.toBe('rgb(255, 0, 0)')
})

test('auto theme: dark hints on a dark page, light hints on a light page', async () => {
  const dark = await layerState(await hintsOn('timeline.html'))
  expect(dark.background).toBe('rgba(14, 42, 58, 0.92)')
  expect(dark.color).toBe('rgb(220, 220, 220)')
  const light = await layerState(await hintsOn('controls.html'))
  expect(light.background).toBe('rgba(255, 255, 255, 0.95)')
  expect(light.color).toBe('rgb(10, 31, 48)')
})
