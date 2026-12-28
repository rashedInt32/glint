// Find mode. / opens a bar at the bottom. Typing searches as you type and
// paints every match with the CSS Custom Highlight API, so the page's DOM never
// changes. Enter keeps the search, and n and N step through it.
//
// When the paint clears: Esc in the bar, Esc or a click on the page after
// Enter, a new /, or visual mode taking the match. Until then every match stays
// painted, so n and N show where the others are.
import type { Theme } from '../shared/settings'
import { tokensFor } from '../shared/theme'
import type { KeyEventLike, RunContext } from './engine'
import type { Feature } from './modes'
import { openOverlay, pageIsDark, toast, type Overlay } from './overlay'

export type FindDeps = { theme: () => Theme }

export type Find = Feature & {
  // Is there a search for n and N to step through?
  hasQuery(): boolean
  // The current match, where visual mode puts its cursor.
  current(): Range | null
  // Visual mode listens while it's open. It hears the match that Enter, n or N
  // landed on, or null when the bar closes with nothing found.
  watch(heard: ((match: Range | null) => void) | null): void
}

// Past these, a search stops early so typing stays fast on huge pages.
export const maxMatches = 1000
const maxTextNodes = 200_000

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Smartcase: an uppercase letter makes the search case-sensitive. Any run of
// spaces matches any run of whitespace, so "foo bar" finds "foo\n  bar".
export function queryPattern(query: string): RegExp | null {
  if (!query.trim()) return null
  const source = query.split(/\s+/).map(escape).join('\\s+')
  return new RegExp(source, /\p{Lu}/u.test(query) ? 'gu' : 'giu')
}

// Text from one block of the page, joined across inline elements, so
// "the <a>docs</a>" still matches "the docs".
export type Block = { text: string; starts: number[] }
export type Hit = { block: number; start: number; end: number }

// Every match, in page order, up to `cap`. `keep` can veto a hit, e.g. hidden text.
export function matchBlocks(blocks: readonly Block[], pattern: RegExp, cap: number, keep: (hit: Hit) => boolean = () => true): Hit[] {
  const hits: Hit[] = []
  for (const [block, { text }] of blocks.entries()) {
    pattern.lastIndex = 0
    for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
      if (m[0].length === 0) {
        pattern.lastIndex++
        continue
      }
      const hit = { block, start: m.index, end: m.index + m[0].length }
      if (!keep(hit)) continue
      hits.push(hit)
      if (hits.length >= cap) return hits
    }
  }
  return hits
}

// Which piece of a block an offset falls in: the last start at or before it.
export function pieceAt(starts: readonly number[], offset: number): number {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid]! <= offset) lo = mid
    else hi = mid - 1
  }
  return lo
}

// Tags that start a new line. Text never matches across them.
export const blockTags = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'BUTTON', 'DD', 'DETAILS', 'DIALOG', 'DIV', 'DL', 'DT',
  'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'LI',
  'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TD', 'TH', 'TR', 'UL',
])
const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'SELECT', 'OPTION', 'TEMPLATE'])

export type PageBlock = Block & { nodes: Text[] }

