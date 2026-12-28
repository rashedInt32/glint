// Visual mode: v and V show a cursor, v or Enter starts a selection from it,
// y copies. s jumps the cursor to text, S selects a block by label.
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { KeyInput, Page } from 'puppeteer'
import { start, type Harness } from './harness'
import { firstCharRect } from './hintkit'

let h: Harness

beforeAll(async () => {
  h = await start()
  await h.browser.defaultBrowserContext().overridePermissions(h.baseUrl, ['clipboard-read', 'clipboard-sanitized-write'])
})

afterAll(async () => {
  await h?.close()
})

// Motion is off unless a test asks for it, so the cursor is where it's going
// the moment a key returns.
async function openFixture(name: string, motion = false): Promise<Page> {
  const page = await h.open(name)
  await page.setViewport({ width: 1000, height: 700 })
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion ? 'no-preference' : 'reduce' }])
  await page.waitForSelector('html[data-glint="ready"]')
  return page
}

// Three short lines of plain text.
const open = () => openFixture('visual.html')
// A page laid out like a docs site: a pinned menu on the left, text and code
// blocks on the right.
const openLayout = () => openFixture('visual-layout.html')

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key as KeyInput)
}

const selected = (page: Page) => page.evaluate(() => getSelection()?.toString() ?? '')
const mode = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintVisual ?? '')
const finding = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintFind ?? '')
const jumpCount = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintJump ?? '')
// The jump's current match and the total, as the pill shows them: "2/5".
const jumpAt = (page: Page) => page.evaluate(() => document.documentElement.dataset.glintJumpAt ?? '')
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY))

// A key with a modifier held, like Ctrl+n or Shift+Tab.
async function chord(page: Page, modifier: 'Control' | 'Shift', key: string): Promise<void> {
  await page.keyboard.down(modifier)
  await page.keyboard.press(key as KeyInput)
  await page.keyboard.up(modifier)
}
const copied = (page: Page, want: string) =>
  page.waitForFunction(async (text) => (await navigator.clipboard.readText()) === text, {}, want)

// Jump and block labels on screen, top to bottom, then left to right.
const chips = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('glint-ui')?.shadowRoot
    return [...(root?.querySelectorAll<HTMLElement>('.hint') ?? [])]
      .map((el) => ({
        label: el.textContent ?? '',
        for: el.dataset.for ?? '',
        fading: el.classList.contains('in'),
        top: el.getBoundingClientRect().top,
        left: el.getBoundingClientRect().left,
      }))
      .sort((a, b) => a.top - b.top || a.left - b.left)
  })

const cursor = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('glint-ui')?.shadowRoot?.querySelector<HTMLElement>('.vcursor')
    if (!el || el.hidden) return null
    const r = el.getBoundingClientRect()
    return { block: el.classList.contains('block'), left: r.left, right: r.right, x: (r.left + r.right) / 2, top: r.top, bottom: r.bottom }
  })

// The letter the cursor sits on, read from the collapsed page selection.
const under = (page: Page) =>
  page.evaluate(() => {
    const s = getSelection()!
    return s.isCollapsed && s.focusNode instanceof Text ? (s.focusNode.data[s.focusOffset] ?? '') : null
  })

// Where the selection or cursor sits: the id of the closest element that has one.
const startsIn = (page: Page) =>
  page.evaluate(() => getSelection()?.getRangeAt(0).startContainer.parentElement?.closest('[id]')?.id ?? '')

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

test('v shows a cursor and selects nothing; v starts the selection, y copies and leaves', async () => {
  const page = await open()
  await press(page, 'v')
  expect(await mode(page)).toBe('cursor')
  expect(await selected(page)).toBe('')
  expect(await under(page)).toBe('a')
  const first = await firstCharRect(page, '#first')
  const block = await cursor(page)
  expect(block?.block).toBe(true)
  expect(Math.abs(block!.left - first.left)).toBeLessThan(1.5)
  expect(Math.abs(block!.right - first.right)).toBeLessThan(1.5)
  // y with nothing selected does nothing.
  await press(page, 'y')
  expect(await mode(page)).toBe('cursor')
  await press(page, 'v')
  expect(await mode(page)).toBe('char')
  expect(await selected(page)).toBe('a')
  const bar = await cursor(page)
  expect(bar?.block).toBe(false)
  expect(Math.abs(bar!.x - first.right)).toBeLessThan(1.5)
  await press(page, 'l', 'l')
  expect(await selected(page)).toBe('alp')
  await press(page, 'y')
  expect(await mode(page)).toBe('')
  expect(await selected(page)).toBe('')
  await copied(page, 'alp')
})

