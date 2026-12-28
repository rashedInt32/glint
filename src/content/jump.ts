// Jump: type a few letters of any text on screen, then the label that shows
// beside the match you want. It's flash.nvim's s for a web page. Visual mode
// runs it to place or extend the selection.
//
// A label never uses a letter that could continue the search, so a key is
// either one or the other. Matches paint with the CSS Custom Highlight API.
import type { KeyEventLike } from './engine'
import { addSheet, indexPage, matchBlocks, pointAt, queryPattern, type PageBlock } from './find'
import { labelSet } from './hints/labels'

export type JumpDeps = {
  layer: HTMLElement
  // Preferred label letters, best first.
  chars: string
  // The typed text or the matches changed.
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
  // The page scrolled or resized: read the screen again.
  refresh(): void
  close(): void
  status(): PickerStatus
}

// More than this on screen and nobody can pick by eye. Type another letter.
const maxMatches = 400
const letters = 'abcdefghijklmnopqrstuvwxyz'
// A label's drawn height: 13px line, 1px padding and 1px border each side.
const chipHeight = 17

type Match = { range: StaticRange; node: Text; offset: number; next: string; box: DOMRect; label: string }

// Could any of this element be on screen? Cached, since text nodes share parents.
function onScreen(): (el: Element) => boolean {
  const seen = new Map<Element, boolean>()
  return (el) => {
    let on = seen.get(el)
    if (on === undefined) {
      const r = el.getBoundingClientRect()
      // A box with no size says nothing: display: contents has one.
      on = (r.width === 0 && r.height === 0) || (r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)
      seen.set(el, on)
    }
    return on
  }
}

// Is the start of this match drawn on screen, with nothing over it?
function visible(box: DOMRect, parent: Element): boolean {
  if (box.width <= 0 || box.height <= 0 || box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.left >= innerWidth) return false
  if (!parent.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions)) return false
  const hit = document.elementFromPoint(box.left + Math.min(box.width / 2, 3), box.top + box.height / 2)
  return !!hit && (hit === parent || parent.contains(hit) || hit.contains(parent))
}

export function openJump(deps: JumpDeps): Jump {
  const chips = document.createElement('div')
  deps.layer.append(chips)
  let query = ''
  // Label letters typed so far, when a label is two letters long.
  let typed = ''
  let blocks: PageBlock[] | null = null
  let matches: Match[] = []
  let open = true

  function search(): void {
    matches = []
    typed = ''
    const pattern = queryPattern(query)
    if (pattern) {
      blocks ??= indexPage(onScreen())
      const all = blocks
      const range = document.createRange()
      matchBlocks(all, pattern, maxMatches, (hit) => {
        const b = all[hit.block]!
        const [node, offset] = pointAt(b, hit.start, false)
        const [endNode, endOffset] = pointAt(b, hit.end, true)
        range.setStart(node, offset)
        range.setEnd(endNode, endOffset)
        const rects = range.getClientRects()
        const first = rects[0]
        const parent = node.parentElement
        if (!first || !parent || !visible(first, parent)) return false
        matches.push({
          range: new StaticRange({ startContainer: node, startOffset: offset, endContainer: endNode, endOffset }),
          node,
          offset,
          next: b.text[hit.end] ?? '',
          // The label goes after the match's last line.
          box: rects[rects.length - 1]!,
          label: '',
        })
        return true
      })
    }
    assign()
    paint()
    deps.changed()
  }

  // Labels from the letters no match is followed by. Too many matches for
  // two-letter labels get none: another typed letter thins them out.
  function assign(): void {
    const taken = new Set(matches.map((m) => m.next.toLowerCase()))
    const alphabet = [...new Set(deps.chars + letters)].filter((c) => !taken.has(c))
    const labels = matches.length <= alphabet.length ** 2 ? labelSet(matches.length, alphabet.join('')) : []
    for (const [i, m] of matches.entries()) m.label = labels[i] ?? ''
  }

  function paint(): void {
    chips.replaceChildren()
    if (matches.length) {
      addSheet()
      CSS.highlights.set('glint-jump', new Highlight(...matches.map((m) => m.range)))
    } else {
      CSS.highlights.delete('glint-jump')
    }
    for (const m of matches) {
      if (!m.label || !m.label.startsWith(typed)) continue
      const chip = document.createElement('div')
      chip.className = 'hint'
      const done = document.createElement('span')
      done.className = 'typed'
      done.textContent = typed
      chip.append(done, m.label.slice(typed.length))
      chip.style.left = `${Math.min(m.box.right, innerWidth - 28)}px`
      chip.style.top = `${m.box.top + (m.box.height - chipHeight) / 2}px`
      chips.append(chip)
    }
    if (__TEST__) document.documentElement.dataset.glintJump = String(matches.length)
  }

  function key(e: KeyEventLike): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    const k = e.key
    if (k === 'Escape') deps.cancel()
    else if (k === 'Enter') {
      const first = matches.find((m) => m.label.startsWith(typed)) ?? matches[0]
      if (first) deps.pick(first.node, first.offset)
    } else if (k === 'Backspace') {
      if (typed) {
        typed = typed.slice(0, -1)
        paint()
      } else if (!query) deps.cancel()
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
      blocks = indexPage(onScreen())
      addSheet()
    }),
  )
  if (__TEST__) document.documentElement.dataset.glintJump = '0'

  return {
    name: 'jump',
    key,
    refresh() {
      blocks = null
      search()
    },
    close() {
      open = false
      chips.remove()
      CSS.highlights.delete('glint-jump')
      if (__TEST__) document.documentElement.dataset.glintJump = ''
    },
    status: () => ({
      title: 'Jump',
      query,
      tip: !query ? 'type a few letters of the text' : matches.length ? 'then the label beside it' : 'no matches',
    }),
  }
}
