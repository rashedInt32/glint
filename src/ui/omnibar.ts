// The omnibar iframe: o, O, b, B, T, and the one-time clipboard grant for p and P.
// It runs at the extension's origin, inside the page's viewport but out of the
// page's reach. See src/shared/omnibar.ts for the threat model.
import { openableUrl } from '../shared/commands'
import { merge, rank, type Match, type Range } from '../shared/fuzzy'
import {
  clipboardPermissions, needs, parseFrameHash, suggestionPermissions,
  type FrameMessage, type OmnibarMode, type Permission,
} from '../shared/omnibar'
import { granted, request } from '../shared/permissions'
import { displayUrl, toUrl } from '../shared/search'
import { loadSettings } from '../shared/settings'
import { prism } from '../shared/theme'

type Kind = 'open' | 'search' | 'tab' | 'history' | 'bookmark' | 'allow' | 'empty'
type Row = {
  kind: Kind
  title: string
  url: string
  match?: Match
  tabId?: number
  windowId?: number
  permissions?: Permission[]
}

const maxRows = 10

const box = document.querySelector<HTMLDivElement>('.box')!
const input = document.getElementById('query') as HTMLInputElement
const list = document.getElementById('rows') as HTMLUListElement
const note = document.getElementById('note') as HTMLParagraphElement
const keys = document.getElementById('keys') as HTMLParagraphElement

const config = parseFrameHash(location.hash)
// This iframe's own tab. Asked for at once, so a fast Esc still has somewhere to go.
const current = config ? chrome.tabs.getCurrent() : Promise.resolve(undefined)

let self: chrome.tabs.Tab | undefined
let searchUrl = ''
let ready = false // the mode's own permission, or history and bookmarks for o
let openTabs: chrome.tabs.Tab[] = []
let rows: Row[] = []
let selected = 0
let seq = 0
// While Chrome's permission dialog is up the iframe loses focus. That blur
// must not close the omnibar.
let asking = false
let closing = false

const newTabMode = (mode: OmnibarMode): boolean => mode.endsWith('NewTab')

const placeholders: Record<OmnibarMode, string> = {
  url: 'Type a URL, or words to search',
  urlNewTab: 'Type a URL, or words to search. Opens in a new tab',
  bookmark: 'Search bookmarks',
  bookmarkNewTab: 'Search bookmarks. Opens in a new tab',
  tabs: 'Search open tabs',
  clipboard: '',
  clipboardNewTab: '',
}

const kindLabels: Record<Kind, string> = {
  open: 'Open', search: 'Search', tab: 'Tab', history: 'History', bookmark: 'Bookmark', allow: 'Allow', empty: '',
}

async function send(action: FrameMessage['action']): Promise<void> {
  const tab = await current
  if (!config || tab?.id === undefined) return
  const message: FrameMessage = { type: 'glint:omnibar', nonce: config.nonce, action }
  await chrome.tabs.sendMessage(tab.id, message).catch(() => {})
}

function close(): void {
  if (closing) return
  closing = true
  void send('close')
}

// Text with the matched parts in <mark>. Built from text nodes, never HTML:
// titles come from any web page.
function marked(text: string, ranges: readonly Range[] = []): DocumentFragment {
  const out = document.createDocumentFragment()
  let at = 0
  for (const [start, end] of merge(ranges)) {
    if (start > at) out.append(text.slice(at, start))
    const mark = document.createElement('mark')
    mark.textContent = text.slice(start, end)
    out.append(mark)
    at = end
  }
  out.append(text.slice(at))
  return out
}

function paint(): void {
  list.replaceChildren(
    ...rows.map((row, i) => {
      const li = document.createElement('li')
      li.className = `row ${row.kind}`
      li.setAttribute('role', row.kind === 'empty' ? 'presentation' : 'option')
      if (row.kind !== 'empty') li.setAttribute('aria-selected', String(i === selected))
      const kind = document.createElement('span')
      kind.className = 'kind'
      kind.textContent = kindLabels[row.kind]
      const text = document.createElement('span')
      text.className = 'text'
      if (row.title) {
        const title = document.createElement('span')
        title.className = 'title'
        title.append(marked(row.title, row.match?.title))
        text.append(title)
      }
      if (row.kind !== 'open') {
        const url = document.createElement('span')
        url.className = 'url'
        if (row.kind === 'allow' || row.kind === 'empty') url.textContent = row.url
        else url.append(marked(displayUrl(row.url), shifted(row.url, row.match?.url)))
        text.append(url)
      }
      if (row.kind === 'empty') li.append(text)
      else li.append(kind, text)
      li.addEventListener('mousemove', () => select(i))
      li.addEventListener('mousedown', (e) => {
        e.preventDefault()
        if (row.kind !== 'empty') choose(row, e.shiftKey)
      })
      return li
    }),
  )
  list.children[selected]?.scrollIntoView({ block: 'nearest' })
  if (__TEST__) document.documentElement.dataset.rows = JSON.stringify(rows.map((r) => [r.kind, r.title, r.url]))
}

