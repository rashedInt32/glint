// Readers for hint state in test builds. Test builds open glint's shadow root
// and tag each hinted element with data-glint-target="<label>".
import type { KeyInput, Page } from 'puppeteer'

export type HintRect = { label: string; slot: string; left: number; top: number; right: number; bottom: number }

export const hintCount = (page: Page) =>
  page.evaluate(() => Number(document.documentElement.dataset.glintHints || 0))

export const waitForHints = (page: Page) =>
  page.waitForFunction(() => Number(document.documentElement.dataset.glintHints || 0) > 0, { timeout: 5_000 })

export const waitForNoHints = (page: Page) =>
  page.waitForFunction(() => !document.documentElement.dataset.glintHints, { timeout: 5_000 })

// Light-DOM ids glint hinted, and ids the fixture says it should hint.
export const hinted = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-glint-target]')].map((el) => el.id).sort())

export const expected = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-hint]')].map((el) => el.id).sort())

export async function labelOf(page: Page, selector: string): Promise<string> {
  const label = await page.$eval(selector, (el) => el.getAttribute('data-glint-target'))
  if (!label) throw new Error(`${selector} has no hint`)
  return label
}

export const hintRects = (page: Page): Promise<HintRect[]> =>
  page.evaluate(() => {
    const root = document.querySelector('glint-ui')?.shadowRoot
    return [...(root?.querySelectorAll<HTMLElement>('.hint') ?? [])]
      .filter((h) => !h.hidden)
      .map((h) => {
        const r = h.getBoundingClientRect()
        return { label: h.textContent ?? '', slot: h.dataset.slot ?? '', left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      })
  })

// Box of the first visible character of an element's text.
export const firstCharRect = (page: Page, selector: string) =>
  page.$eval(selector, (el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const i = node.data.search(/\S/)
      if (i < 0) continue
      const range = document.createRange()
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const r = range.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }
    throw new Error('no text')
  })

export const overlaps = (a: Omit<HintRect, 'label' | 'slot'>, b: Omit<HintRect, 'label' | 'slot'>): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

export async function shiftType(page: Page, text: string): Promise<void> {
  await page.keyboard.down('Shift')
  for (const ch of text) await page.keyboard.press(ch === ' ' ? 'Space' : (`Key${ch.toUpperCase()}` as KeyInput))
  await page.keyboard.up('Shift')
}
