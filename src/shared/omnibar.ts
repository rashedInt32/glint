// What the content script and the omnibar iframe agree on.
//
// Threat model, briefly:
// - The page is hostile. Tab titles, history, bookmarks and clipboard text
//   never enter its DOM. They only exist in the extension-origin iframe, the
//   offscreen document and the service worker. Cross-origin, the page can't
//   read the iframe.
// - The iframe URL is the per-session dynamic one (use_dynamic_url), so a page
//   can't frame the omnibar itself to clickjack it. It sits in a closed shadow
//   root, so it isn't in window.frames either. If anything still navigates it,
//   the content script sees a second load and closes it.
// - The iframe talks to the content script with chrome.tabs.sendMessage, which
//   only glint's own contexts can call. Every message carries the session's
//   random nonce and is parsed to an exact shape. No window.postMessage.
// - Every URL opened passes openableUrl, so no javascript: or data: URLs.
// - Each mode asks for only the optional permission it needs, the first time,
//   under the user's own keypress.

export const omnibarModes = [
  'url', 'urlNewTab', 'bookmark', 'bookmarkNewTab', 'tabs', 'clipboard', 'clipboardNewTab',
] as const
export type OmnibarMode = (typeof omnibarModes)[number]

export type Scheme = 'dark' | 'light'

export type Permission = 'tabs' | 'history' | 'bookmarks' | 'clipboardRead' | 'offscreen'

// What each mode can't work without. o works with none: it still opens typed
// URLs and searches, and offers history and bookmarks as an extra.
export const needs: Record<OmnibarMode, Permission[]> = {
  url: [],
  urlNewTab: [],
  bookmark: ['bookmarks'],
  bookmarkNewTab: ['bookmarks'],
  tabs: ['tabs'],
  clipboard: ['clipboardRead', 'offscreen'],
  clipboardNewTab: ['clipboardRead', 'offscreen'],
}

export const suggestionPermissions: Permission[] = ['history', 'bookmarks']
export const clipboardPermissions: Permission[] = ['clipboardRead', 'offscreen']

export type FrameConfig = { nonce: string; mode: OmnibarMode; scheme: Scheme }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const isMode = (v: unknown): v is OmnibarMode => typeof v === 'string' && (omnibarModes as readonly string[]).includes(v)

// The iframe's URL fragment. Only glint's content script sets it.
export const frameHash = ({ nonce, mode, scheme }: FrameConfig): string => `#${nonce}.${mode}.${scheme}`

export function parseFrameHash(hash: string): FrameConfig | null {
  const [nonce, mode, scheme, ...rest] = hash.replace(/^#/, '').split('.')
  if (rest.length || !nonce || !uuid.test(nonce) || !isMode(mode) || (scheme !== 'dark' && scheme !== 'light')) return null
  return { nonce, mode, scheme }
}

// iframe to content script. close: the omnibar is done. retry: permission was
// just granted, so the content script runs the clipboard command again.
export type FrameMessage = { type: 'glint:omnibar'; nonce: string; action: 'close' | 'retry' }

export function parseFrameMessage(raw: unknown): FrameMessage | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const m = raw as Record<string, unknown>
  if (
    Object.keys(m).length === 3 && m.type === 'glint:omnibar'
    && typeof m.nonce === 'string' && uuid.test(m.nonce)
    && (m.action === 'close' || m.action === 'retry')
  ) {
    return { type: 'glint:omnibar', nonce: m.nonce, action: m.action }
  }
  return null
}