test('the cursor moves with the usual keys before anything is selected', async () => {
  const page = await open()
  await press(page, 'v', 'w')
  expect(await selected(page)).toBe('')
  expect(await under(page)).toBe('b')
  await press(page, 'v', 'e')
  expect(await selected(page)).toBe('beta')
  await press(page, 'Escape')
  expect(await mode(page)).toBe('cursor')
  await press(page, '$', '0', 'j', 'j')
  expect(await under(page)).toBe('f')
  await press(page, 'g', 'g')
  expect(await under(page)).toBe('a')
  await press(page, '2', 'l', 'G', 'V')
  expect(await selected(page)).toBe('find the needle here')
})

test('w moves to the next word, counts repeat, o swaps the ends, Esc steps back', async () => {
  const page = await open()
  await press(page, 'v', 'v', 'w')
  expect(await selected(page)).toBe('alpha ')
  await press(page, 'w', 'b')
  expect(await selected(page)).toBe('alpha ')
  // b back to the start leaves the selection empty: browser selections don't
  // keep the first character the way Vim does.
  await press(page, 'b', '3', 'l')
  expect(await selected(page)).toBe('alp')
  // o moves the other end: now l shrinks the selection from the left.
  await press(page, 'o', 'l')
  expect(await selected(page)).toBe('lp')
  // The anchor stays after p, so $ selects from there to the end of the line.
  await press(page, '$')
  expect(await selected(page)).toBe('ha beta gamma')
  // Esc drops the selection and keeps the cursor on its last letter.
  await press(page, 'Escape')
  expect(await mode(page)).toBe('cursor')
  expect(await selected(page)).toBe('')
  expect(await under(page)).toBe('a')
  expect((await cursor(page))?.block).toBe(true)
  await press(page, 'Escape')
  expect(await mode(page)).toBe('')
  expect(await cursor(page)).toBeNull()
})

test('V then Enter selects whole lines; j and k add and drop lines; v switches and goes back', async () => {
  const page = await open()
  await press(page, 'V')
  expect(await mode(page)).toBe('cursor')
  expect(await selected(page)).toBe('')
  await press(page, 'Enter')
  expect(await mode(page)).toBe('line')
  expect(await selected(page)).toBe('alpha beta gamma')
  await press(page, 'j')
  expect((await selected(page)).replace(/\s+/g, ' ')).toBe('alpha beta gamma delta epsilon zeta')
  await press(page, 'k')
  expect(await selected(page)).toBe('alpha beta gamma')
  await press(page, 'v')
  expect(await mode(page)).toBe('char')
  await press(page, 'v')
  expect(await mode(page)).toBe('cursor')
  // V from the cursor starts lines whichever key opened it.
  await press(page, 'V')
  expect(await mode(page)).toBe('line')
  await press(page, 'V')
  expect(await mode(page)).toBe('cursor')
})

test('G and gg extend to the ends of the page', async () => {
  const page = await open()
  await press(page, 'v', 'v', 'G')
  expect((await selected(page)).trim().endsWith('needle here')).toBe(true)
  await press(page, 'g', 'g')
  expect(await selected(page)).toBe('')
  await press(page, 'l')
  expect(await selected(page)).toBe('a')
})

test('v after a search puts the cursor on the match; starting the selection ends the search', async () => {
  const page = await open()
  await press(page, '/')
  await page.keyboard.type('needle')
  await press(page, 'Enter', 'v')
  expect(await mode(page)).toBe('cursor')
  expect(await selected(page)).toBe('')
  expect(await under(page)).toBe('n')
  expect(await finding(page)).toBe('1/1')
  await press(page, 'v')
  expect(await selected(page)).toBe('n')
  expect(await finding(page)).toBe('')
  await press(page, 'e')
  expect(await selected(page)).toBe('needle')
})