// Match ranges are found on the full URL, but rows show it without https://.
function shifted(url: string, ranges: readonly Range[] = []): Range[] {
  const cut = url.startsWith('https://') ? 'https://'.length : 0
  const length = displayUrl(url).length
  return ranges.flatMap(([s, e]): Range[] => {
    const start = Math.max(0, s - cut)
    const end = Math.min(length, e - cut)
    return end > start ? [[start, end]] : []
  })
}

function select(i: number): void {
  if (i === selected || rows[i]?.kind === 'empty') return
  selected = i
  for (const [j, li] of [...list.children].entries()) {
    if (li.getAttribute('role') === 'option') li.setAttribute('aria-selected', String(j === selected))
  }
}

function move(by: number): void {
  const choosable = rows.filter((r) => r.kind !== 'empty').length
  if (choosable === 0) return
  select((selected + by + choosable) % choosable)
}

function allowRow(permissions: Permission[]): Row {
  const what: Record<string, [string, string]> = {
    tabs: ['Allow glint to read tab titles and URLs', 'Tab search needs it. Press Enter, then Chrome asks once.'],
    bookmarks: ['Allow glint to read your bookmarks', 'Bookmark search needs it. Press Enter, then Chrome asks once.'],
    history: ['Show history and bookmarks here', 'Press Enter on this row, then Chrome asks once.'],
    clipboardRead: ['Allow glint to read the clipboard', 'p and P need it to open the URL you copied. Press Enter, then Chrome asks once.'],
  }
  const [title, url] = what[permissions[0]!] ?? ['Allow', '']
  return { kind: 'allow', title, url, permissions }
}

const asRow = (kind: 'history' | 'bookmark', item: { title?: string; url?: string }): Row | null =>
  item.url && openableUrl(item.url) ? { kind, title: item.title || displayUrl(item.url), url: item.url } : null

async function suggestions(query: string): Promise<Row[]> {
  const q = query.trim()
  const [history, bookmarks] = await Promise.all([
    chrome.history.search({ text: q, maxResults: q ? 50 : maxRows, startTime: 0 }),
    q ? chrome.bookmarks.search(q) : Promise.resolve([]),
  ])
  // A bookmarked page shows once, as a bookmark.
  const seen = new Set<string>()
  const found: Row[] = []
  for (const row of [...bookmarks.map((b) => asRow('bookmark', b)), ...history.map((h) => asRow('history', h))]) {
    if (!row || seen.has(row.url)) continue
    seen.add(row.url)
    found.push(row)
  }
  return q ? rank(found, q, (r) => [r.title, r.url]) : found
}

async function bookmarkRows(query: string): Promise<Row[]> {
  const q = query.trim()
  const items = q ? await chrome.bookmarks.search(q) : await chrome.bookmarks.getRecent(maxRows)
  const found = items.flatMap((b) => asRow('bookmark', b) ?? [])
  return q ? rank(found, q, (r) => [r.title, r.url]) : found
}

function tabRows(query: string): Row[] {
  const found = openTabs
    .flatMap((t): Row[] =>
      t.id === undefined || t.id === self?.id ? [] : [{ kind: 'tab', title: t.title ?? '', url: t.url ?? '', tabId: t.id, windowId: t.windowId }])
  return query.trim() ? rank(found, query, (r) => [r.title, r.url]) : found
}

async function rowsFor(mode: OmnibarMode, query: string): Promise<Row[]> {
  switch (mode) {
    case 'url':
    case 'urlNewTab': {
      const typed = toUrl(query, searchUrl)
      const first: Row[] = typed
        ? [{ kind: typed.search ? 'search' : 'open', title: typed.search ? query.trim() : displayUrl(typed.url), url: typed.url }]
        : []
      if (!ready) return [...first, allowRow(suggestionPermissions)]
      return [...first, ...(await suggestions(query))]
    }
    case 'bookmark':
    case 'bookmarkNewTab':
      return ready ? bookmarkRows(query) : [allowRow(needs[mode])]
    case 'tabs':
      return ready ? tabRows(query) : [allowRow(needs.tabs)]
    case 'clipboard':
    case 'clipboardNewTab':
      return [allowRow(clipboardPermissions)]
  }
}

