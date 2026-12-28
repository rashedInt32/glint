// Every command glint can run, and the default keys. Defaults match Vimium's.
import type { FrameMessage } from './frames'

export const commandIds = [
  'scrollDown',
  'scrollUp',
  'scrollLeft',
  'scrollRight',
  'halfPageDown',
  'halfPageUp',
  'scrollTop',
  'scrollBottom',
  'back',
  'forward',
  'nextPage',
  'prevPage',
  'urlUp',
  'urlRoot',
  'prevTab',
  'nextTab',
  'firstTab',
  'lastTab',
  'lastUsedTab',
  'moveTabLeft',
  'moveTabRight',
  'togglePin',
  'toggleMute',
  'moveTabToWindow',
  'closeTab',
  'restoreTab',
  'newTab',
  'duplicateTab',
  'reload',
  'copyUrl',
  'focusInput',
  'insertMode',
  'hintClick',
  'hintNewTab',
  'hintMulti',
  'hintHover',
  'hintCopy',
  'setMark',
  'jumpMark',
  'find',
  'findNext',
  'findPrev',
  'visualMode',
  'visualLine',
  'visualJump',
  'visualBlock',
  'tabSearch',
  'openUrl',
  'openUrlNewTab',
  'openBookmark',
  'openBookmarkNewTab',
  'openClipboard',
  'openClipboardNewTab',
  'help',
] as const

export type CommandId = (typeof commandIds)[number]

// Plain-English names, grouped, for the help overlay and the options page.
export const commandGroups: readonly (readonly [string, readonly (readonly [CommandId, string])[]])[] = [
  ['Scroll', [
    ['scrollDown', 'Scroll down'], ['scrollUp', 'Scroll up'], ['scrollLeft', 'Scroll left'], ['scrollRight', 'Scroll right'],
    ['halfPageDown', 'Half page down'], ['halfPageUp', 'Half page up'], ['scrollTop', 'Top of page'], ['scrollBottom', 'Bottom of page'],
    ['setMark', 'Save this scroll spot under a letter'], ['jumpMark', 'Jump to a saved spot. ` again jumps back'],
  ]],
  ['Hints', [
    ['hintClick', 'Click or focus'], ['hintNewTab', 'Open in a new background tab'], ['hintMulti', 'Open several links, Esc to stop'],
    ['hintHover', 'Hover, for menus that open on hover'], ['hintCopy', 'Copy link URL'],
  ]],
  ['Find and select', [
    ['find', 'Find text on the page'], ['findNext', 'Next match'], ['findPrev', 'Previous match'],
    ['visualMode', 'Show a cursor, then select text from it'], ['visualLine', 'The same, selecting whole lines'],
    ['visualJump', 'Jump the cursor to text on screen'], ['visualBlock', 'Select a paragraph or code block by label'],
  ]],
  ['Open', [
    ['openUrl', 'Open a URL, bookmark or history page'], ['openUrlNewTab', 'Same, in a new tab'],
    ['openBookmark', 'Open a bookmark'], ['openBookmarkNewTab', 'Open a bookmark in a new tab'],
    ['openClipboard', 'Open the URL on the clipboard'], ['openClipboardNewTab', 'Same, in a new tab'],
    ['tabSearch', 'Search open tabs'],
  ]],
  ['Tabs', [
    ['prevTab', 'Previous tab'], ['nextTab', 'Next tab'], ['firstTab', 'First tab'], ['lastTab', 'Last tab'],
    ['lastUsedTab', 'Tab you used last'], ['moveTabLeft', 'Move tab left'], ['moveTabRight', 'Move tab right'],
    ['togglePin', 'Pin or unpin tab'], ['toggleMute', 'Mute or unmute tab'], ['moveTabToWindow', 'Move tab to a new window'],
    ['newTab', 'New tab'], ['duplicateTab', 'Duplicate tab'], ['closeTab', 'Close tab'], ['restoreTab', 'Reopen closed tab'],
  ]],
  ['Page', [
    ['back', 'Back'], ['forward', 'Forward'], ['nextPage', 'Next page of results'], ['prevPage', 'Previous page of results'],
    ['urlUp', 'Up one level in the URL'], ['urlRoot', 'Site root'],
    ['reload', 'Reload'], ['copyUrl', 'Copy page URL'], ['focusInput', 'Focus first text field'],
  ]],
  ['Modes', [
    ['insertMode', 'Pass keys to the page until Esc'], ['help', 'Show this help'],
  ]],
]