test('/ n and N move the cursor; Esc clears the search before it leaves', async () => {
  const page = await openLayout()
  await press(page, 'v', '/')
  await page.keyboard.type('shallow')
  expect(await mode(page)).toBe('cursor')
  await press(page, 'Enter')
  expect(await under(page)).toBe('s')
  expect(await finding(page)).toBe('1/2')
  const first = await cursor(page)
  await press(page, 'n')
  expect(await finding(page)).toBe('2/2')
  expect((await cursor(page))!.top).toBeGreaterThan(first!.top + 20)
  await press(page, 'N')
  expect(Math.abs((await cursor(page))!.top - first!.top)).toBeLessThan(1)
  await press(page, 'Escape')
  expect(await finding(page)).toBe('')
  expect(await mode(page)).toBe('cursor')
  await press(page, 'v', 'e')
  expect(await selected(page)).toBe('shallowEqual')
  await press(page, 'Escape', 'Escape')
  expect(await mode(page)).toBe('')
})

test('v carries on from text selected with the mouse, and from a caret the user placed', async () => {
  const page = await open()
  await page.evaluate(() => {
    const text = document.querySelector('#first')!.firstChild!
    getSelection()!.setBaseAndExtent(text, 6, text, 10)
  })
  await press(page, 'v')
  expect(await mode(page)).toBe('char')
  expect(await selected(page)).toBe('beta')
  await press(page, 'l')
  expect(await selected(page)).toBe('beta ')
  await press(page, 'Escape', 'Escape')
  await page.evaluate(() => getSelection()!.collapse(document.querySelector('#second')!.firstChild, 6))
  await press(page, 'v')
  expect(await mode(page)).toBe('cursor')
  expect(await under(page)).toBe('e')
})

test('the cursor comes back where it was left, and a click leaves', async () => {
  const page = await open()
  await press(page, 'v', 'j', 'w', 'Escape')
  expect(await mode(page)).toBe('')
  await press(page, 'v')
  expect(await under(page)).toBe('e')
  expect(await startsIn(page)).toBe('second')
  await page.mouse.click(600, 400)
  expect(await mode(page)).toBe('')
})

test('the cursor first shows in the main text, not a pinned menu, and follows scrolling', async () => {
  const page = await openLayout()
  await press(page, 'v')
  expect(await under(page)).toBe('o')
  expect(await startsIn(page)).toBe('lead')
  const at = await cursor(page)
  expect(at).not.toBeNull()
  await page.evaluate(() => scrollBy(0, 40))
  await page.waitForFunction(
    (top) => {
      const el = document.querySelector('glint-ui')?.shadowRoot?.querySelector<HTMLElement>('.vcursor')
      return !!el && Math.abs(el.getBoundingClientRect().top - (top - 40)) < 1
    },
    {},
    at!.top,
  )
  // d moves about half a screen down, u comes back up.
  await press(page, 'd')
  const down = await cursor(page)
  expect(down!.top).toBeGreaterThan(at!.top + 100)
  await press(page, 'u')
  expect((await cursor(page))!.top).toBeLessThan(down!.top - 100)
})

test('nothing is out of reach: the cursor goes into the pinned menu', async () => {
  const page = await openLayout()
  await press(page, 'v', 's')
  await page.keyboard.type('Recur')
  await press(page, 'Enter')
  expect(await mode(page)).toBe('cursor')
  expect(await startsIn(page)).toBe('side')
  await press(page, 'v', 'e')
  expect(await selected(page)).toBe('Recursion')
})

