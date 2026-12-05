// DOM helpers that see through shadow roots, closed ones included.
// chrome.dom.openOrClosedShadowRoot is a content-script-only API.

// Open roots come from the cheap property. Closed roots need the Chrome API,
// which costs ~12µs a call, so only custom elements (a "-" in the tag) ask.
// Built-in elements almost never carry closed roots.
export function shadowRootOf(el: Element): ShadowRoot | null {
  if (el.shadowRoot) return el.shadowRoot
  if (!el.localName.includes('-') || !(el instanceof HTMLElement)) return null
  try {
    return chrome.dom?.openOrClosedShadowRoot?.(el) ?? null
  } catch {
    // The extension reloaded under this page. Open roots still work above.
    return null
  }
}

export const composedParent = (el: Element): Element | null =>
  el.parentElement ?? ((el.getRootNode() as Partial<ShadowRoot>).host ?? null)

export function composedContains(ancestor: Element, node: Element): boolean {
  for (let n: Element | null = node; n; n = composedParent(n)) if (n === ancestor) return true
  return false
}

// The innermost element at a point, descending into shadow roots.
export function deepElementFromPoint(x: number, y: number): Element | null {
  let el = document.elementFromPoint(x, y)
  for (let depth = 0; el && depth < 32; depth++) {
    const inner = shadowRootOf(el)?.elementFromPoint(x, y)
    if (!inner || inner === el) break
    el = inner
  }
  return el
}

// Is a glyph (not just whitespace or padding) drawn at this point?
export function textAt(x: number, y: number): boolean {
  const range = document.caretRangeFromPoint?.(x, y)
  const node = range?.startContainer
  if (!range || !(node instanceof Text)) return false
  const probe = document.createRange()
  for (const offset of [range.startOffset - 1, range.startOffset]) {
    if (offset < 0 || offset >= node.length || !node.data[offset]!.trim()) continue
    probe.setStart(node, offset)
    probe.setEnd(node, offset + 1)
    const b = probe.getBoundingClientRect()
    if (x >= b.left - 1 && x <= b.right + 1 && y >= b.top && y <= b.bottom) return true
  }
  return false
}