// Every key sequence bound to each command, in keymap order.
export function keysByCommand(keymap: Readonly<Record<string, CommandId>>): Map<CommandId, string[]> {
  const out = new Map<CommandId, string[]>()
  for (const [keys, command] of Object.entries(keymap)) out.set(command, [...(out.get(command) ?? []), keys])
  return out
}

export const isCommandId = (value: unknown): value is CommandId =>
  typeof value === 'string' && (commandIds as readonly string[]).includes(value)

// A key sequence is a list of tokens: one character, or <a-x> for Alt+x.
const altToken = /^<a-[a-zA-Z0-9]>$/
export const tokenize = (sequence: string): string[] => sequence.match(/<a-[a-zA-Z0-9]>|[^]/gu) ?? []

// 1 to 4 keys. Each one visible, no whitespace or control characters.
export function isSequence(sequence: string): boolean {
  const keys = tokenize(sequence)
  return keys.length >= 1 && keys.length <= 4 && keys.every((k) => altToken.test(k) || /^[^\s\p{C}]$/u.test(k))
}

const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)

// How a sequence reads in help and settings: <a-p> shows as ⌥p on a Mac, Alt+p elsewhere.
export const formatKeys = (sequence: string): string =>
  tokenize(sequence).map((k) => (altToken.test(k) ? `${isMac ? '⌥' : 'Alt+'}${k[3]}` : k)).join('')

// Commands only the service worker can run, because they touch other tabs.
export const tabCommandIds = [
  'prevTab', 'nextTab', 'firstTab', 'lastTab', 'lastUsedTab', 'moveTabLeft', 'moveTabRight',
  'togglePin', 'toggleMute', 'moveTabToWindow', 'closeTab', 'restoreTab', 'newTab', 'duplicateTab',
] as const satisfies readonly CommandId[]

export type TabCommandId = (typeof tabCommandIds)[number]

export const isTabCommandId = (value: unknown): value is TabCommandId =>
  typeof value === 'string' && (tabCommandIds as readonly string[]).includes(value)

// A typed count, like the 5 in 5j. Capped so a stray number can't do damage.
export const maxCount = 99

// The only message shapes content scripts send. The service worker re-checks them.
export type Message =
  | { type: 'tab'; command: TabCommandId; count: number }
  | { type: 'open'; url: string; active: boolean }
  // p and P. The worker reads the clipboard itself, so its text never passes
  // through the page. The reply says what happened.
  | { type: 'clipboard'; newTab: boolean }
  | FrameMessage

export type ClipboardReply = 'opened' | 'empty' | 'grant' | 'failed'

// What the service worker will open in a new tab. javascript: and data: never.
export const openableUrl = (url: string): boolean => {
  try {
    return ['http:', 'https:', 'file:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}

export const defaultKeymap: Readonly<Record<string, CommandId>> = {
  j: 'scrollDown',
  k: 'scrollUp',
  h: 'scrollLeft',
  l: 'scrollRight',
  d: 'halfPageDown',
  u: 'halfPageUp',
  gg: 'scrollTop',
  G: 'scrollBottom',
  H: 'back',
  L: 'forward',
  J: 'prevTab',
  K: 'nextTab',
  gT: 'prevTab',
  gt: 'nextTab',
  g0: 'firstTab',
  g$: 'lastTab',
  x: 'closeTab',
  X: 'restoreTab',
  t: 'newTab',
  yt: 'duplicateTab',
  r: 'reload',
  yy: 'copyUrl',
  gi: 'focusInput',
  i: 'insertMode',
  f: 'hintClick',
  F: 'hintNewTab',
  yf: 'hintCopy',
  '<a-f>': 'hintMulti',
  gh: 'hintHover',
  ']]': 'nextPage',
  '[[': 'prevPage',
  gu: 'urlUp',
  gU: 'urlRoot',
  '^': 'lastUsedTab',
  '<<': 'moveTabLeft',
  '>>': 'moveTabRight',
  '<a-p>': 'togglePin',
  '<a-m>': 'toggleMute',
  W: 'moveTabToWindow',
  m: 'setMark',
  '`': 'jumpMark',
  '/': 'find',
  n: 'findNext',
  N: 'findPrev',
  v: 'visualMode',
  V: 'visualLine',
  s: 'visualJump',
  S: 'visualBlock',
  T: 'tabSearch',
  o: 'openUrl',
  O: 'openUrlNewTab',
  b: 'openBookmark',
  B: 'openBookmarkNewTab',
  p: 'openClipboard',
  P: 'openClipboardNewTab',
  '?': 'help',
}
