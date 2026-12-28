// Jump: type a few letters of any text on the page, then pick the match you
// want. It's flash.nvim's s crossed with the browser's own find. Visual mode
// runs it to place its cursor or extend the selection.
//
// The search covers the whole page. One match is current: the pill counts it,
// like 2/5, and Tab, Shift+Tab, Ctrl+n and Ctrl+p step through the matches,
// scrolling to each. Enter picks the current one. Matches on screen also get
// a label, and its key picks that match at once.
//
// A label never uses a letter that could continue the search, so a key is
// either one or the other. Matches paint with the CSS Custom Highlight API.
import type { KeyEventLike } from './engine'
import { addSheet, indexPage, matchBlocks, maxMatches, pointAt, queryPattern, reveal, toRange, type PageBlock } from './find'
import { labelSet } from './hints/labels'

export type JumpDeps = {
  layer: HTMLElement
  // Preferred label letters, best first.
  chars: string
  // The typed text, the matches or the current one changed.
  changed(): void
  // The start of the picked match.
  pick(node: Text, offset: number): void
  cancel(): void
}

// What visual mode shows in its pill while a picker has the keys.
export type PickerStatus = { title: string; query?: string; tip: string }

export type Jump = {
  name: 'jump'
  key(e: KeyEventLike): boolean
  // The page scrolled or resized: find the matches on screen again.
  refresh(): void
  close(): void
  status(): PickerStatus
}

// Keeps each label's element from one paint to the next. A label that stays
// on the same text keeps its element, so its fade-in runs once and to the end.
// Building the labels again on every typed letter would cut the fade short,
// or make them all blink.
export function labelMemory(holder: HTMLElement) {
  let before = new Map<Text, Map<string, HTMLElement>>()
  let now = new Map<Text, Map<string, HTMLElement>>()
  return {
    begin(): void {
      before = now
      now = new Map()
    },
    // The element for a label at a spot in the text: last paint's, or a new one that fades in.
    chip(node: Text, offset: number, label: string): HTMLElement {
      const id = `${offset}:${label}`
      let el = before.get(node)?.get(id)
      if (!el) {
        el = document.createElement('div')
        el.className = 'hint in'
        holder.append(el)
      }
      let ids = now.get(node)
      if (!ids) now.set(node, (ids = new Map()))
      ids.set(id, el)
      return el
    },
    // Removes the labels this paint didn't ask for.
    end(): void {
      const kept = new Set([...now.values()].flatMap((ids) => [...ids.values()]))
      for (const el of [...holder.children]) if (!kept.has(el as HTMLElement)) el.remove()
    },
  }
}

const letters = 'abcdefghijklmnopqrstuvwxyz'
// A label's drawn height: 13px line, 1px padding and 1px border each side.
const chipHeight = 17

// `box` is the match's last line when it's on screen with nothing over it.
type Match = { range: StaticRange; node: Text; offset: number; next: string; box: DOMRect | null; label: string }

// Is the start of this match drawn on screen, with nothing over it?
function visible(box: DOMRect, parent: Element): boolean {
  if (box.width <= 0 || box.height <= 0 || box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.left >= innerWidth) return false
  const hit = document.elementFromPoint(box.left + Math.min(box.width / 2, 3), box.top + box.height / 2)
  return !!hit && (hit === parent || parent.contains(hit) || hit.contains(parent))
}

