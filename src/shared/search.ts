// Typed or pasted text to the URL glint opens: the URL itself when it looks
// like one, otherwise a search. Whatever comes out passes openableUrl, so
// javascript:, data: and chrome: text becomes a search, never a navigation.
import { openableUrl } from './commands'

export const maxTextLength = 8192

// A host the way people type it: example.com, docs.example.com:8080/path,
// localhost:3000, 192.168.0.1. The last label must be letters, so "e.g" and
// "v1.2" stay searches.
const hostLike = /^(?<host>localhost|\d{1,3}(?:\.\d{1,3}){3}|(?:[\p{L}\p{N}-]+\.)+\p{L}{2,63})(?::\d{1,5})?(?:[/?#]\S*)?$/iu
const local = /^(localhost|\d{1,3}(?:\.\d{1,3}){3})$/i

export function searchFor(text: string, searchUrl: string): string {
  return searchUrl.split('%s').join(encodeURIComponent(text))
}

export type Target = { url: string; search: boolean }

export function toUrl(text: string, searchUrl: string): Target | null {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > maxTextLength) return null
  if (!/\s/.test(trimmed)) {
    const host = hostLike.exec(trimmed)?.groups?.host
    if (host) {
      const url = `${local.test(host) ? 'http' : 'https'}://${trimmed}`
      if (openableUrl(url)) return { url: new URL(url).href, search: false }
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && openableUrl(trimmed)) return { url: new URL(trimmed).href, search: false }
  }
  const url = searchFor(trimmed.replace(/\s+/g, ' '), searchUrl)
  return openableUrl(url) ? { url, search: true } : null
}

// How a URL reads in a result row: no https://, no trailing slash.
export const displayUrl = (url: string): string => url.replace(/^https:\/\//, '').replace(/^(?=[^/]*\/$)(.*)\/$/, '$1')
