// Where each hint goes, in order of preference:
//   left    left of the target, over empty space
//   above   above the target, over empty space
//   beside  left of the target anyway, over neighboring text. A link inside a
//           sentence keeps its own first letter readable; the word before it
//           gets covered instead.
//   over    above the target anyway, over the line above. For links in a
//           comma list, where the previous link blocks "beside".
//   inside  the target's top-left corner, when nothing else fits
// The fallbacks still never cover another target.
// "Free" is decided by an injected check, so this file stays pure: the DOM
// version looks for glyphs and other content.
import { intersects, type Box } from './types'

export type Slot = 'left' | 'above' | 'beside' | 'over' | 'inside'
export type Size = { width: number; height: number }
export type Placed = Box & { slot: Slot }
export type Viewport = { width: number; height: number }

const gap = 2

export function slotRect(slot: Slot, target: Box, size: Size): Box {
  // Center on the first line, not the middle of a tall card.
  const lineTop = target.top + Math.max(0, (Math.min(target.bottom - target.top, 24) - size.height) / 2)
  const at = (left: number, top: number): Box => ({ left, top, right: left + size.width, bottom: top + size.height })
  switch (slot) {
    case 'left':
    case 'beside': return at(target.left - size.width - gap, lineTop)
    case 'above':
    case 'over': return at(target.left, target.top - size.height - 1)
    case 'inside': return at(target.left, target.top)
  }
}

const inside = (r: Box, vp: Viewport): boolean => r.left >= 0 && r.top >= 0 && r.right <= vp.width && r.bottom <= vp.height

const encloses = (outer: Box, inner: Box): boolean =>
  outer.left <= inner.left && outer.top <= inner.top && outer.right >= inner.right && outer.bottom >= inner.bottom

export function place(
  targets: readonly Box[],
  sizes: readonly Size[],
  viewport: Viewport,
  isFree: (rect: Box, index: number, slot: Slot) => boolean,
): Placed[] {
  const placed = targets.map((target, i): Placed => {
    // Never cover another target, except a card that encloses this one: its
    // background isn't a control. Only left and above also need free space.
    const fits = (rect: Box): boolean =>
      inside(rect, viewport) &&
      !targets.some((other, j) => j !== i && !encloses(other, target) && intersects(rect, other))
    for (const slot of ['left', 'above'] as const) {
      const rect = slotRect(slot, target, sizes[i]!)
      if (fits(rect) && isFree(rect, i, slot)) return { ...rect, slot }
    }
    for (const slot of ['beside', 'over'] as const) {
      const rect = slotRect(slot, target, sizes[i]!)
      if (fits(rect)) return { ...rect, slot }
    }
    return { ...clamp(slotRect('inside', target, sizes[i]!), viewport), slot: 'inside' }
  })
  return separate(placed, viewport)
}

function clamp(r: Box, vp: Viewport): Box {
  const dx = Math.max(0, -r.left) - Math.max(0, r.right - vp.width)
  const dy = Math.max(0, -r.top) - Math.max(0, r.bottom - vp.height)
  return { left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy }
}

// Nudge overlapping hints apart: right if there's room, else down. A few passes
// settle almost every layout; anything left over still reads, just overlapped.
function separate(hints: Placed[], vp: Viewport): Placed[] {
  const out = hints.map((h) => ({ ...h }))
  const order = out.map((_, i) => i).sort((a, b) => out[a]!.top - out[b]!.top || out[a]!.left - out[b]!.left)
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (let x = 0; x < order.length; x++) {
      for (let y = 0; y < x; y++) {
        const a = out[order[y]!]!
        const b = out[order[x]!]!
        if (!intersects(a, b)) continue
        const w = b.right - b.left
        const h = b.bottom - b.top
        if (a.right + 1 + w <= vp.width) {
          b.left = a.right + 1
          b.right = b.left + w
        } else {
          b.top = a.bottom + 1
          b.bottom = b.top + h
        }
        moved = true
      }
    }
    if (!moved) break
  }
  return out
}
