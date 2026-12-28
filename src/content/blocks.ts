// Block picker: S puts a label on every block of text on screen: a paragraph,
// a heading, a list item, a table cell, a whole code block, and inline code.
// Pressing a label hands the block's text to visual mode, which selects it.
//
// A block is a run of text with no block element inside it, the same unit
// find matches within, so the innermost block always gets the label. Two
// exceptions. A <pre> is one block however its lines are wrapped. And an
// inline tag styled as a block, like a menu link, is a block of its own.
import type { KeyEventLike } from './engine'
import { blockTags, indexPage } from './find'
import { labelSet } from './hints/labels'
import { labelMemory, type PickerStatus } from './jump'

export type Point = [node: Text, offset: number]

export type BlocksDeps = {
  layer: HTMLElement
  chars: string
  changed(): void
  // The first and last letters of the picked block.
  pick(start: Point, end: Point): void
  cancel(): void
}

export type Blocks = {
  name: 'blocks'
  key(e: KeyEventLike): boolean
  // The page scrolled or resized: read the screen again.
  refresh(): void
  close(): void
  status(): PickerStatus
}

const maxBlocks = 300
const inlineTags = 'code, kbd, samp'
// Room a label needs in the margin left of a block.
const gutter = 34

type Target = { start: Point; end: Point; box: DOMRect; inline: boolean; label: string }

// The block's text with the blank ends trimmed off, or null if it's all blank.
function trimmed(nodes: readonly Text[]): [Point, Point] | null {
  const first = nodes.find((n) => n.data.trim())
  const last = nodes.findLast((n) => n.data.trim())
  return first && last ? [[first, first.data.search(/\S/)], [last, last.data.trimEnd().length]] : null
}

// The first line of this text that's on screen with nothing over it.
function lineOnScreen(range: Range): DOMRect | null {
  const all = range.getBoundingClientRect()
  if (all.bottom <= 0 || all.top >= innerHeight || all.right <= 0 || all.left >= innerWidth) return null
  const root = range.commonAncestorContainer
  const within = root instanceof Element ? root : root.parentElement
  if (!within?.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions)) return null
  const rects = range.getClientRects()
  for (let i = 0; i < rects.length && i < 400; i++) {
    const r = rects[i]!
    if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.left >= innerWidth) continue
    const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 3), r.top + r.height / 2)
    return hit && (within.contains(hit) || hit.contains(within)) ? r : null
  }
  return null
}

// Splits a run of text at inline tags that are styled as blocks. Each node
// belongs to the outermost such tag below the run's real block element, so a
// flex link's own children stay together.
function byStyledBlock(nodes: readonly Text[], styled: Map<Element, boolean>): Text[][] {
  const unit = (node: Text): Element | null => {
    let found: Element | null = null
    for (let el = node.parentElement; el && !blockTags.has(el.tagName); el = el.parentElement) {
      let block = styled.get(el)
      if (block === undefined) {
        const display = getComputedStyle(el).display
        block = !display.startsWith('inline') && display !== 'contents'
        styled.set(el, block)
      }
      if (block) found = el
    }
    return found
  }
  const runs: Text[][] = []
  let last: Element | null | undefined
  for (const node of nodes) {
    const u = unit(node)
    if (u !== last || runs.length === 0) runs.push([])
    runs.at(-1)!.push(node)
    last = u
  }
  return runs
}

function collect(): Target[] {
  const targets: Target[] = []
  const range = document.createRange()
  const styled = new Map<Element, boolean>()
  // Could any of these nodes be on screen? A cheap test before the costly ones.
  const near = (nodes: readonly Text[]): boolean => {
    if (nodes.length === 0) return false
    range.setStart(nodes[0]!, 0)
    range.setEnd(nodes.at(-1)!, nodes.at(-1)!.length)
    const r = range.getBoundingClientRect()
    return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
  }
  const blockEnds = new Map<Text, Text>()
  const add = (nodes: readonly Text[], inline: boolean): void => {
    const ends = trimmed(nodes)
    if (!ends) return
    const [start, end] = ends
    // Inline code that is its whole block already has that block's label.
    if (inline && blockEnds.get(start[0]) === end[0]) return
    range.setStart(...start)
    range.setEnd(...end)
    const box = lineOnScreen(range)
    if (!box) return
    if (!inline) blockEnds.set(start[0], end[0])
    targets.push({ start, end, box, inline, label: '' })
  }

  let run: Text[] = []
  let runPre: Element | null = null
  const flush = (): void => {
    if (!near(run)) return
    if (runPre) add(run, false)
    else for (const part of byStyledBlock(run, styled)) add(part, false)
  }
  for (const block of indexPage()) {
    const pre = block.nodes[0]!.parentElement?.closest('pre') ?? null
    if (pre && pre === runPre) {
      run.push(...block.nodes)
      continue
    }
    flush()
    run = [...block.nodes]
    runPre = pre
  }
  flush()

  for (const el of document.querySelectorAll(inlineTags)) {
    if (el.closest('pre')) continue
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text)
    add(nodes, true)
  }

  // Page order, so the earliest blocks get the one-letter labels. Screen
  // position would reshuffle the labels whenever the page scrolls under a
  // pinned menu.
  const following = Node.DOCUMENT_POSITION_FOLLOWING
  return targets
    .sort((a, b) => (a.start[0] === b.start[0] ? 0 : a.start[0].compareDocumentPosition(b.start[0]) & following ? -1 : 1))
    .slice(0, maxBlocks)
}

export function openBlocks(deps: BlocksDeps): Blocks {
  const chips = document.createElement('div')
  deps.layer.append(chips)
  let targets: Target[] = []
  let typed = ''
  const drawn = labelMemory(chips)

  function paint(): void {
    drawn.begin()
    for (const t of targets) {
      if (!t.label.startsWith(typed)) continue
      const chip = drawn.chip(t.start[0], t.start[1], t.label)
      const before = !t.inline && t.box.left >= gutter
      chip.classList.toggle('before', before)
      const done = document.createElement('span')
      done.className = 'typed'
      done.textContent = typed
      chip.replaceChildren(done, t.label.slice(typed.length))
      chip.style.left = `${before ? t.box.left - 4 : t.box.left}px`
      chip.style.top = `${t.box.top + (t.box.height - 17) / 2}px`
      if (__TEST__) chip.dataset.for = t.start[0].parentElement?.closest('[id]')?.id ?? ''
    }
    drawn.end()
    if (__TEST__) document.documentElement.dataset.glintBlocks = String(targets.length)
  }

  function read(): void {
    targets = collect()
    typed = ''
    const labels = labelSet(targets.length, deps.chars)
    for (const [i, t] of targets.entries()) t.label = labels[i] ?? ''
    targets = targets.filter((t) => t.label)
    paint()
    deps.changed()
  }

  function key(e: KeyEventLike): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    const k = e.key
    if (k === 'Escape' || (k === 'Backspace' && !typed)) deps.cancel()
    else if (k === 'Backspace') {
      typed = typed.slice(0, -1)
      paint()
    } else if (k.length === 1) {
      const want = typed + k.toLowerCase()
      const hit = targets.find((t) => t.label === want)
      if (hit) deps.pick(hit.start, hit.end)
      else if (targets.some((t) => t.label.startsWith(want))) {
        typed = want
        paint()
      }
    }
    return true
  }

  read()

  return {
    name: 'blocks',
    key,
    refresh: read,
    close() {
      chips.remove()
      if (__TEST__) document.documentElement.dataset.glintBlocks = ''
    },
    status: () => ({ title: 'Block', tip: targets.length ? 'press a label to select it' : 'no text on screen' }),
  }
}
