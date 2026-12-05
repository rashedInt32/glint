// Hint labels. Prefix-free, never longer than the count needs, best letters first.
import { area, type Candidate, type Kind } from './types'

// Starts with every single letter. While there aren't enough labels, the worst
// shortest label becomes a prefix for a full row of longer ones. So singles keep
// the earliest (easiest) letters, and length grows only when it has to.
export function labelSet(count: number, chars: string): string[] {
  const alphabet = Array.from(chars)
  if (count <= 0 || alphabet.length < 2) return []
  const labels = [...alphabet]
  while (labels.length < count) {
    const shortest = labels[0]!.length
    let last = 0
    while (last + 1 < labels.length && labels[last + 1]!.length === shortest) last++
    const [prefix] = labels.splice(last, 1)
    labels.push(...alphabet.map((c) => prefix + c))
  }
  return labels.slice(0, count)
}

const kindWeight: Record<Kind, number> = { link: 1, button: 1, input: 1, role: 0.9, handler: 0.7, pointer: 0.6 }

// Bigger and surer targets weigh more, capped so one huge card can't outrank
// every button. Ties keep reading order: top to bottom, then left to right.
export const weight = (c: Pick<Candidate, 'kind' | 'box'>): number => kindWeight[c.kind] * Math.min(area(c.box), 12_000)

export function byWeight<T extends Pick<Candidate, 'kind' | 'box'>>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => weight(b) - weight(a) || a.box.top - b.box.top || a.box.left - b.box.left)
}
