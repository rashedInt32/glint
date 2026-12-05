// Merge candidates that are really one control, so each gets one hint.
import { composedContains } from '../dom'
import { area, iou, type Box, type Candidate, type Kind } from './types'

const surety: Record<Kind, number> = { link: 5, button: 5, input: 5, role: 4, handler: 3, pointer: 2 }

// Links worth merging by URL. javascript: links and bare "#" links on this page
// are buttons in disguise: same href, different behavior.
export function mergeKey(href: string | undefined, pageUrl: string): string | undefined {
  if (!href || !/^(https?|file):/i.test(href)) return undefined
  const page = pageUrl.replace(/#.*$/, '')
  if (href === page || href === `${page}#`) return undefined
  return href
}

// Same-URL links count as one thing when they sit on the same line within
// 60px (avatar, name, handle), or stack with almost no gap (name over title).
// Two posts by one author are never that close, even with tall avatars.
export function near(a: Box, b: Box): boolean {
  const sameLine = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0
  const sameColumn = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0
  const across = Math.max(0, a.left - b.right, b.left - a.right)
  const down = Math.max(0, a.top - b.bottom, b.top - a.bottom)
  return (sameLine && across <= 60) || (sameColumn && down <= 12)
}

// Groups links that chain together through near neighbors.
function clusters(group: Candidate[]): Candidate[][] {
  const out: Candidate[][] = []
  const left = new Set(group)
  for (const seed of group) {
    if (!left.has(seed)) continue
    left.delete(seed)
    const cluster = [seed]
    for (let i = 0; i < cluster.length; i++) {
      for (const other of left) {
        if (!near(cluster[i]!.box, other.box)) continue
        left.delete(other)
        cluster.push(other)
      }
    }
    out.push(cluster)
  }
  return out
}

export type MergeOptions = {
  pageUrl: string
  // Injected so unit tests can fake DOM ancestry.
  contains?: (outer: Candidate, inner: Candidate) => boolean
}

export function mergeCandidates(candidates: readonly Candidate[], options: MergeOptions): Candidate[] {
  const contains = options.contains ?? ((a, b) => composedContains(a.el, b.el))

  // 1. Same URL and close together: keep the biggest. A tweet's avatar, name
  //    and handle become one hint, but the same author's next tweet keeps its own.
  const byUrl = new Map<string, Candidate[]>()
  const unique: Candidate[] = []
  for (const c of candidates) {
    const key = mergeKey(c.href, options.pageUrl)
    if (!key) unique.push(c)
    else byUrl.set(key, [...(byUrl.get(key) ?? []), c])
  }
  for (const group of byUrl.values()) {
    for (const cluster of clusters(group)) unique.push(cluster.reduce((a, b) => (area(b.box) > area(a.box) ? b : a)))
  }

  // 2. Nested and nearly the same box: one control drawn twice. Keep the surer
  //    kind, and the outer one on a tie.
  const dropped = new Set<Candidate>()
  for (const a of unique) {
    for (const b of unique) {
      // Box overlap first: it's cheap, the ancestry walk isn't.
      if (a === b || dropped.has(a) || dropped.has(b) || iou(a.box, b.box) < 0.8 || !contains(a, b)) continue
      dropped.add(surety[b.kind] > surety[a.kind] ? a : b)
    }
  }
  const keep = new Set(unique)
  return candidates.filter((c) => keep.has(c) && !dropped.has(c))
}
