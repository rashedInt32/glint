// Finds clickable things that a real click could reach right now.
// One pass per `f`. Nothing is observed or cached between passes.
import { composedContains, composedParent, deepElementFromPoint, shadowRootOf } from '../dom'
import { ownHostTag } from '../overlay'
import { mark } from '../timing'
import type { Box, Candidate, Kind } from './types'

const roles = ['button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'checkbox', 'radio', 'switch', 'treeitem', 'combobox']

export const clickableSelector = [
  'a[href]', 'area[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea', 'summary',
  ...roles.map((r) => `[role="${r}"]`),
  '[onclick]', '[jsaction*="click"]', '[contenteditable=""]', '[contenteditable="true"]', '[tabindex]:not([tabindex^="-"])',
].join(', ')

export function kindOf(el: Element): Kind {
  const tag = el.localName
  if ((tag === 'a' || tag === 'area') && el.hasAttribute('href')) return 'link'
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || (el instanceof HTMLElement && el.isContentEditable)) return 'input'
  if (tag === 'button' || tag === 'summary') return 'button'
  if (el.hasAttribute('role')) return 'role'
  return 'handler'
}

const disabled = (el: Element): boolean => el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true'

function textOf(el: Element): string {
  const label = el.getAttribute('aria-label') ?? el.getAttribute('title') ?? el.getAttribute('alt') ?? el.getAttribute('placeholder')
  return (label ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200).toLowerCase()
}

// The document plus every shadow root inside it, open or closed.
export function allRoots(): (Document | ShadowRoot)[] {
  const roots: (Document | ShadowRoot)[] = [document]
  for (let i = 0; i < roots.length; i++) {
    for (const el of roots[i]!.querySelectorAll('*')) {
      if (el.localName === ownHostTag) continue
      const shadow = shadowRootOf(el)
      if (shadow) roots.push(shadow)
    }
  }
  return roots
}

// A real click at some point of the box would land on the element.
function reachable(el: Element, box: Box): boolean {
  const cx = (box.left + box.right) / 2
  const cy = (box.top + box.bottom) / 2
  for (const [x, y] of [[cx, cy], [box.left + 2, box.top + 2], [box.right - 2, box.bottom - 2]] as const) {
    const hit = deepElementFromPoint(x, y)
    if (hit && composedContains(el, hit)) return true
  }
  return false
}

export function visibleBox(el: Element, viewport: { width: number; height: number }): Box | null {
  if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return null
  for (const r of el.getClientRects()) {
    if (r.bottom <= 0 || r.right <= 0 || r.top >= viewport.height || r.left >= viewport.width) continue
    const box = {
      left: Math.max(0, r.left),
      top: Math.max(0, r.top),
      right: Math.min(viewport.width, r.right),
      bottom: Math.min(viewport.height, r.bottom),
    }
    if (box.right - box.left < 3 || box.bottom - box.top < 3) continue
    if (reachable(el, box)) return box
  }
  return null
}

// Elements styled as clickable (cursor: pointer) that aren't marked up as controls.
// Only where the pointer style starts, and only if no real control sits inside
// or around it. Otherwise one card would get a hint for every span in it.
function pointerRegions(root: Document | ShadowRoot, known: Set<Element>): Element[] {
  const found: Element[] = []
  for (const el of root.querySelectorAll('div, span, li, img, svg, p, td, label')) {
    if (known.has(el) || getComputedStyle(el).cursor !== 'pointer') continue
    const parent = composedParent(el)
    if (parent && getComputedStyle(parent).cursor === 'pointer') continue
    if (el.closest(clickableSelector) || el.querySelector(clickableSelector)) continue
    found.push(el)
  }
  return found
}

export type CollectOptions = { pointerRegions: boolean }

export function collect(options: CollectOptions, roots = allRoots()): Candidate[] {
  const viewport = { width: document.documentElement.clientWidth || innerWidth, height: document.documentElement.clientHeight || innerHeight }
  const out: Candidate[] = []
  const seen = new Set<Element>()
  if (__TEST__) mark('roots')
  for (const root of roots) {
    const matches = [...root.querySelectorAll(clickableSelector)].filter((el) => !disabled(el))
    matches.forEach((el) => seen.add(el))
    if (__TEST__) mark('query')
    const pointers = options.pointerRegions ? pointerRegions(root, seen) : []
    if (__TEST__) mark('pointers')
    for (const [els, kind] of [[matches, undefined], [pointers, 'pointer']] as const) {
      for (const el of els) {
        const box = visibleBox(el, viewport)
        if (!box) continue
        const candidate: Candidate = { el, kind: kind ?? kindOf(el), box, text: textOf(el) }
        if (el instanceof HTMLAnchorElement || el instanceof HTMLAreaElement) candidate.href = el.href
        out.push(candidate)
      }
    }
    if (__TEST__) mark('visible')
  }
  return out
}

// Child frames on screen here, each of which will answer a hint request.
// Generous on purpose: a frame counted here that stays quiet only costs a
// short wait, while a frame that answers uncounted could end the wait early.
export function visibleFrameCount(roots: (Document | ShadowRoot)[], within: Box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }): number {
  let n = 0
  for (const root of roots) {
    for (const frame of root.querySelectorAll('iframe, frame')) {
      const r = frame.getBoundingClientRect()
      if (r.width > 0 && r.height > 0 && r.bottom > within.top && r.right > within.left && r.top < within.bottom && r.left < within.right) n++
    }
  }
  return n
}
