// What happens when a hint is chosen.
import { openableUrl, type Message } from '../../shared/commands'
import { isEditable } from '../editable'
import type { Box, Candidate } from './types'

export type HintAction = 'click' | 'newTab' | 'newTabActive' | 'copy' | 'hover'

// Vimium's modifiers in hint mode: Shift flips between this tab and a new
// background tab, Ctrl opens a new foreground tab. Copy and hover ignore both.
export function effectiveAction(base: HintAction, held: { shift: boolean; ctrl: boolean }): HintAction {
  if (base === 'copy' || base === 'hover') return base
  if (held.ctrl) return 'newTabActive'
  if (held.shift) return base === 'click' ? 'newTab' : 'click'
  return base
}

export type ActDeps = {
  send: (message: Message) => void
  copy: (text: string) => void
}

const isMac = /Mac/.test(navigator.platform)

export function linkUrl(el: Element): string | undefined {
  return el instanceof HTMLAnchorElement || el instanceof HTMLAreaElement ? el.href : undefined
}

const isScriptLink = (el: Element): el is HTMLAnchorElement =>
  el instanceof HTMLAnchorElement && el.protocol === 'javascript:'

// Chrome won't run a javascript: URL started from an extension's world, so the
// page-world script (src/main) clicks it for us.
const clickInPage = (el: HTMLAnchorElement): boolean =>
  el.dispatchEvent(new CustomEvent('glint:click', { bubbles: true, composed: true }))

const center = (box: Box) => ({ clientX: (box.left + box.right) / 2, clientY: (box.top + box.bottom) / 2 })

// What's hovered now, so the next hover can leave it first, like a real mouse.
let hovered: Element | null = null

// The events a mouse moving onto an element fires. Opens menus built in
// script. CSS :hover can't be faked, so pure-CSS hover menus stay shut.
export function hover(el: Element, box: Box): void {
  unhover()
  const base = { bubbles: true, cancelable: true, composed: true, view: window, ...center(box) }
  const pointer = { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true }
  el.dispatchEvent(new PointerEvent('pointerover', pointer))
  el.dispatchEvent(new PointerEvent('pointerenter', { ...pointer, bubbles: false }))
  el.dispatchEvent(new MouseEvent('mouseover', base))
  el.dispatchEvent(new MouseEvent('mouseenter', { ...base, bubbles: false }))
  el.dispatchEvent(new PointerEvent('pointermove', pointer))
  el.dispatchEvent(new MouseEvent('mousemove', base))
  hovered = el
}

export function unhover(): void {
  const el = hovered
  hovered = null
  if (!el?.isConnected) return
  const base = { bubbles: true, cancelable: true, composed: true, view: window }
  const pointer = { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true }
  el.dispatchEvent(new PointerEvent('pointerout', pointer))
  el.dispatchEvent(new PointerEvent('pointerleave', { ...pointer, bubbles: false }))
  el.dispatchEvent(new MouseEvent('mouseout', base))
  el.dispatchEvent(new MouseEvent('mouseleave', { ...base, bubbles: false }))
}

// The events a real click fires, in order, at the center of the visible box.
export function click(el: Element, box: Box, modifiers: { meta?: boolean; ctrl?: boolean; shift?: boolean } = {}): void {
  const clientX = (box.left + box.right) / 2
  const clientY = (box.top + box.bottom) / 2
  const base = {
    bubbles: true, cancelable: true, composed: true, view: window, clientX, clientY,
    button: 0, detail: 1, metaKey: !!modifiers.meta, ctrlKey: !!modifiers.ctrl, shiftKey: !!modifiers.shift,
  }
  const pointer = { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true }
  el.dispatchEvent(new PointerEvent('pointerover', pointer))
  el.dispatchEvent(new PointerEvent('pointerenter', { ...pointer, bubbles: false }))
  el.dispatchEvent(new MouseEvent('mouseover', base))
  el.dispatchEvent(new MouseEvent('mouseenter', { ...base, bubbles: false }))
  el.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }))
  el.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }))
  el.dispatchEvent(new PointerEvent('pointerup', pointer))
  el.dispatchEvent(new MouseEvent('mouseup', base))
  el.dispatchEvent(new MouseEvent('click', base))
}

// Focus a text field with the caret at the end, like clicking after the text.
function focusField(el: HTMLElement): void {
  el.focus()
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    try {
      el.setSelectionRange(el.value.length, el.value.length)
    } catch {
      // email and number inputs have no selection API. Focus is enough.
    }
  } else if (el.isContentEditable) {
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    getSelection()?.removeAllRanges()
    getSelection()?.addRange(range)
  }
}

export function act(target: Candidate, action: HintAction, deps: ActDeps): void {
  const { el, box } = target
  const url = linkUrl(el)
  if (action === 'hover') {
    hover(el, box)
    return
  }
  if (action === 'copy') {
    if (url) deps.copy(url)
    return
  }
  // javascript: links only mean something in their own page, for f and F alike.
  if (isScriptLink(el)) {
    clickInPage(el)
    return
  }
  if (action === 'newTab' || action === 'newTabActive') {
    const active = action === 'newTabActive'
    if (url && openableUrl(url)) {
      deps.send({ type: 'open', url, active })
      return
    }
    // Not a plain link: a modifier click, which most apps treat as "new tab".
    // Adding Shift asks for it in front, like a real Cmd+Shift click.
    click(el, box, isMac ? { meta: true, shift: active } : { ctrl: true, shift: active })
    return
  }
  if (el instanceof HTMLSelectElement) {
    el.focus()
    try {
      el.showPicker()
    } catch {
      // showPicker needs user activation. Focus alone still lets arrows work.
    }
    return
  }
  if (el instanceof HTMLElement && isEditable(el)) {
    focusField(el)
    return
  }
  click(el, box)
}
