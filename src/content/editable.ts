// Is the focused element something the user types into? If so, keys belong to the page.

// Input types that take typed text. Checkbox, radio, button and range don't.
const textInputTypes = new Set([
  'text', 'search', 'email', 'url', 'tel', 'password', 'number',
  'date', 'datetime-local', 'month', 'time', 'week',
])

import { shadowRootOf } from './dom'

// Follows focus into shadow roots, closed ones included.
export function deepActiveElement(): Element | null {
  let el = document.activeElement
  for (let inner = el && shadowRootOf(el)?.activeElement; inner; inner = shadowRootOf(inner)?.activeElement) el = inner
  return el
}

export function isEditable(el: Element | null): boolean {
  if (el instanceof HTMLInputElement) return textInputTypes.has(el.type) && !el.readOnly && !el.disabled
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled
  if (el instanceof HTMLSelectElement) return !el.disabled
  return el instanceof HTMLElement && el.isContentEditable
}

export const focusIsEditable = (): boolean => isEditable(deepActiveElement())

export function blurFocus(): void {
  const el = deepActiveElement()
  if (el instanceof HTMLElement) el.blur()
}
