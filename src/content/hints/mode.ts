// Hint mode: show labels, read typed keys, act on the chosen target.
// While active it owns the keyboard. Scrolling, resizing or leaving the tab
// ends it, since every position would be stale.
//
// Like Vimium: holding Shift flips between this tab and a new background tab,
// and holding Ctrl opens in a new foreground tab. `/` filters by text.
// In multi mode (Alt+f) hints come back after each pick until Escape.
//
// Only the top frame runs a session. Visible child frames send it their
// targets through the service worker, then draw the labels it hands out.
// Labels are unique across every frame of the tab.
import { tokensFor } from '../../shared/theme'
import type { Theme } from '../../shared/settings'
import type { FromChild, HintMode } from '../../shared/frames'
import type { KeyEventLike } from '../engine'
import { pageIsDark } from '../overlay'
import { act, effectiveAction, type ActDeps, type HintAction } from './act'
import { allRoots, collect, visibleFrameCount } from './collect'
import { byWeight, labelSet, weight } from './labels'
import { mergeCandidates } from './merge'
import type { Candidate } from './types'
import { closeView, drawView, modeOf, openView, paintView, setMode, type Item, type View } from './view'
import { begin, mark, publish } from '../timing'

export type HintDeps = ActDeps & {
  chars: () => string
  theme: () => Theme
}

// In this frame (with its element), or the index-th target of a child frame.
type Target = { frame: number; index: number; text: string; weight: number; local?: Candidate }
type Held = { shift: boolean; ctrl: boolean }
type KeyLike = Pick<KeyEventLike, 'key' | 'shiftKey' | 'ctrlKey'>

// Child frames usually answer in a few ms. One that never does costs this much.
const frameWaitMs = 250

type Session = {
  id: number
  action: HintAction
  multi: boolean
  mode: HintMode
  targets: Target[] // merged, heaviest first
  labeled: { target: Target; label: string }[]
  typed: string
  filter: string
  filtering: boolean // after `/`, letters go to the filter, not the labels
  view: View
  asked: boolean // child frames were asked for targets
  frames: Map<number, number> // child frame to its target count
  waiting: number // child frames that still owe an answer
  ready: boolean // labels are drawn
  early: KeyLike[] // keys typed before that
  timer: number
}

const matchesFilter = (text: string, filter: string): boolean =>
  filter.split(' ').every((word) => text.includes(word))

// Keys that mean something in hint mode. Others end it and keep working.
const used = (k: string): boolean => k.length === 1 || k === 'Escape' || k === 'Enter' || k === 'Backspace' || k === 'Tab'