test('s from the page lands the cursor on a label; V and 4j take the code block', async () => {
  const page = await openLayout()
  await press(page, 's')
  expect(await mode(page)).toBe('jump')
  await page.keyboard.type('imp')
  // Three on the page. The two on screen get labels, and the page stays put.
  expect(await jumpAt(page)).toBe('1/3')
  expect(await scrolled(page)).toBe(0)
  const labels = await chips(page)
  expect(labels).toHaveLength(2)
  await press(page, labels[0]!.label)
  expect(await mode(page)).toBe('cursor')
  expect(await selected(page)).toBe('')
  expect(await under(page)).toBe('i')
  expect(await startsIn(page)).toBe('drill')
  expect((await cursor(page))?.block).toBe(true)
  await press(page, 'V', '4', 'j')
  const code = await page.$eval('#drill', (el) => el.textContent ?? '')
  expect(await selected(page)).toBe(code)
  await press(page, 'y')
  await copied(page, code)
})

test('s in a selection extends it to the match, forward or back', async () => {
  const page = await openLayout()
  await press(page, 's')
  await page.keyboard.type('Drill')
  await press(page, 'Enter', 'v')
  expect(await selected(page)).toBe('D')
  await press(page, 's')
  await page.keyboard.type('Write')
  await press(page, 'Enter')
  expect(await mode(page)).toBe('char')
  expect(flat(await selected(page))).toBe('Drill')
  // Backward: the selection grows to the match's first letter.
  await press(page, 's')
  await page.keyboard.type('object')
  await press(page, 'Enter')
  expect(flat(await selected(page))).toBe('object is always new. 1.')
})

test('a match can run across the spans of highlighted code', async () => {
  const page = await openLayout()
  await press(page, 's')
  await page.keyboard.type('function sha')
  expect(await jumpCount(page)).toBe('1')
  await press(page, 'Enter', 'V')
  expect(await selected(page)).toBe('function shallowEqual(a, b) {')
})

test('labels skip letters that could continue the search', async () => {
  const page = await openLayout()
  await press(page, 's')
  await page.keyboard.type('as')
  const count = Number(await jumpCount(page))
  expect(count).toBeGreaterThan(2)
  const labels = await chips(page)
  expect(labels).toHaveLength(count)
  // "assert" follows "as" with an s, so s keeps typing the search.
  expect(labels.every((c) => !c.label.includes('s'))).toBe(true)
  await press(page, 's')
  expect(await mode(page)).toBe('jump')
  expect(Number(await jumpCount(page))).toBeGreaterThan(0)
  await press(page, 'Backspace', 'Backspace', 'Backspace')
  await page.keyboard.type('qqq')
  expect(await jumpCount(page)).toBe('0')
  expect(await jumpAt(page)).toBe('')
})

test('s searches the whole page: a count, keys that step and scroll, Enter picks the current match', async () => {
  const page = await openLayout()
  await press(page, 'v', 's')
  await page.keyboard.type('zebra')
  // Both matches are below the fold. The page scrolls to the first, which then gets a label.
  expect(await jumpAt(page)).toBe('1/2')
  const first = await scrolled(page)
  expect(first).toBeGreaterThan(1000)
  expect(await chips(page)).toHaveLength(1)
  await press(page, 'Tab')
  expect(await jumpAt(page)).toBe('2/2')
  const second = await scrolled(page)
  expect(second).toBeGreaterThan(first + 1000)
  // Each step key, around the ends of the page and back.
  await chord(page, 'Control', 'n')
  expect(await jumpAt(page)).toBe('1/2')
  expect(await scrolled(page)).toBe(first)
  await chord(page, 'Control', 'p')
  expect(await jumpAt(page)).toBe('2/2')
  await chord(page, 'Shift', 'Tab')
  expect(await jumpAt(page)).toBe('1/2')
  await press(page, 'ArrowDown')
  expect(await jumpAt(page)).toBe('2/2')
  await press(page, 'ArrowUp', 'Tab', 'Enter')
  expect(await mode(page)).toBe('cursor')
  expect(await under(page)).toBe('z')
  expect(await startsIn(page)).toBe('farther')
  expect(await scrolled(page)).toBe(second)
})

