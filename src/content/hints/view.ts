// Draws hint labels in one frame: measure, place, render, dim the typed part.
// The top frame and child frames share it. Each frame draws its own targets,
// so an iframe's box clips its hints like any of its content.
import type { Tokens } from '../../shared/theme'
import type { HintMode } from '../../shared/frames'
import { composedContains, deepElementFromPoint, textAt } from '../dom'
import { openOverlay, type Overlay } from '../overlay'
import { mark } from '../timing'
import type { HintAction } from './act'
import { place, type Size, type Slot } from './place'
import type { Box, Candidate } from './types'

export type Item = { target: Candidate; label: string }
type Shown = Item & { el: HTMLDivElement }

export type View = { overlay: Overlay; focus: HTMLDivElement; bar: HTMLDivElement; shown: Shown[] }

export const modeOf = (action: HintAction): HintMode =>
  action === 'newTabActive' ? 'foreground' : action === 'newTab' ? 'background' : action

const div = (className: string): HTMLDivElement => {
  const el = document.createElement('div')
  el.className = className
  el.hidden = true
  return el
}

export function openView(tokens: Tokens): View {
  return { overlay: openOverlay(tokens), focus: div('focus'), bar: div('filterbar'), shown: [] }
}

export function closeView(view: View): void {
  view.overlay.close()
  if (__TEST__) document.querySelectorAll('[data-glint-target]').forEach((el) => el.removeAttribute('data-glint-target'))
}

export const setMode = (view: View, mode: HintMode): void => {
  view.overlay.layer.dataset.mode = mode
}

// A slot is free when a click there would land on one of the target's
// ancestors (background), and no glyph is drawn under it.
// A glyph under a point always belongs to a text node of the element hit
// there. So an element with no text of its own can skip the costly caret probe.
function ownsText(el: Element, cache: Map<Element, boolean>): boolean {
  let owns = cache.get(el)
  if (owns === undefined) {
    owns = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== '')
    cache.set(el, owns)
  }
  return owns
}

// Hit tests first: they're cheap and fail most slots. Glyph probes after,
// and only where the hit element has text.
function isFree(rect: Box, target: Element, cache: Map<Element, boolean>): boolean {
  const y = (rect.top + rect.bottom) / 2
  const xs = [rect.left + 2, (rect.left + rect.right) / 2, rect.right - 2]
  const hits: (Element | null)[] = []
  for (const x of xs) {
    const hit = deepElementFromPoint(x, y)
    if (hit && (hit === target || !composedContains(hit, target))) return false
    hits.push(hit)
  }
  return !xs.some((x, i) => hits[i] && ownsText(hits[i]!, cache) && textAt(x, y))
}

// Real sizes for each label length, measured once per draw from a probe.
function measure(layer: HTMLElement, lengths: Set<number>): Map<number, Size> {
  const sizes = new Map<number, Size>()
  for (const length of lengths) {
    const probe = document.createElement('div')
    probe.className = 'hint'
    probe.textContent = 'M'.repeat(length)
    layer.append(probe)
    const r = probe.getBoundingClientRect()
    sizes.set(length, { width: Math.ceil(r.width), height: Math.ceil(r.height) })
    probe.remove()
  }
  return sizes
}

// Places and renders labels. `outline` gets the focus ring: the filter's first match.
export function drawView(view: View, items: Item[], outline?: Candidate): void {
  const sizes = measure(view.overlay.layer, new Set(items.map((h) => h.label.length)))
  if (__TEST__) mark('measure')
  const viewport = { width: document.documentElement.clientWidth || innerWidth, height: document.documentElement.clientHeight || innerHeight }
  const textCache = new Map<Element, boolean>()
  const spots = place(
    items.map((h) => h.target.box),
    items.map((h) => sizes.get(h.label.length)!),
    viewport,
    (rect: Box, i: number, _slot: Slot) => isFree(rect, items[i]!.target.el, textCache),
  )
  if (__TEST__) mark('place')
  view.shown = items.map((h, i) => {
    const el = document.createElement('div')
    el.className = 'hint'
    el.style.left = `${spots[i]!.left}px`
    el.style.top = `${spots[i]!.top}px`
    if (__TEST__) el.dataset.slot = spots[i]!.slot
    return { ...h, el }
  })
  paintView(view, '')
  view.focus.hidden = !outline
  if (outline) {
    view.focus.style.left = `${outline.box.left - 2}px`
    view.focus.style.top = `${outline.box.top - 2}px`
    view.focus.style.width = `${outline.box.right - outline.box.left + 4}px`
    view.focus.style.height = `${outline.box.bottom - outline.box.top + 4}px`
  }
  view.overlay.layer.replaceChildren(view.focus, view.bar, ...view.shown.map((h) => h.el))
  if (__TEST__) mark('render')
  if (__TEST__) {
    document.querySelectorAll('[data-glint-target]').forEach((el) => el.removeAttribute('data-glint-target'))
    for (const h of view.shown) h.target.el.setAttribute('data-glint-target', h.label)
  }
}

// Labels with the typed prefix dimmed. Non-matching hints hide.
export function paintView(view: View, typed: string): void {
  for (const h of view.shown) {
    const match = h.label.startsWith(typed)
    h.el.hidden = !match
    if (!match) continue
    const span = document.createElement('span')
    span.className = 'typed'
    span.textContent = h.label.slice(0, typed.length)
    h.el.replaceChildren(span, h.label.slice(typed.length))
  }
}