export function createHints(deps: HintDeps) {
  let s: Session | null = null
  let ids = Math.floor(Math.random() * 2 ** 30)
  // A copy picked in a child frame comes back here, where the key was read.
  // Only from the frame that was asked: every frame knows the session number.
  let copying = { session: -1, frame: -1 }

  const onChange = (): void => stop()

  function stop(): void {
    if (!s) return
    clearTimeout(s.timer)
    if (s.asked) deps.send({ type: 'hints', op: 'end', session: s.id })
    closeView(s.view)
    s = null
    removeEventListener('scroll', onChange)
    removeEventListener('resize', onChange)
    removeEventListener('blur', onChange)
    document.removeEventListener('visibilitychange', onChange)
    if (__TEST__) document.documentElement.dataset.glintHints = ''
  }

  // Labels for this list, drawn here and handed to each child frame.
  function draw(list: Target[]): void {
    const session = s!
    const labels = labelSet(list.length, deps.chars())
    session.labeled = list.map((target, i) => ({ target, label: labels[i]! }))
    session.typed = ''
    const first = session.filter ? list[0] : undefined
    const mine: Item[] = []
    const theirs = new Map<number, string[]>()
    for (const [frame, count] of session.frames) theirs.set(frame, new Array<string>(count).fill(''))
    for (const { target, label } of session.labeled) {
      if (target.local) mine.push({ target: target.local, label })
      else theirs.get(target.frame)![target.index] = label
    }
    drawView(session.view, mine, first?.local)
    for (const [frame, labels] of theirs) {
      const focus = first && !first.local && first.frame === frame ? first.index : -1
      deps.send({ type: 'hints', op: 'draw', session: session.id, frame, labels, focus, theme: deps.theme(), mode: session.mode })
    }
    if (__TEST__) document.documentElement.dataset.glintHints = String(session.labeled.length)
  }

  function share(): void {
    if (s?.frames.size) deps.send({ type: 'hints', op: 'state', session: s.id, typed: s.typed, mode: s.mode })
  }

  function paint(): void {
    if (!s) return
    paintView(s.view, s.typed)
    share()
  }

  // The modifiers held when the last key arrives decide the tab.
  function choose(target: Target, held: Held): void {
    const { action: base, multi, id } = s!
    const action = effectiveAction(base, held)
    if (target.local) {
      stop()
      act(target.local, action, deps)
    } else {
      deps.send({ type: 'hints', op: 'act', session: id, frame: target.frame, index: target.index, action })
      if (action === 'copy') copying = { session: id, frame: target.frame }
      stop()
    }
    if (multi) start(base, { multi })
  }

  // Tints the hints while a modifier changes where the link will open.
  function showMode(held: Held): void {
    if (!s) return
    s.mode = modeOf(effectiveAction(s.action, held))
    setMode(s.view, s.mode)
    share()
  }

  function showBar(): void {
    if (!s) return
    s.view.bar.hidden = !s.filtering
    s.view.bar.textContent = `/${s.filter}`
  }

  function refilter(held: Held): void {
    if (!s) return
    showBar()
    const list = s.targets.filter((t) => matchesFilter(t.text, s!.filter))
    if (list.length === 1) return choose(list[0]!, held)
    draw(list)
  }

  // Every frame has answered, or the wait is over: hand out labels.
  function ready(): void {
    if (!s || s.ready) return
    clearTimeout(s.timer)
    s.ready = true
    // A stable sort keeps reading order among equal weights, this frame first.
    s.targets.sort((a, b) => b.weight - a.weight)
    if (s.targets.length === 0) return stop()
    draw(s.targets)
    for (const e of s.early.splice(0)) key(e)
  }

  function start(action: HintAction, options: { multi?: boolean } = {}): void {
    stop()
    const started = performance.now()
    if (__TEST__) begin()
    const roots = allRoots()
    const found = byWeight(mergeCandidates(collect({ pointerRegions: true }, roots), { pageUrl: location.href }))
    if (__TEST__) mark('merge')
    const frames = visibleFrameCount(roots)
    if (found.length === 0 && frames === 0) return
    const view = openView(tokensFor(deps.theme(), pageIsDark))
    if (__TEST__) mark('overlay')
    s = {
      id: ++ids, action, multi: !!options.multi, mode: modeOf(action),
      targets: found.map((c, index) => ({ frame: 0, index, text: c.text, weight: weight(c), local: c })),
      labeled: [], typed: '', filter: '', filtering: false, view,
      asked: frames > 0, frames: new Map(), waiting: frames, ready: false, early: [], timer: 0,
    }
    setMode(view, s.mode)
    addEventListener('scroll', onChange, { passive: true })
    addEventListener('resize', onChange)
    addEventListener('blur', onChange)
    document.addEventListener('visibilitychange', onChange)
    if (frames > 0) {
      deps.send({ type: 'hints', op: 'collect', session: s.id })
      s.timer = window.setTimeout(ready, frameWaitMs)
    } else {
      ready()
    }
    if (__TEST__) {
      document.documentElement.dataset.glintHintMs = (performance.now() - started).toFixed(1)
      publish()
    }
  }

  // Returns true when hint mode used the key, so the engine swallows it.
  function key(e: KeyLike): boolean {
    if (!s) return false
    const k = e.key
    const held = { shift: e.shiftKey, ctrl: e.ctrlKey }
    if (k === 'Escape') {
      stop()
      return true
    }
    if (!used(k)) {
      // Arrows and other named keys: leave hint mode and let the key work.
      stop()
      return false
    }
    if (!s.ready) {
      s.early.push({ key: k, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey })
      return true
    }
    if (k === 'Enter') {
      const first = s.labeled.find((h) => h.label.startsWith(s!.typed))
      if (first) choose(first.target, held)
      return true
    }
    if (s.filtering) return filterKey(k, held)
    if (k === '/') {
      s.filtering = true
      showBar()
      return true
    }
    if (k === 'Backspace') {
      s.typed = s.typed.slice(0, -1)
      paint()
      return true
    }
    if (k === 'Tab') {
      stop()
      return false
    }
    // Shift turns "s" into "S"; labels match either case.
    const next = s.typed + k.toLowerCase()
    const matches = s.labeled.filter((h) => h.label.startsWith(next))
    if (matches.length === 0) return true
    s.typed = next
    if (matches.length === 1 && matches[0]!.label === next) choose(matches[0]!.target, held)
    else paint()
    return true
  }

  // After `/`: letters and spaces filter. Tab goes back to typing labels on
  // what's left. Backspace on an empty filter does the same.
  function filterKey(k: string, held: Held): boolean {
    const session = s!
    if (k === 'Tab' || (k === 'Backspace' && !session.filter)) {
      session.filtering = false
      showBar()
      return true
    }
    if (k === 'Backspace') {
      session.filter = session.filter.slice(0, -1)
      refilter(held)
      return true
    }
    session.filter += k.toLowerCase()
    refilter(held)
    return true
  }

  // Shift and Ctrl presses and releases, for the tint.
  function modifier(e: KeyLike): void {
    showMode({ shift: e.shiftKey, ctrl: e.ctrlKey })
  }

  // From a child frame: its targets, a key typed while it has focus, or the
  // URL of a link picked for copying.
  function remote(m: FromChild): void {
    if (m.op === 'copy') {
      if (m.session === copying.session && m.frame === copying.frame) deps.copy(m.url)
      copying = { session: -1, frame: -1 }
      return
    }
    if (!s || m.session !== s.id) return
    if (m.op === 'key') {
      const e = { key: m.key, shiftKey: m.shift, ctrlKey: m.ctrl }
      if (m.key === 'Shift' || m.key === 'Control') modifier(e)
      else key(e)
      return
    }
    if (s.frames.has(m.frame)) return
    // A frame that answers after the wait still gets labels, unless typing started.
    const late = s.ready
    if (late && (m.targets.length === 0 || s.typed || s.filter || s.filtering)) return
    if (m.targets.length > 0) s.frames.set(m.frame, m.targets.length)
    m.targets.forEach((t, index) => s!.targets.push({ frame: m.frame, index, text: t.text, weight: t.weight }))
    if (late) {
      s.targets.sort((a, b) => b.weight - a.weight)
      return draw(s.targets)
    }
    s.waiting += m.frames - 1
    if (s.waiting <= 0) ready()
  }

  return { start, stop, key, modifier, remote, active: () => s !== null }
}