async function update(): Promise<void> {
  if (!config) return
  const mine = ++seq
  const next = await rowsFor(config.mode, input.value).catch((): Row[] => [])
  if (mine !== seq) return
  rows = next.slice(0, maxRows)
  if (rows.length === 0) rows = [{ kind: 'empty', title: '', url: input.value.trim() ? 'No matches' : 'Nothing here yet' }]
  selected = 0
  paint()
}

async function load(): Promise<void> {
  if (!config) return
  const mode = config.mode
  ready = await granted(mode === 'url' || mode === 'urlNewTab' ? suggestionPermissions : needs[mode])
  if (mode === 'tabs' && ready) {
    openTabs = (await chrome.tabs.query({})).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
  }
}

async function open(url: string, newTab: boolean): Promise<void> {
  if (!openableUrl(url) || self?.id === undefined) return
  if (newTab) {
    await chrome.tabs.create({ url, windowId: self.windowId, index: self.index + 1, openerTabId: self.id })
    close()
  } else {
    closing = true
    // The page navigates away, taking this iframe with it.
    await chrome.tabs.update(self.id, { url })
  }
}

async function choose(row: Row, flip: boolean): Promise<void> {
  if (!config || row.kind === 'empty') return
  if (row.kind === 'allow') {
    asking = true
    const ok = await request(row.permissions ?? [])
    asking = false
    input.focus()
    if (!ok) {
      showNote('Not allowed. You can allow it any time on glint’s settings page.')
      return
    }
    if (config.mode === 'clipboard' || config.mode === 'clipboardNewTab') {
      closing = true
      void send('retry')
      return
    }
    showNote('')
    await load()
    await update()
    return
  }
  if (row.kind === 'tab') {
    if (row.tabId === undefined || row.windowId === undefined) return
    await chrome.tabs.update(row.tabId, { active: true })
    await chrome.windows.update(row.windowId, { focused: true })
    close()
    return
  }
  await open(row.url, newTabMode(config.mode) !== flip)
}

function showNote(text: string): void {
  note.textContent = text
  note.hidden = !text
}

function paintKeys(mode: OmnibarMode): void {
  const parts: [string, string][] =
    mode === 'tabs' ? [['Enter', 'switch'], ['Tab', 'next'], ['Esc', 'close']]
    : mode.startsWith('clipboard') ? [['Enter', 'allow'], ['Esc', 'close']]
    : [['Enter', newTabMode(mode) ? 'new tab' : 'open'], ['Shift+Enter', newTabMode(mode) ? 'this tab' : 'new tab'], ['Tab', 'next'], ['Esc', 'close']]
  keys.replaceChildren(
    ...parts.flatMap(([key, what], i) => {
      const kbd = document.createElement('kbd')
      kbd.textContent = key
      return [...(i ? ['   '] : []), kbd, ` ${what}`]
    }),
  )
}

function onKey(e: KeyboardEvent): void {
  if (e.isComposing) return
  const ctrl = e.ctrlKey && !e.metaKey && !e.altKey
  let handled = true
  if (e.key === 'Escape') close()
  else if (e.key === 'Enter') {
    const row = rows[selected]
    if (row) void choose(row, e.shiftKey)
  } else if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey) || (ctrl && e.key === 'n')) move(1)
  else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) || (ctrl && e.key === 'p')) move(-1)
  else handled = false
  if (handled) {
    e.preventDefault()
    e.stopPropagation()
  }
}

async function start(): Promise<void> {
  // Opened by anything other than glint's content script: show nothing, do nothing.
  if (!config) return
  for (const [name, value] of Object.entries(prism[config.scheme])) document.documentElement.style.setProperty(`--${name}`, value)
  input.placeholder = placeholders[config.mode]
  input.hidden = config.mode === 'clipboard' || config.mode === 'clipboardNewTab'
  paintKeys(config.mode)
  box.hidden = false
  input.focus()
  addEventListener('focus', () => input.focus())
  // Focus bounces out and straight back while the frame loads. Only a blur
  // that lasts means the user left, by clicking the page or switching tabs.
  addEventListener('blur', () => {
    setTimeout(() => {
      if (!asking && !document.hasFocus()) close()
    }, 50)
  })
  // A click outside the box closes, like clicking the page would.
  document.addEventListener('mousedown', (e) => {
    if (!box.contains(e.target as Node)) close()
  })
  document.addEventListener('keydown', onKey, true)
  input.addEventListener('input', () => void update())
  const [tab, settings] = await Promise.all([current, loadSettings(), load()])
  self = tab
  searchUrl = settings.searchUrl
  await update()
  if (__TEST__) document.documentElement.dataset.ready = '1'
}

void start()