test('typing on keeps the current match; a step moves on from it; Esc scrolls back', async () => {
  const page = await openLayout()
  await press(page, 's')
  await page.keyboard.type('im')
  await press(page, 'Tab')
  expect(await jumpAt(page)).toBe('2/3')
  // One more letter and the second "import" is still the current match.
  await page.keyboard.type('p')
  expect(await jumpAt(page)).toBe('2/3')
  await press(page, 'Tab')
  expect(await jumpAt(page)).toBe('3/3')
  expect(await scrolled(page)).toBeGreaterThan(2000)
  await press(page, 'Escape')
  expect(await mode(page)).toBe('')
  expect(await scrolled(page)).toBe(0)
  // In a selection, a far match extends it all the way there.
  await press(page, 's')
  await page.keyboard.type('Drill')
  await press(page, 'Enter', 'v', 's')
  await page.keyboard.type('far below')
  expect(await jumpAt(page)).toBe('1/1')
  await press(page, 'Enter')
  expect(await mode(page)).toBe('char')
  expect(flat(await selected(page)).startsWith('Drill Write the check')).toBe(true)
  expect(flat(await selected(page)).endsWith('zebra below the fold another zebra')).toBe(true)
})

test('Esc in a jump goes back to where s was pressed', async () => {
  const page = await openLayout()
  await press(page, 's')
  await page.keyboard.type('imp')
  await press(page, 'Escape')
  expect(await mode(page)).toBe('')
  expect(await chips(page)).toHaveLength(0)
  await press(page, 'v', 's')
  await page.keyboard.type('imp')
  await press(page, 'Escape')
  expect(await mode(page)).toBe('cursor')
  expect(await under(page)).toBe('o')
  await press(page, 'v', 'l', 's')
  await page.keyboard.type('imp')
  await press(page, 'Escape')
  expect(await mode(page)).toBe('char')
  expect(await selected(page)).toBe('ob')
  expect(await jumpCount(page)).toBe('')
})

test('S labels each block on screen; a label selects the block and y copies it', async () => {
  const page = await openLayout()
  await press(page, 'S')
  expect(await mode(page)).toBe('blocks')
  const labels = await chips(page)
  const ids = labels.map((c) => c.for)
  // Paragraphs, headings, both code blocks, each menu link. Nothing below the fold.
  expect(ids.filter((id) => id === 'side')).toHaveLength(3)
  expect(ids).toEqual(expect.arrayContaining(['lead', 'drill-title', 'task', 'drill', 'bug']))
  expect(ids).not.toContain('far')
  expect(new Set(labels.map((c) => c.label)).size).toBe(labels.length)
  await press(page, labels.find((c) => c.for === 'drill')!.label)
  expect(await mode(page)).toBe('char')
  const code = await page.$eval('#drill', (el) => el.textContent ?? '')
  expect(await selected(page)).toBe(code)
  expect((await cursor(page))?.block).toBe(false)
  await press(page, 'y')
  await copied(page, code)
})

test('S picks inline code on its own, replaces a selection, and Esc backs out', async () => {
  const page = await openLayout()
  await press(page, 'S', 'Escape')
  expect(await mode(page)).toBe('')
  await press(page, 'v', 'v', 'l', 'S')
  // The paragraph and the code inside it each get a label. The code's is further right.
  const task = (await chips(page)).filter((c) => c.for === 'task').sort((a, b) => a.left - b.left)
  expect(task).toHaveLength(2)
  await press(page, 'Escape')
  expect(await mode(page)).toBe('char')
  expect(await selected(page)).toBe('ob')
  await press(page, 'S', task[1]!.label)
  expect(await selected(page)).toBe('React.memo')
  await press(page, 'S', task[0]!.label)
  expect(await selected(page)).toBe('Write the check behind React.memo.')
  // Esc goes back to a cursor on the block's last letter.
  await press(page, 'Escape')
  expect(await mode(page)).toBe('cursor')
  expect(await under(page)).toBe('.')
})

// What's animating in glint's layer right now.
const motion = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('glint-ui')?.shadowRoot
    const cursor = root?.querySelector<HTMLElement>('.vcursor')
    return {
      glide: cursor ? getComputedStyle(cursor).transitionDuration : '',
      fading: [...(root?.querySelectorAll('.hint.in') ?? [])].length,
      labels: [...(root?.querySelectorAll('.hint') ?? [])].length,
      pillIn: !!root?.querySelector('.visualpill .face.in'),
      pillOut: !!root?.querySelector('.visualpill .face.out'),
      faces: [...(root?.querySelectorAll('.visualpill .face') ?? [])].length,
    }
  })

