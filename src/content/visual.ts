// Visual mode: a cursor first, then a selection, and y copies it.
//
// v and V show a block cursor and select nothing. The cursor moves with the
// usual keys, with s (jump to text) and with find. v or Enter then starts a
// selection by character from it, V by whole line. Esc steps back: from a
// selection to the cursor, from the cursor to the page.
//
// The cursor first shows at the find match, else a caret the user placed, else
// where it last was, else the first line of the page's main text. That's only
// a first guess: every visible letter of the page can be reached.
//
// S labels each block of text on screen and selects the one picked.
//
// The cursor is a collapsed page selection, so Selection.modify moves it and
// extends from it, and both follow the page's real layout.
import type { Theme } from '../shared/settings'
import { tokensFor } from '../shared/theme'
import type { KeyEventLike } from './engine'
import { reveal, type Find } from './find'
import { openBlocks, type Blocks, type Point } from './blocks'
import { openJump, type Jump } from './jump'
import type { Feature } from './modes'
import { openOverlay, pageIsDark, type Overlay } from './overlay'

export type VisualDeps = { theme: () => Theme; copy: (text: string) => void; find: Find; chars: () => string }

type Direction = 'forward' | 'backward'
type Granularity = 'character' | 'word' | 'line' | 'lineboundary' | 'documentboundary'

// Single-key moves. w, gg and G are handled on their own.
const moves: Record<string, [Direction, Granularity]> = {
  h: ['backward', 'character'], ArrowLeft: ['backward', 'character'],
  l: ['forward', 'character'], ArrowRight: ['forward', 'character'],
  j: ['forward', 'line'], ArrowDown: ['forward', 'line'],
  k: ['backward', 'line'], ArrowUp: ['backward', 'line'],
  e: ['forward', 'word'],
  b: ['backward', 'word'],
  0: ['backward', 'lineboundary'],
  $: ['forward', 'lineboundary'],
}

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch)

const sideTags = 'nav, aside, [role="navigation"], [role="complementary"], [role="banner"]'
const mainTags = 'main, article, [role="main"]'

// How likely an element's text is what the user came to read. 0: a nav, a
// sidebar, or a bar pinned to the screen. 2: the page's main text. 1: the rest.
function rank(el: Element, hasMain: boolean): number {
  if (el.closest(sideTags)) return 0
  for (let e: Element | null = el; e; e = e.parentElement) {
    const position = getComputedStyle(e).position
    if (position !== 'fixed' && position !== 'sticky') continue
    // A pinned box that fills the screen is an app shell or a dialog, not a bar.
    const r = e.getBoundingClientRect()
    if (r.width * r.height < innerWidth * innerHeight * 0.5) return 0
  }
  return !hasMain || el.closest(mainTags) ? 2 : 1
}

