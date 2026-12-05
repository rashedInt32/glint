// Ranking for the omnibar and tab search. Every word of the query must be
// found in the title or the URL. A word found as written beats one found as
// scattered letters, and a match at a word start beats one in the middle.

export type Range = [start: number, end: number]
export type Match = { score: number; title: Range[]; url: Range[] }

const boundary = (text: string, i: number): boolean => i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1]!)

// The letters of `word` in order inside `text`, like "gml" in "gmail".
function scattered(word: string, text: string): Range[] | null {
  const ranges: Range[] = []
  let from = 0
  for (const ch of word) {
    const i = text.indexOf(ch, from)
    if (i < 0) return null
    const last = ranges[ranges.length - 1]
    if (last && last[1] === i) last[1] = i + 1
    else ranges.push([i, i + 1])
    from = i + 1
  }
  return ranges
}

export function match(query: string, title: string, url: string): Match | null {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const result: Match = { score: 0, title: [], url: [] }
  if (words.length === 0) return result
  const t = title.toLowerCase()
  const u = url.toLowerCase()
  for (const word of words) {
    const ti = t.indexOf(word)
    const ui = u.indexOf(word)
    if (ti >= 0) {
      result.title.push([ti, ti + word.length])
      result.score += boundary(t, ti) ? 4 : 2
    }
    if (ui >= 0) {
      result.url.push([ui, ui + word.length])
      result.score += boundary(u, ui) ? 2 : 1
    }
    if (ti >= 0 || ui >= 0) continue
    // Scattered letters only count in the title, where they read as initials.
    const loose = word.length > 1 ? scattered(word, t) : null
    if (!loose) return null
    result.title.push(...loose)
    result.score += 0.5
  }
  // Among equals, shorter titles are the closer match.
  result.score += 1 / (1 + t.length / 40)
  return result
}

// Highest score first. Equal scores keep their input order, usually recency.
export function rank<T>(items: readonly T[], query: string, fields: (item: T) => [title: string, url: string]): (T & { match: Match })[] {
  const scored: (T & { match: Match })[] = []
  for (const item of items) {
    const found = match(query, ...fields(item))
    if (found) scored.push({ ...item, match: found })
  }
  return scored.sort((a, b) => b.match.score - a.match.score)
}

// Overlapping or touching ranges, merged and sorted, for drawing highlights.
export function merge(ranges: readonly Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0])
  const out: Range[] = []
  for (const [start, end] of sorted) {
    const last = out[out.length - 1]
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else out.push([start, end])
  }
  return out
}