// Tags the label elements on screen, to tell later whether a repaint kept them.
const mark = (page: Page) =>
  page.evaluate(() => {
    for (const el of document.querySelector('glint-ui')!.shadowRoot!.querySelectorAll<HTMLElement>('.hint')) el.dataset.seen = '1'
  })

const kept = (page: Page) =>
  page.evaluate(() => {
    const all = [...document.querySelector('glint-ui')!.shadowRoot!.querySelectorAll<HTMLElement>('.hint')]
    return { labels: all.length, same: all.filter((el) => el.dataset.seen === '1').length }
  })

test('the cursor glides on a key but not on a scroll, labels fade in once, the pill cross-fades', async () => {
  const page = await openFixture('visual-layout.html', true)
  await press(page, 'v')
  // The pill's first words have nothing to fade from.
  expect(await motion(page)).toMatchObject({ pillIn: false, faces: 1 })
  const from = await cursor(page)
  await press(page, 'j', 'j')
  expect((await motion(page)).glide).toContain('0.08s')
  await page.waitForFunction(
    (top) => (document.querySelector('glint-ui')?.shadowRoot?.querySelector('.vcursor')?.getBoundingClientRect().top ?? 0) > top + 40,
    {},
    from!.top,
  )
  // Scrolling drops the glide, so the cursor can't trail behind the text.
  await page.evaluate(() => scrollBy(0, 30))
  await page.waitForFunction(() => {
    const el = document.querySelector('glint-ui')?.shadowRoot?.querySelector<HTMLElement>('.vcursor')
    return !!el && !el.classList.contains('glide')
  })
  expect((await motion(page)).glide).toBe('0s')

  // Cursor to Jump: the old words fade out under the new ones, then go.
  await press(page, 's')
  expect(await motion(page)).toMatchObject({ pillIn: true, pillOut: true, faces: 2 })
  await page.waitForFunction(() => document.querySelector('glint-ui')?.shadowRoot?.querySelectorAll('.visualpill .face').length === 1)
  // Typing repaints the pill in place: no fade per letter. A label that stays
  // on its match keeps its element, so its fade isn't cut short or run again.
  await page.keyboard.type('im')
  expect(await motion(page)).toMatchObject({ pillOut: false, faces: 1, labels: 2, fading: 2 })
  await mark(page)
  await page.keyboard.type('p')
  expect(await kept(page)).toEqual({ labels: 2, same: 2 })
  await press(page, 'Escape', 'Escape')

  // Every block label is new at first. A scroll reads the screen again and
  // moves the same label elements, so none of them fade twice.
  await press(page, 'S')
  const first = await chips(page)
  expect(first.length).toBeGreaterThan(5)
  expect(first.every((c) => c.fading)).toBe(true)
  await mark(page)
  const drill = first.find((c) => c.for === 'drill')!
  await page.evaluate(() => scrollBy(0, 10))
  await page.waitForFunction(
    (top) => {
      const chip = document.querySelector('glint-ui')?.shadowRoot?.querySelector<HTMLElement>('.hint[data-for="drill"]')
      return !!chip && Math.abs(chip.getBoundingClientRect().top - (top - 10)) < 1
    },
    {},
    drill.top,
  )
  expect(await kept(page)).toEqual({ labels: first.length, same: first.length })
})

test('with reduced motion nothing glides or fades', async () => {
  const page = await openLayout()
  await press(page, 'v', 'j')
  expect((await motion(page)).glide).toBe('0s')
  await press(page, 's')
  expect(await motion(page)).toMatchObject({ pillIn: false, pillOut: false, faces: 1 })
  await press(page, 'Escape', 'S')
  const fade = await page.evaluate(() => {
    const chip = document.querySelector('glint-ui')?.shadowRoot?.querySelector('.hint.in')
    return chip ? getComputedStyle(chip).animationName : 'missing'
  })
  expect(fade).toBe('none')
})