// Some text on the top line of the page's main text, found by probing rows of
// points, the middle of the screen first. Sidebars and pinned headers only
// count when nothing else is on screen.
function textOnScreen(): [Text, number] | null {
  const hasMain = document.querySelector(mainTags) !== null
  const ranks = new Map<Element, number>()
  const best: ([Text, number] | undefined)[] = []
  for (const xs of [[0.5, 0.35, 0.65], [0.2, 0.8, 0.05]]) {
    for (let y = 4; y < innerHeight; y += 16) {
      for (const x of xs) {
        const range = document.caretRangeFromPoint?.(innerWidth * x, y)
        const node = range?.startContainer
        const parent = node?.parentElement
        if (!(node instanceof Text) || !parent || !node.data.trim()) continue
        let r = ranks.get(parent)
        if (r === undefined) ranks.set(parent, (r = rank(parent, hasMain)))
        const at: [Text, number] = [node, Math.min(range!.startOffset, node.length)]
        if (r === 2) return at
        best[r] ??= at
      }
    }
  }
  return best[1] ?? best[0] ?? null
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

// Does the selection's moving end come after its fixed end?
function isForward(sel: Selection): boolean {
  if (!sel.anchorNode || !sel.focusNode) return true
  const probe = document.createRange()
  probe.setStart(sel.anchorNode, sel.anchorOffset)
  return probe.comparePoint(sel.focusNode, sel.focusOffset) >= 0
}

type Box = { left: number; top: number; height: number; width?: number }

// The box of one letter of a text node, or null if it draws nothing.
function letterBox(node: Text, at: number): DOMRect | null {
  if (at < 0 || at >= node.length) return null
  const range = document.createRange()
  range.setStart(node, at)
  range.setEnd(node, at + 1)
  const r = range.getBoundingClientRect()
  return r.height > 0 ? r : null
}

// Where to draw a selection's bar: the edge of the letter on the selected side
// of the moving end, so it stays on the right line where text wraps.
function barBox(sel: Selection): Box | null {
  const node = sel.focusNode
  if (!node || !sel.rangeCount) return null
  const forward = isForward(sel)
  if (node instanceof Text) {
    const before = letterBox(node, sel.focusOffset - 1)
    const after = letterBox(node, sel.focusOffset)
    const [first, second] = forward ? [before, after] : [after, before]
    const r = first ?? second
    if (r) return { left: r === before ? r.right : r.left, top: r.top, height: r.height }
  }
  const rects = sel.getRangeAt(0).getClientRects()
  const r = rects[forward ? rects.length - 1 : 0]
  return r && r.height > 0 ? { left: forward ? r.right : r.left, top: r.top, height: r.height } : null
}

// Where to draw the cursor: over the letter after the caret. Past the end of
// a line there's no letter, so it's a letter-sized box after the last one.
function blockBox(sel: Selection): Box | null {
  const node = sel.focusNode
  if (!(node instanceof Text)) return barBox(sel)
  const on = letterBox(node, sel.focusOffset)
  if (on && on.width > 0) return { left: on.left, top: on.top, height: on.height, width: on.width }
  const prev = on ?? letterBox(node, sel.focusOffset - 1)
  return prev ? { left: on ? on.left : prev.right, top: prev.top, height: prev.height, width: prev.height * 0.45 } : null
}

// Is this spot in the text still there, and drawn on screen?
function onScreen(at: Point | null): at is Point {
  if (!at || !at[0].isConnected || at[0].length === 0) return false
  const r = letterBox(at[0], Math.min(at[1], at[0].length - 1))
  return !!r && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.left < innerWidth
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
  type State = {
    // 'cursor': nothing is selected yet. 'select': the selection has its start.
    phase: 'cursor' | 'select'
    // In a selection: by whole lines. At the cursor: what Enter will start.
    line: boolean
    overlay: Overlay
    pill: HTMLElement
    // Which mode the pill names now. A change of mode cross-fades its words.
    face: string
    cursor: HTMLElement
    g: boolean
    count: number
    // Opened by s or S from the page: there's no cursor until the pick lands.
    bare: boolean
    // A jump or the block picker. While it's open it gets every key.
    picker: Jump | Blocks | null
  }
  let s: State | null = null
  let frame = 0
  let settle = 0
  // Where the cursor was when visual mode last closed on this page.
  let last: Point | null = null
  const sel = (): Selection => getSelection()!

  const span = (className: string, text: string): HTMLSpanElement => {
    const el = document.createElement('span')
    el.className = className
    el.textContent = text
    return el
  }

  const stillMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

  function paintPill(): void {
    if (!s) return
    const status = s.picker?.status()
    const face = span('face', '')
    if (status) {
      const query = status.query === undefined ? [] : [span('query', status.query)]
      face.append(span('', status.title), ...query, span('keys', status.tip))
    } else if (s.phase === 'cursor') {
      const starts = s.line ? 'Enter selects lines' : 'v selects'
      face.append(span('', 'Cursor'), span('keys', `${starts}, s jumps, S picks a block`))
    } else {
      face.append(span('', s.line ? 'Visual line' : 'Visual'), span('keys', 'y copies, Esc goes back'))
    }
    // The same mode repaints in place, as when a jump's typed text grows. A
    // new mode fades in over the old one, which fades out and is removed.
    const name = face.firstElementChild?.textContent ?? ''
    const old = s.pill.querySelector('.face:not(.out)')
    s.pill.querySelectorAll('.face.out').forEach((el) => el.remove())
    if (old && s.face && s.face !== name && !stillMotion()) {
      old.classList.add('out')
      setTimeout(() => old.remove(), 140)
      face.classList.add('in')
    } else {
      old?.remove()
    }
    s.face = name
    s.pill.append(face)
    if (__TEST__) {
      document.documentElement.dataset.glintVisual = s.picker?.name ?? (s.phase === 'cursor' ? 'cursor' : s.line ? 'line' : 'char')
    }
  }

  // The block cursor, or the bar at a selection's moving end. `ping` rings it
  // once, to catch the eye. `glide` slides it there; following a scroll it
  // has to stay stuck to the text, so that passes false.
  function placeCursor(ping = false, glide = true): void {
    if (!s) return
    const block = s.phase === 'cursor'
    const at = s.bare ? null : block ? blockBox(sel()) : barBox(sel())
    s.cursor.hidden = !at
    if (!at) return
    s.cursor.classList.toggle('glide', glide)
    s.cursor.classList.toggle('block', block)
    s.cursor.style.left = `${at.left}px`
    s.cursor.style.top = `${at.top}px`
    s.cursor.style.height = `${at.height}px`
    s.cursor.style.width = block && at.width ? `${at.width}px` : ''
    if (!ping) return
    s.cursor.classList.remove('ping')
    void s.cursor.offsetWidth // restarts the animation
    s.cursor.classList.add('ping')
  }

  const onPointer = (): void => exit(false)

  // The page moved under the overlay: the cursor follows, and a picker reads
  // the screen again once the scroll settles.
  const onScroll = (): void => {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      placeCursor(false, false)
    })
    if (!s?.picker) return
    clearTimeout(settle)
    settle = window.setTimeout(() => s?.picker?.refresh(), 120)
  }

  // Find reports the match that Enter, n or N landed on, or null when its bar
  // closed with nothing found. The pill hid to make room for that bar.
  const onMatch = (match: Range | null): void => {
    if (!s) return
    s.pill.hidden = false
    if (match?.startContainer instanceof Text) land(match.startContainer, match.startOffset)
  }

  function open(line: boolean): State {
    const overlay = openOverlay(tokensFor(deps.theme(), pageIsDark))
    const cursor = document.createElement('div')
    cursor.className = 'vcursor'
    cursor.hidden = true
    const pill = document.createElement('div')
    pill.className = 'visualpill'
    pill.setAttribute('role', 'status')
    overlay.layer.append(cursor, pill)
    addEventListener('pointerdown', onPointer, true)
    addEventListener('scroll', onScroll, { capture: true, passive: true })
    addEventListener('resize', onScroll)
    deps.find.watch(onMatch)
    return (s = { phase: 'cursor', line, overlay, pill, face: '', cursor, g: false, count: 0, bare: false, picker: null })
  }

  function exit(clear: boolean): void {
    if (!s) return
    const { focusNode, focusOffset } = sel()
    if (!s.bare && focusNode instanceof Text) last = [focusNode, focusOffset]
    s.picker?.close()
    s.overlay.close()
    s = null
    cancelAnimationFrame(frame)
    frame = 0
    clearTimeout(settle)
    removeEventListener('pointerdown', onPointer, true)
    removeEventListener('scroll', onScroll, true)
    removeEventListener('resize', onScroll)
    deps.find.watch(null)
    if (clear) sel().removeAllRanges()
    if (__TEST__) document.documentElement.dataset.glintVisual = ''
  }

  // In line mode the selection always covers whole lines: the anchor end goes
  // to the edge of its line, and so does the moving end.
  function toLines(): void {
    const selection = sel()
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
    if (!anchorNode || !focusNode) return
    const forward = isForward(selection)
    selection.collapse(anchorNode, anchorOffset)
    selection.modify('move', forward ? 'backward' : 'forward', 'lineboundary')
    const a: [Node, number] = [selection.focusNode!, selection.focusOffset]
    selection.collapse(focusNode, focusOffset)
    selection.modify('move', forward ? 'forward' : 'backward', 'lineboundary')
    selection.setBaseAndExtent(a[0], a[1], selection.focusNode!, selection.focusOffset)
  }

  // v or V from the page.
  function start(line: boolean): void {
    if (s) return
    const selection = sel()
    const match = deps.find.current()
    if (match) {
      // The search stays alive, so n and N can still move the cursor.
      open(line)
      selection.collapse(match.startContainer, match.startOffset)
    } else if (selection.rangeCount && !selection.isCollapsed) {
      // Text the user already selected has its start. Carry on from it.
      open(line).phase = 'select'
      if (line) toLines()
    } else {
      const caret: Point | null = selection.rangeCount && selection.focusNode instanceof Text ? [selection.focusNode, selection.focusOffset] : null
      let at: [Node, number] | null = [caret, last].find(onScreen) ?? null
      if (!at) {
        const found = textOnScreen()
        at = found && lineStart(selection, found)
      }
      if (!at || !(at[0] instanceof Text)) return selection.removeAllRanges()
      open(line)
      selection.collapse(at[0], at[1])
    }
    paintPill()
    show(true)
  }

  // Chrome often leaves a caret at the end of one text node when the next
  // letter on the line starts another, as between <code> and what follows it.
  // The cursor moves to that letter, so it always sits on the one it shows.
  function ontoLetter(): void {
    const selection = sel()
    const node = selection.focusNode
    if (!(node instanceof Text) || node.length === 0 || selection.focusOffset < node.length) return
    const prev = letterBox(node, node.length - 1)
    if (!prev) return
    const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT)
    walker.currentNode = node
    for (let i = 0; i < 4; i++) {
      const next = walker.nextNode() as Text | null
      if (!next) return
      const box = letterBox(next, 0)
      if (!box) continue
      const sameLine = box.top < prev.bottom && box.bottom > prev.top && box.left >= prev.right - 1
      return sameLine ? selection.collapse(next, 0) : undefined
    }
  }

  function show(ping = false): void {
    if (s?.phase === 'cursor' && !s.bare) ontoLetter()
    const range = focusRange(sel())
    if (range) reveal(range)
    placeCursor(ping)
  }

  // The cursor becomes the start of a selection, with its letter selected.
  function anchor(line: boolean): void {
    if (!s) return
    deps.find.stop()
    const selection = sel()
    const { focusNode, focusOffset } = selection
    if (!focusNode) return
    if (focusNode instanceof Text && focusOffset < focusNode.length) {
      selection.setBaseAndExtent(focusNode, focusOffset, focusNode, focusOffset + 1)
    }
    s.phase = 'select'
    s.line = line
    if (line) toLines()
    paintPill()
    show()
  }

  // Drops the selection and leaves the cursor on its last moved-over letter.
  function toCursor(): void {
    if (!s) return
    const selection = sel()
    const { focusNode, focusOffset } = selection
    if (!focusNode) return exit(true)
    const back = !selection.isCollapsed && isForward(selection)
    selection.collapse(focusNode, focusOffset)
    if (back) selection.modify('move', 'backward', 'character')
    s.phase = 'cursor'
    paintPill()
    show()
  }

  // A jump or a find match: the cursor goes there, or the selection grows to it.
  function land(node: Text, offset: number): void {
    if (!s) return
    const selection = sel()
    if (s.phase === 'cursor' || !selection.rangeCount) selection.collapse(node, offset)
    else selection.extend(node, offset)
    s.bare = false
    if (s.phase === 'select' && s.line) toLines()
    paintPill()
    show(true)
  }

  // A picked block becomes the selection, whatever was selected before.
  function selectBlock(from: Point, to: Point): void {
    if (!s) return
    deps.find.stop()
    sel().setBaseAndExtent(from[0], from[1], to[0], to[1])
    s.phase = 'select'
    s.line = false
    s.bare = false
    paintPill()
    // No scroll: a long block's end can be off screen, and its start is what was picked.
    placeCursor(true)
  }

  function closePicker(): void {
    s?.picker?.close()
    if (s) s.picker = null
  }

  // Esc in a picker goes back to where its key was pressed.
  function cancelPicker(): void {
    if (!s?.picker) return
    if (s.bare) return exit(false)
    closePicker()
    paintPill()
  }

  // s and S, from the page or from inside visual mode.
  function pick(kind: 'jump' | 'blocks'): void {
    if (!s) {
      deps.find.stop()
      open(false).bare = true
    }
    if (!s || s.picker) return
    s.g = false
    s.count = 0
    const shared = { layer: s.overlay.layer, chars: deps.chars(), changed: paintPill, cancel: cancelPicker }
    s.picker = kind === 'jump'
      ? openJump({ ...shared, pick: (node, offset) => (closePicker(), land(node, offset)) })
      : openBlocks({ ...shared, pick: (from, to) => (closePicker(), selectBlock(from, to)) })
    paintPill()
  }

  // The cursor only rests on text. A move that lands between elements, like on
  // an empty line or an image, keeps going the same way. Off the end of the
  // page there's no more text, so the cursor stays where it was.
  function moveCursor(direction: Direction, granularity: Granularity): void {
    const selection = sel()
    const { focusNode, focusOffset } = selection
    for (let i = 0; i < 8; i++) {
      selection.modify('move', direction, granularity)
      if (selection.focusNode instanceof Text) return
    }
    if (focusNode) selection.collapse(focusNode, focusOffset)
  }

  // One move. At the cursor it moves the caret; in a selection it moves the far end.
  // On a Mac, Chrome extends to a line or page boundary from the selection's
  // edge, not its moving end. So those moves go through a collapsed caret and
  // the anchor is put back, which works the same everywhere.
  function move(direction: Direction, granularity: Granularity): void {
    const selection = sel()
    if (s?.phase === 'cursor') return moveCursor(direction, granularity)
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

  // gg and G, by hand. Chrome ignores a backward extend to 'documentboundary',
  // and a forward move to it leaves the caret after the page's last element.
  // So the cursor goes to the page's first or last drawn letter itself.
  function toEdge(top: boolean): void {
    if (!top && s?.phase === 'select') return move('forward', 'documentboundary')
    const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        (n as Text).data.trim() && !n.parentElement?.closest('script, style, noscript, textarea')
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP,
    })
    let node = (top ? walker.nextNode() : walker.lastChild()) as Text | null
    for (let i = 0; node && i < 200 && !node.parentElement?.checkVisibility(); i++) {
      node = (top ? walker.nextNode() : walker.previousNode()) as Text | null
    }
    if (!node) return
    const at = top ? node.data.search(/\S/) : node.data.trimEnd().length - 1
    if (s?.phase === 'cursor') sel().collapse(node, at)
    else sel().extend(node, at)
  }

  // d and u: about half a screen of lines.
  function halfScreen(direction: Direction, times: number): void {
    const height = (barBox(sel())?.height ?? 16) * 1.3
    const lines = Math.min(Math.max(1, Math.round(innerHeight / 2 / height)) * times, 400)
    for (let i = 0; i < lines; i++) move(direction, 'line')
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
    if (s.picker) return s.picker.key(e)
    // Cmd+C and friends work on the selection as usual.
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    const k = e.key
    const selecting = s.phase === 'select'
    if (k === 'Escape') {
      // One step back at a time: the search, then the selection, then the cursor.
      if (deps.find.hasQuery()) deps.find.stop()
      else if (selecting) toCursor()
      else exit(true)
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
    if (afterG && k === 'g') toEdge(true)
    else if (k === 'G') toEdge(false)
    else if (k === 'g') {
      s.g = true
      return true
    } else if (k === 'y') {
      if (selecting) yank()
      return true
    } else if (k === 'v' || k === 'V' || k === 'Enter') {
      // At the cursor these start the selection. In one, the mode's own key
      // goes back to the cursor and the other key switches letters and lines.
      const line = k === 'V' || (k === 'Enter' && s.line)
      if (!selecting) anchor(line)
      else if (k === 'Enter') return true
      else if (s.line === line) toCursor()
      else {
        s.line = line
        if (line) toLines()
        paintPill()
        show()
      }
      return true
    } else if (k === 's' || k === 'S') {
      pick(k === 's' ? 'jump' : 'blocks')
      return true
    } else if (k === '/') {
      // Find's bar takes the pill's place, and the keys, until it closes.
      s.pill.hidden = true
      deps.find.commands.find?.({ repeat: false, code: '', count: 1 })
      return true
    } else if (k === 'n' || k === 'N') {
      if (deps.find.hasQuery()) deps.find.commands[k === 'n' ? 'findNext' : 'findPrev']?.({ repeat: false, code: '', count: times })
      return true
    } else if (k === 'o') {
      if (selecting) swap()
    } else if (k === 'd' || k === 'u') halfScreen(k === 'd' ? 'forward' : 'backward', times)
    else if (k === 'w') for (let i = 0; i < times; i++) nextWord()
    else if (moves[k]) for (let i = 0; i < times; i++) move(...moves[k]!)
    else return k.length === 1
    if (selecting && s.line) toLines()
    show()
    return true
  }

  return {
    commands: {
      visualMode: () => start(false),
      visualLine: () => start(true),
      visualJump: () => pick('jump'),
      visualBlock: () => pick('blocks'),
    },
    active: () => s !== null,
    key,
    stop: () => exit(false),
  }
}
