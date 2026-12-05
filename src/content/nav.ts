// ]] and [[ follow a page's Next and Previous links. gu and gU walk up the URL.
import { click } from './hints/act'
import type { Commands } from './modes'

export type NavDeps = { say: (text: string) => void }

// Checked in order. Words match whole words, arrows match at either end.
// Like Vimium, "older" means next: blogs page from new to old.
export const nextPatterns = ['next', 'more', 'older', '›', '»', '→', '≫', '>>', '>']
export const prevPatterns = ['previous', 'prev', 'newer', '‹', '«', '←', '≪', '<<', '<']

// Link text longer than this is a sentence, not a pager button.
const maxWords = 4

export function matchesPattern(text: string, pattern: string): boolean {
  const t = text.toLowerCase().replace(/\s+/g, ' ').trim()
  if (!t || t.split(' ').length > maxWords) return false
  if (/^[a-z]+$/.test(pattern)) return new RegExp(`(^|[^a-z])${pattern}([^a-z]|$)`).test(t)
  // Plain < and > show up in ordinary text, so they must stand apart: "Next >".
  if (/[<>]/.test(pattern)) return t === pattern || t.startsWith(`${pattern} `) || t.endsWith(` ${pattern}`)
  return t.startsWith(pattern) || t.endsWith(pattern)
}

// The URL count levels up, like Vimium: query and hash drop, then path segments.
// github.com/a/b/issues?q=x goes to github.com/a/b.
export function upUrl(href: string, count = 1): string | null {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  if (!['http:', 'https:', 'file:'].includes(url.protocol)) return null
  url.search = ''
  url.hash = ''
  const parts = url.pathname.split('/').filter(Boolean)
  url.pathname = `/${parts.slice(0, Math.max(0, parts.length - count)).join('/')}`
  return url.href === href ? null : url.href
}

export function rootUrl(href: string): string | null {
  try {
    const url = new URL(href)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    const root = `${url.origin}/`
    return root === href ? null : root
  } catch {
    return null
  }
}

const label = (el: Element): string =>
  (el instanceof HTMLInputElement ? el.value : (el as HTMLElement).innerText || '').trim()
  || el.getAttribute('aria-label') || el.getAttribute('title') || ''

// rel=next first, since the page says so. Then visible links and buttons by
// their words, shortest text first, so "Next" beats "Next steps for you".
export function findPager(dir: 'next' | 'prev'): HTMLElement | null {
  const rel = dir === 'next' ? 'next' : 'prev'
  const tagged = document.querySelector<HTMLElement>(`a[rel~="${rel}"][href], link[rel~="${rel}"][href]`)
  if (tagged) return tagged
  const patterns = dir === 'next' ? nextPatterns : prevPatterns
  const candidates = [...document.querySelectorAll<HTMLElement>(
    'a[href], button, [role="link"], [role="button"], input[type="submit"], input[type="button"]',
  )].filter((el) => el.checkVisibility({ visibilityProperty: true }))
  for (const pattern of patterns) {
    let best: HTMLElement | null = null
    let bestLength = Infinity
    for (const el of candidates) {
      const text = label(el)
      if (text.length < bestLength && matchesPattern(text, pattern)) {
        best = el
        bestLength = text.length
      }
    }
    if (best) return best
  }
  return null
}

function follow(dir: 'next' | 'prev', say: NavDeps['say']): void {
  const el = findPager(dir)
  if (!el) return say(dir === 'next' ? 'No next page link here' : 'No previous page link here')
  if (el instanceof HTMLLinkElement) {
    location.href = el.href
    return
  }
  el.scrollIntoView({ block: 'nearest' })
  const r = el.getBoundingClientRect()
  click(el, { left: r.left, top: r.top, right: r.right, bottom: r.bottom })
}

export function createNav(deps: NavDeps): { commands: Commands } {
  const go = (url: string | null): void => {
    if (url) location.href = url
  }
  return {
    commands: {
      nextPage: () => follow('next', deps.say),
      prevPage: () => follow('prev', deps.say),
      urlUp: (ctx) => go(upUrl(location.href, ctx.count)),
      urlRoot: () => go(rootUrl(location.href)),
    },
  }
}
