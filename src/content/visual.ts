// Visual mode: select text with the keyboard, y copies it.
// v selects by character, V by whole line. It starts at the current find
// match, else the page's own selection, else the first text on screen.
// Moves go through Selection.modify, so they follow the page's real layout.
import type { Theme } from '../shared/settings'
import { tokensFor } from '../shared/theme'
import type { KeyEventLike } from './engine'
import { reveal, type Find } from './find'
import type { Feature } from './modes'
import { openOverlay, pageIsDark, type Overlay } from './overlay'

export type VisualDeps = { theme: () => Theme; copy: (text: string) => void; find: Find }

type Direction = 'forward' | 'backward'
type Granularity = 'character' | 'word' | 'line' | 'lineboundary' | 'documentboundary'

// Single-key moves. w and gg are handled on their own.
const moves: Record<string, [Direction, Granularity]> = {
  h: ['backward', 'character'], ArrowLeft: ['backward', 'character'],
  l: ['forward', 'character'], ArrowRight: ['forward', 'character'],
  j: ['forward', 'line'], ArrowDown: ['forward', 'line'],
  k: ['backward', 'line'], ArrowUp: ['backward', 'line'],
  e: ['forward', 'word'],
  b: ['backward', 'word'],
  0: ['backward', 'lineboundary'],
  $: ['forward', 'lineboundary'],
  G: ['forward', 'documentboundary'],
}

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch)

// Some text on the top line of the screen that has any, found by probing rows
// of points. Text under a fixed header counts: it's on screen too.
function textOnScreen(): [Text, number] | null {
  for (let y = 4; y < innerHeight; y += 16) {
    for (const x of [8, innerWidth * 0.1, innerWidth * 0.3, innerWidth * 0.5]) {
      const range = document.caretRangeFromPoint?.(x, y)
      const node = range?.startContainer
      if (node instanceof Text && node.data.trim()) return [node, Math.min(range!.startOffset, node.length)]
    }
  }
  return null
}

// The first character of that line: back to the line's start, past any spaces.
function lineStart(selection: Selection, at: [Text, number]): [Node, number] | null {
  selection.collapse(at[0], at[1])
  selection.modify('move', 'backward', 'lineboundary')
  for (let i = 0; i < 64; i++) {
    const node = selection.focusNode
    if (node instanceof Text && selection.focusOffset < node.length && !isSpace(node.data[selection.focusOffset])) {
      return [node, selection.focusOffset]
    }
    selection.modify('move', 'forward', 'character')
  }
  return null
}

// A range around the character next to the selection's moving end, for scrolling.
function focusRange(sel: Selection): Range | null {
  const node = sel.focusNode
  if (!node) return null
  const range = document.createRange()
  if (node instanceof Text && node.length > 0) {
    const at = Math.min(sel.focusOffset, node.length - 1)
    range.setStart(node, at)
    range.setEnd(node, at + 1)
  } else {
    range.selectNode(node instanceof Element ? node : node.parentNode ?? node)
  }
  return range
}