export function openJump(deps: JumpDeps): Jump {
  const chips = document.createElement('div')
  deps.layer.append(chips)
  const from = { x: scrollX, y: scrollY }
  let query = ''
  // Label letters typed so far, when a label is two letters long.
  let typed = ''
  let blocks: PageBlock[] | null = null
  let matches: Match[] = []
  let capped = false
  // The current match: the one the count names and Enter picks.
  let index = 0
  let open = true
  const drawn = labelMemory(chips)

  function search(): void {
    const was = matches[index]
    matches = []
    typed = ''
    const pattern = queryPattern(query)
    if (pattern) {
      blocks ??= indexPage()
      const all = blocks
      const shown = new Map<Element, boolean>()
      matchBlocks(all, pattern, maxMatches, (hit) => {
        const b = all[hit.block]!
        const [node, offset] = pointAt(b, hit.start, false)
        const parent = node.parentElement
        if (!parent) return false
        let drawnAtAll = shown.get(parent)
        if (drawnAtAll === undefined) {
          drawnAtAll = parent.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions)
          shown.set(parent, drawnAtAll)
        }
        if (!drawnAtAll) return false
        const [endNode, endOffset] = pointAt(b, hit.end, true)
        matches.push({
          range: new StaticRange({ startContainer: node, startOffset: offset, endContainer: endNode, endOffset }),
          node,
          offset,
          next: b.text[hit.end] ?? '',
          box: null,
          label: '',
        })
        return true
      })
    }
    capped = matches.length >= maxMatches
    index = startAt(was)
    show()
  }

  // Which match is current after a search. Typing another letter keeps the
  // one it was on, or moves to the next that still matches. A first search
  // starts at the first match at or below the top of the screen, like the
  // browser's own find.
  function startAt(was: Match | undefined): number {
    if (was?.node.isConnected) {
      const at = matches.findIndex(
        (m) => (m.node === was.node ? m.offset >= was.offset : (was.node.compareDocumentPosition(m.node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0),
      )
      if (at >= 0) return at
    }
    let lo = 0
    let hi = matches.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (toRange(matches[mid]!.range).getBoundingClientRect().bottom > 0) hi = mid
      else lo = mid + 1
    }
    return lo < matches.length ? lo : 0
  }

  // Brings the current match on screen, then labels what's there.
  function show(): void {
    const current = matches[index]
    if (current) reveal(toRange(current.range))
    layout()
  }

  // Finds which matches are on screen, labels them and paints.
  function layout(): void {
    const range = document.createRange()
    for (const m of matches) {
      range.setStart(m.range.startContainer, m.range.startOffset)
      range.setEnd(m.range.endContainer, m.range.endOffset)
      const rects = range.getClientRects()
      const first = rects[0]
      const parent = m.node.parentElement
      // The label goes after the match's last line.
      m.box = first && parent && visible(first, parent) ? rects[rects.length - 1]! : null
    }
    assign()
    paint()
    deps.changed()
  }

  // Labels for the matches on screen, from the letters no match on the page
  // is followed by. Too many for two-letter labels get none: another typed
  // letter thins them out.
  function assign(): void {
    const taken = new Set(matches.map((m) => m.next.toLowerCase()))
    const alphabet = [...new Set(deps.chars + letters)].filter((c) => !taken.has(c))
    const onScreen = matches.filter((m) => m.box)
    const labels = onScreen.length <= alphabet.length ** 2 ? labelSet(onScreen.length, alphabet.join('')) : []
    for (const m of matches) m.label = ''
    for (const [i, m] of onScreen.entries()) m.label = labels[i] ?? ''
  }

  function paint(): void {
    drawn.begin()
    const current = matches[index]
    if (current) {
      addSheet()
      CSS.highlights.set('glint-jump', new Highlight(...matches.map((m) => m.range)))
      const top = new Highlight(current.range)
      top.priority = 1
      CSS.highlights.set('glint-jump-current', top)
    } else {
      clearPaint()
    }
    for (const m of matches) {
      if (!m.box || !m.label || !m.label.startsWith(typed)) continue
      const chip = drawn.chip(m.node, m.offset, m.label)
      const done = document.createElement('span')
      done.className = 'typed'
      done.textContent = typed
      chip.replaceChildren(done, m.label.slice(typed.length))
      chip.style.left = `${Math.min(m.box.right, innerWidth - 28)}px`
      chip.style.top = `${m.box.top + (m.box.height - chipHeight) / 2}px`
    }
    drawn.end()
    if (__TEST__) {
      document.documentElement.dataset.glintJump = String(matches.length)
      document.documentElement.dataset.glintJumpAt = count()
    }
  }

  function clearPaint(): void {
    CSS.highlights.delete('glint-jump')
    CSS.highlights.delete('glint-jump-current')
  }

  const count = (): string => (matches.length ? `${index + 1}/${matches.length}${capped ? '+' : ''}` : '')

  // The next or previous match, around the ends of the page.
  function step(by: number): void {
    const n = matches.length
    if (n === 0) return
    index = (((index + by) % n) + n) % n
    typed = ''
    show()
  }

  // Esc: back to where the page was when the jump opened.
  function cancel(): void {
    scrollTo({ left: from.x, top: from.y, behavior: 'instant' })
    deps.cancel()
  }

  function key(e: KeyEventLike): boolean {
    const k = e.key
    // Ctrl+n and Ctrl+p step, as in Vim's menus. Other chords stay the browser's.
    if (e.ctrlKey && !e.metaKey && !e.altKey && /^[np]$/i.test(k)) {
      step(k.toLowerCase() === 'n' ? 1 : -1)
      return true
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    if (k === 'Escape') cancel()
    else if (k === 'Tab') step(e.shiftKey ? -1 : 1)
    else if (k === 'ArrowDown') step(1)
    else if (k === 'ArrowUp') step(-1)
    else if (k === 'Enter') {
      const current = matches[index]
      if (current) deps.pick(current.node, current.offset)
    } else if (k === 'Backspace') {
      if (typed) {
        typed = typed.slice(0, -1)
        paint()
      } else if (!query) cancel()
      else {
        query = query.slice(0, -1)
        search()
      }
    } else if (k.length === 1) {
      const want = typed + k
      const hit = matches.find((m) => m.label === want)
      if (hit) deps.pick(hit.node, hit.offset)
      else if (matches.some((m) => m.label.startsWith(want))) {
        typed = want
        paint()
      } else if (!typed) {
        query += k
        search()
      }
    }
    return true
  }

  // Read the page in the pause before the first letter, as find does.
  requestAnimationFrame(() =>
    setTimeout(() => {
      if (!open || blocks) return
      blocks = indexPage()
      addSheet()
    }),
  )
  if (__TEST__) document.documentElement.dataset.glintJump = '0'

  return {
    name: 'jump',
    key,
    refresh() {
      // The page changed under the search: read it again.
      if (matches.some((m) => !m.node.isConnected)) {
        blocks = null
        search()
      } else {
        layout()
      }
    },
    close() {
      open = false
      chips.remove()
      clearPaint()
      if (__TEST__) {
        document.documentElement.dataset.glintJump = ''
        document.documentElement.dataset.glintJumpAt = ''
      }
    },
    status: () => ({
      title: 'Jump',
      query,
      tip: !query ? 'type text, Tab steps through matches' : matches.length ? count() : 'no matches',
    }),
  }
}