// One pass over the page's text. Built on the first typed letter and kept
// for the rest of the search, so each later letter only runs the regex.
// `keep` can leave out text by its parent element, e.g. text off screen.
export function indexPage(keep: (parent: Element) => boolean = () => true): PageBlock[] {
  const blocks: PageBlock[] = []
  const blockOf = new Map<Element, Element>()
  const closestBlock = (el: Element): Element => {
    let found = blockOf.get(el)
    if (!found) {
      found = blockTags.has(el.tagName) || !el.parentElement ? el : closestBlock(el.parentElement)
      blockOf.set(el, found)
    }
    return found
  }
  const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (skipTags.has(n.parentElement?.tagName ?? '') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  let last: Element | null = null
  let current: PageBlock | null = null
  let seen = 0
  for (let node = walker.nextNode() as Text | null; node && seen < maxTextNodes; node = walker.nextNode() as Text | null, seen++) {
    const parent = node.parentElement!
    if (!keep(parent)) {
      // Text on either side of a gap must not join into one match.
      last = null
      continue
    }
    const block = closestBlock(parent)
    if (block !== last || !current) {
      current = { text: '', starts: [], nodes: [] }
      blocks.push(current)
      last = block
    }
    current.starts.push(current.text.length)
    current.nodes.push(node)
    current.text += node.data
  }
  return blocks
}

// The text node and offset for an offset into a block's joined text.
export function pointAt(b: PageBlock, offset: number, end: boolean): [Text, number] {
  // An end offset on a piece boundary belongs to the earlier piece.
  const i = pieceAt(b.starts, end ? offset - 1 : offset)
  return [b.nodes[i]!, offset - b.starts[i]!]
}

// A live range for a match, for measuring, scrolling and selecting.
export const toRange = (r: AbstractRange): Range => {
  const range = document.createRange()
  range.setStart(r.startContainer, r.startOffset)
  range.setEnd(r.endContainer, r.endOffset)
  return range
}

// Room kept clear above glint's bottom bar.
const barRoom = 80

// Scrolls just enough to bring a range on screen, clear of glint's bottom bar.
export function reveal(range: Range): void {
  const inView = (r: DOMRect) => r.bottom > 0 && r.top >= 0 && r.bottom <= innerHeight - barRoom && r.right > 0 && r.left < innerWidth
  if (inView(range.getBoundingClientRect())) return
  const node = range.startContainer
  const el = node instanceof Element ? node : node.parentElement
  el?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  const r = range.getBoundingClientRect()
  if (r.top < 0 || r.bottom > innerHeight - barRoom) scrollBy({ top: r.top - innerHeight / 2, behavior: 'instant' })
}

const highlightCss = `
::highlight(glint-find) { background-color: rgba(140, 111, 240, 0.4); }
::highlight(glint-find-current) { background-color: #ffd84d; color: #111; }
::highlight(glint-jump) { background-color: rgba(140, 111, 240, 0.4); }
::highlight(glint-jump-current) { background-color: #ffd84d; color: #111; }
`

let sheet: CSSStyleSheet | null = null

// The ::highlight rules. Adding a sheet restyles the whole page, ~80ms on a
// huge one, so it goes in before the first letter and then stays. With no
// highlights registered it paints nothing. Jump paints its matches with it too.
export function addSheet(): void {
  if (!sheet) {
    sheet = new CSSStyleSheet()
    sheet.replaceSync(highlightCss)
  }
  const sheets = document.adoptedStyleSheets
  if (!sheets.includes(sheet)) document.adoptedStyleSheets = [...sheets, sheet]
}

export function createFind(deps: FindDeps): Find {
  type Bar = { overlay: Overlay; query: HTMLElement; count: HTMLElement; text: string; x: number; y: number }
  type Search = { query: string; matches: StaticRange[]; capped: boolean; index: number }
  let bar: Bar | null = null
  let search: Search | null = null
  let committed = false
  let pageIndex: PageBlock[] | null = null
  // The link we focused for the current match, so stepping off it can blur it.
  let focused: HTMLElement | null = null
  let heard: ((match: Range | null) => void) | null = null
  const tell = (): void => heard?.(search?.matches.length ? toRange(search.matches[search.index]!) : null)

  const tokens = () => tokensFor(deps.theme(), pageIsDark)

  // A typed or committed search, read against the page index.
  function run(query: string): Search | null {
    const pattern = queryPattern(query)
    if (!pattern) return null
    // Usually built already, while the bar opened. A fast typist pays for it here.
    pageIndex ??= indexPage()
    const blocks = pageIndex
    const visible = new Map<Element, boolean>()
    const shown = (el: Element | null): boolean => {
      if (!el) return false
      let v = visible.get(el)
      if (v === undefined) {
        v = el.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions)
        visible.set(el, v)
      }
      return v
    }
    const hits = matchBlocks(blocks, pattern, maxMatches, (hit) => {
      const b = blocks[hit.block]!
      return shown(pointAt(b, hit.start, false)[0].parentElement)
    })
    const matches = hits.map((hit) => {
      const b = blocks[hit.block]!
      const [startContainer, startOffset] = pointAt(b, hit.start, false)
      const [endContainer, endOffset] = pointAt(b, hit.end, true)
      return new StaticRange({ startContainer, startOffset, endContainer, endOffset })
    })
    return { query, matches, capped: hits.length >= maxMatches, index: firstOnScreen(matches) }
  }

  // The first match at or below the top of the screen, like the browser's own find.
  function firstOnScreen(matches: StaticRange[]): number {
    let lo = 0
    let hi = matches.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (toRange(matches[mid]!).getBoundingClientRect().bottom > 0) hi = mid
      else lo = mid + 1
    }
    return lo < matches.length ? lo : 0
  }

  function paint(): void {
    clearPaint()
    if (!search || search.matches.length === 0) return
    addSheet()
    CSS.highlights.set('glint-find', new Highlight(...search.matches))
    const current = new Highlight(search.matches[search.index]!)
    current.priority = 1
    CSS.highlights.set('glint-find-current', current)
    reveal(toRange(search.matches[search.index]!))
    if (__TEST__) document.documentElement.dataset.glintFind = `${search.index + 1}/${search.matches.length}`
  }

  const countText = (s: Search | null): string =>
    !s ? '' : s.matches.length === 0 ? 'No matches' : `${s.index + 1} of ${s.matches.length}${s.capped ? '+' : ''}`

  function showBar(): void {
    if (!bar) return
    bar.query.textContent = `/${bar.text}`
    bar.count.textContent = countText(search)
  }

  function update(): void {
    if (!bar) return
    const started = performance.now()
    search = run(bar.text)
    paint()
    showBar()
    if (__TEST__) document.documentElement.dataset.glintFindMs = (performance.now() - started).toFixed(1)
  }

  function clearPaint(): void {
    CSS.highlights.delete('glint-find')
    CSS.highlights.delete('glint-find-current')
    if (__TEST__) document.documentElement.dataset.glintFind = ''
  }

  // After Enter: the match's link takes focus, so Enter again follows it.
  function focusLink(): void {
    if (!search) return
    const node = search.matches[search.index]!.startContainer
    const link = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('a[href]')
    if (link) {
      link.focus({ preventScroll: true })
      focused = link
    } else if (focused && document.activeElement === focused) {
      focused.blur()
      focused = null
    }
  }

  const onEscape = (e: KeyboardEvent): void => {
    if (e.isTrusted && e.key === 'Escape') clear()
  }
  const onPointer = (): void => clear()

  function clear(): void {
    clearPaint()
    search = null
    committed = false
    pageIndex = null
    focused = null
    removeEventListener('keydown', onEscape, true)
    removeEventListener('pointerdown', onPointer, true)
  }

  function closeBar(): void {
    bar?.overlay.close()
    bar = null
  }

  function stop(): void {
    closeBar()
    clear()
  }

  function open(): void {
    stop()
    const overlay = openOverlay(tokens())
    const box = document.createElement('div')
    box.className = 'findbar'
    box.setAttribute('role', 'search')
    const query = document.createElement('span')
    query.className = 'query'
    const count = document.createElement('span')
    count.className = 'count'
    box.append(query, count)
    overlay.layer.append(box)
    bar = { overlay, query, count, text: '', x: scrollX, y: scrollY }
    showBar()
    // Read the page once the bar is on screen, in the pause before the first
    // letter. On a 20,000-paragraph page that's ~150ms the first key won't pay.
    requestAnimationFrame(() => setTimeout(warm))
  }

  function warm(): void {
    if (!bar || pageIndex) return
    pageIndex = indexPage()
    addSheet()
    document.documentElement.getBoundingClientRect()
  }

  // Esc in the bar: back to where the search started.
  function cancel(): void {
    const { x, y } = bar!
    stop()
    scrollTo({ left: x, top: y, behavior: 'instant' })
    tell()
  }

  function commit(): void {
    if (!search?.matches.length) {
      stop()
      return tell()
    }
    closeBar()
    committed = true
    focusLink()
    addEventListener('keydown', onEscape, true)
    addEventListener('pointerdown', onPointer, true)
    tell()
  }

  function step(by: number): void {
    if (!search?.matches.length) return
    const n = search.matches.length
    let next = (((search.index + by) % n) + n) % n
    // The page changed under the search: read it again.
    if (!search.matches[next]!.startContainer.isConnected) {
      pageIndex = null
      const fresh = run(search.query)
      if (!fresh?.matches.length) return clear()
      search = fresh
      next = fresh.index
    }
    search.index = next
    paint()
    if (bar) return showBar()
    focusLink()
    toast(countText(search), tokens(), 1000)
    tell()
  }

  function key(e: KeyEventLike): boolean {
    if (!bar) return false
    if (e.ctrlKey || e.metaKey) return false
    const k = e.key
    if (k === 'Escape') cancel()
    else if (k === 'Enter') commit()
    else if (k === 'ArrowDown') step(1)
    else if (k === 'ArrowUp') step(-1)
    else if (k === 'Backspace') {
      if (!bar.text) cancel()
      else {
        bar.text = bar.text.slice(0, -1)
        update()
      }
    } else if (k.length === 1) {
      bar.text += k
      update()
    }
    return true
  }

  return {
    commands: {
      find: () => open(),
      findNext: (ctx: RunContext) => step(ctx.count),
      findPrev: (ctx: RunContext) => step(-ctx.count),
    },
    active: () => bar !== null,
    key,
    stop,
    hasQuery: () => committed && !!search?.matches.length,
    current: () => (search?.matches.length ? toRange(search.matches[search.index]!) : null),
    watch: (fn) => {
      heard = fn
    },
  }
}