export function createVisual(deps: VisualDeps): Feature {
  type State = { line: boolean; overlay: Overlay; pill: HTMLElement; g: boolean; count: number }
  let s: State | null = null
  const sel = (): Selection => getSelection()!

  function paintPill(): void {
    if (!s) return
    const label = document.createElement('span')
    label.textContent = s.line ? 'Visual line' : 'Visual'
    const keys = document.createElement('span')
    keys.className = 'keys'
    keys.textContent = 'y copies, Esc exits'
    s.pill.replaceChildren(label, keys)
    if (__TEST__) document.documentElement.dataset.glintVisual = s.line ? 'line' : 'char'
  }

  const onPointer = (): void => exit(false)

  function exit(clear: boolean): void {
    if (!s) return
    s.overlay.close()
    s = null
    removeEventListener('pointerdown', onPointer, true)
    if (clear) sel().removeAllRanges()
    if (__TEST__) document.documentElement.dataset.glintVisual = ''
  }

  // In line mode the selection always covers whole lines: the anchor end goes
  // to the edge of its line, and so does the moving end.
  function toLines(): void {
    const selection = sel()
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
    if (!anchorNode || !focusNode) return
    const probe = document.createRange()
    probe.setStart(anchorNode, anchorOffset)
    const forward = probe.comparePoint(focusNode, focusOffset) >= 0
    selection.collapse(anchorNode, anchorOffset)
    selection.modify('move', forward ? 'backward' : 'forward', 'lineboundary')
    const a: [Node, number] = [selection.focusNode!, selection.focusOffset]
    selection.collapse(focusNode, focusOffset)
    selection.modify('move', forward ? 'forward' : 'backward', 'lineboundary')
    selection.setBaseAndExtent(a[0], a[1], selection.focusNode!, selection.focusOffset)
  }

  function start(line: boolean): void {
    if (s) {
      // v in v mode leaves. V and v switch between line and character.
      if (s.line === line) return exit(true)
      s.line = line
      if (line) toLines()
      return paintPill()
    }
    const selection = sel()
    const match = deps.find.current()
    if (match) {
      deps.find.stop()
      selection.removeAllRanges()
      selection.addRange(match)
    } else if (!selection.rangeCount || selection.isCollapsed) {
      // A caret the user placed is kept. Otherwise start at the top of the screen.
      const caret = selection.rangeCount && selection.focusNode instanceof Text
        ? ([selection.focusNode, selection.focusOffset] as [Text, number])
        : null
      const found = textOnScreen()
      const at = caret && caret[1] < caret[0].length ? caret : found && lineStart(selection, found)
      if (!at || !(at[0] instanceof Text)) return selection.removeAllRanges()
      selection.setBaseAndExtent(at[0], at[1], at[0], at[1] + 1)
    }
    const overlay = openOverlay(tokensFor(deps.theme(), pageIsDark))
    const pill = document.createElement('div')
    pill.className = 'visualpill'
    pill.setAttribute('role', 'status')
    overlay.layer.append(pill)
    s = { line, overlay, pill, g: false, count: 0 }
    if (line) toLines()
    paintPill()
    addEventListener('pointerdown', onPointer, true)
    show()
  }

  function show(): void {
    const range = focusRange(sel())
    if (range) reveal(range)
  }

  // On a Mac, Chrome extends to a line or page boundary from the selection's
  // edge, not its moving end. So those moves go through a collapsed caret and
  // the anchor is put back, which works the same everywhere.
  function move(direction: Direction, granularity: Granularity): void {
    const selection = sel()
    if (!granularity.endsWith('boundary')) return selection.modify('extend', direction, granularity)
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
    if (!anchorNode || !focusNode) return
    selection.collapse(focusNode, focusOffset)
    selection.modify('move', direction, granularity)
    selection.setBaseAndExtent(anchorNode, anchorOffset, selection.focusNode!, selection.focusOffset)
  }

  // Vim's w lands on the start of the next word. Chrome's word step stops at a
  // word's end on a Mac, so skip the spaces after it.
  function nextWord(): void {
    move('forward', 'word')
    const selection = sel()
    for (let i = 0; i < 64; i++) {
      const node = selection.focusNode
      if (!(node instanceof Text) || !isSpace(node.data[selection.focusOffset])) break
      move('forward', 'character')
    }
  }

  // Chrome ignores a backward extend to 'documentboundary', so gg extends to
  // the page's first text by hand.
  function toTop(): void {
    const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        (n as Text).data.trim() && !n.parentElement?.closest('script, style, noscript, textarea')
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP,
    })
    const first = walker.nextNode() as Text | null
    if (first) sel().extend(first, first.data.search(/\S/))
  }

  function yank(): void {
    const text = sel().toString()
    if (text) deps.copy(text)
    exit(true)
  }

  function swap(): void {
    const { anchorNode, anchorOffset, focusNode, focusOffset } = sel()
    if (anchorNode && focusNode) sel().setBaseAndExtent(focusNode, focusOffset, anchorNode, anchorOffset)
  }

  function key(e: KeyEventLike): boolean {
    if (!s) return false
    // Cmd+C and friends work on the selection as usual.
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    const k = e.key
    if (k === 'Escape') {
      exit(true)
      return true
    }
    if (/^[1-9]$/.test(k) || (k === '0' && s.count > 0)) {
      s.count = Math.min(s.count * 10 + Number(k), 99)
      return true
    }
    const times = s.count || 1
    s.count = 0
    const afterG = s.g
    s.g = false
    if (afterG && k === 'g') toTop()
    else if (k === 'g') {
      s.g = true
      return true
    } else if (k === 'y') {
      yank()
      return true
    } else if (k === 'v' || k === 'V') {
      start(k === 'V')
      return true
    } else if (k === 'o') swap()
    else if (k === 'w') for (let i = 0; i < times; i++) nextWord()
    else if (moves[k]) for (let i = 0; i < times; i++) move(...moves[k]!)
    else return k.length === 1
    if (s?.line) toLines()
    show()
    return true
  }

  return {
    commands: {
      visualMode: () => start(false),
      visualLine: () => start(true),
    },
    active: () => s !== null,
    key,
    stop: () => exit(false),
  }
}
