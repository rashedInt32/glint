// Plain data shared by the hint pipeline. Pure modules (merge, labels, place)
// only ever see these shapes, so they unit test without a browser.

export type Box = { left: number; top: number; right: number; bottom: number }

// Ordered by how sure we are it's a real control. Merge keeps the surer one.
export type Kind = 'link' | 'button' | 'input' | 'role' | 'handler' | 'pointer'

export type Candidate = {
  el: Element
  kind: Kind
  box: Box // first visible client rect, clipped to the viewport
  href?: string // absolute URL, links only
  text: string // lowercased, for Shift-filtering
}

export const width = (b: Box): number => b.right - b.left
export const height = (b: Box): number => b.bottom - b.top
export const area = (b: Box): number => Math.max(0, width(b)) * Math.max(0, height(b))

export const intersects = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

export function iou(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  const overlap = w * h
  return overlap / (area(a) + area(b) - overlap || 1)
}
