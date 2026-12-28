// Content script entry: wires the key engine to the page.
// Runs at document_start, so these listeners come before any page listener.
//
// glint runs in every frame. The top frame does what needs the whole screen:
// help, the omnibar, toasts, and running hint mode across all frames. A child
// frame stays idle until it gets focus or a hint request.
import { defaultKeymap, isCommandId, type CommandId } from '../shared/commands'
import { topCommandIds, type FromChild, type TopCommandId } from '../shared/frames'
import { ruleFor } from '../shared/rules'
import { defaults, loadSettings, watchSettings, type Settings } from '../shared/settings'
import { tokensFor } from '../shared/theme'
import { blurFocus, focusIsEditable } from './editable'
import { createEngine, type RunContext } from './engine'
import { createFind } from './find'
import { createHelp } from './help'
import { createFrameHints, type ToChild } from './hints/frames'
import { createHints } from './hints/mode'
import { buildTrie } from './keys'
import { createMarks } from './marks'
import type { KeyMode } from './modes'
import { createNav } from './nav'
import { createOmnibar } from './omnibar'
import { pageIsDark, toast } from './overlay'
import { copyText, pageCommands, send } from './page'
import { createPrompt } from './prompt'
import { createScroll } from './scroll'
import { createVisual } from './visual'

// Null until storage answers. Until then glint passes every key, so a site
// that's switched off never sees glint swallow a key.
let settings: Settings | null = null
const current = (): Settings => settings ?? defaults
// The keys glint is listening for right now, as shown by the ? overlay.
let keymap: Record<string, CommandId> = {}

const isTop = window === window.top

const theme = () => current().theme
const say = (text: string): void =>
  isTop ? toast(text, tokensFor(theme(), pageIsDark)) : send({ type: 'toast', text })
const copy = (text: string): void => void copyText(text).then((ok) => say(ok ? 'Copied' : 'Could not copy'))

const scroll = createScroll(current)
const prompt = createPrompt()
const marks = createMarks({ prompt, say, smooth: () => current().smoothScroll })
const nav = createNav({ say })
const find = createFind({ theme })
const visual = createVisual({ theme, copy, find, chars: () => current().hintChars })
const omnibar = createOmnibar({ theme })
const hints = createHints({ chars: () => current().hintChars, theme, send, copy })
const frameHints = createFrameHints({ send, copy })
const help = createHelp({ keymap: () => keymap, theme })

const handlers: Partial<Record<CommandId, (ctx: RunContext) => void>> = {
  ...scroll.commands,
  ...pageCommands,
  ...marks.commands,
  ...nav.commands,
  ...find.commands,
  ...visual.commands,
  ...omnibar.commands,
  // gg and G are jumps: ` then ` comes back from them.
  scrollTop: (ctx) => {
    marks.remember()
    scroll.commands.scrollTop!(ctx)
  },
  scrollBottom: (ctx) => {
    marks.remember()
    scroll.commands.scrollBottom!(ctx)
  },
  copyUrl: () => copy(location.href),
  hintClick: () => hints.start('click'),
  hintNewTab: () => hints.start('newTab'),
  hintMulti: () => hints.start('newTab', { multi: true }),
  hintHover: () => hints.start('hover'),
  hintCopy: () => hints.start('copy'),
  help: () => help.open(),
}

// Everything that can own the keyboard. The first active one gets each key.
const modes: KeyMode[] = [frameHints, hints, help, prompt, find, visual, omnibar]
const activeMode = (): KeyMode | undefined => modes.find((m) => m.active())

let ran = 0

const toTop = new Set<CommandId>(topCommandIds)

function run(command: CommandId, ctx: RunContext): void {
  if (!isTop && toTop.has(command)) {
    if (command.startsWith('hint')) frameHints.expect()
    send({ type: 'top', command: command as TopCommandId, count: ctx.count })
  } else {
    handlers[command]?.(ctx)
  }
  // Test builds record each command so e2e can see what ran.
  if (__TEST__) document.documentElement.dataset.glintLast = `${command}:${++ran}`
}

// Rules are checked per key against the live hostname, so they follow
// storage changes without a reload.
const siteRule = () => (settings ? ruleFor(settings.rules, location.hostname) : undefined)

const engine = createEngine({
  trie: new Map(), // empty until settings load; glint is off then anyway
  run,
  focusIsEditable,
  blurFocus,
  release: scroll.release,
  isOff: () => !settings || siteRule()?.mode === 'off',
  passKeys: () => {
    const rule = siteRule()
    return rule?.mode === 'pass' ? rule.keys : ''
  },
  overlay: {
    active: () => activeMode() !== undefined,
    key: (e) => activeMode()?.key(e) ?? false,
    modifier: (e) => activeMode()?.modifier?.(e),
  },
  // n and N stay with the page until there's a search to step through.
  wants: (command) => (command === 'findNext' || command === 'findPrev' ? find.hasQuery() : true),
})

// Only keys with a working command get mapped. The rest stay with the page,
// so a key glint can't act on yet is never swallowed.
const live = (keymap: Record<string, CommandId>): Record<string, CommandId> =>
  Object.fromEntries(Object.entries(keymap).filter(([, command]) => command === 'insertMode' || command in handlers))

function apply(next: Settings): void {
  settings = next
  keymap = live({ ...defaultKeymap, ...next.keymap })
  engine.setTrie(buildTrie(keymap).trie)
}

// After the extension reloads or updates, Chrome leaves this script running in
// open tabs, and every chrome.* call throws "Extension context invalidated".
// The first key after that retires it, so the page gets its keyboard back.
// Reloading the tab brings in the new glint.
const alive = (): boolean => {
  try {
    return chrome.runtime?.id !== undefined
  } catch {
    return false
  }
}

const listeners = (
  [['keydown', engine.onKeyDown], ['keypress', engine.onKeyPress], ['keyup', engine.onKeyUp]] as const
).map(([type, handle]) => [type, (e: KeyboardEvent) => (alive() ? handle(e) : retire())] as const)

function retire(): void {
  for (const [type, listener] of listeners) removeEventListener(type, listener, true)
  for (const mode of modes) mode.stop()
}

for (const [type, listener] of listeners) addEventListener(type, listener, true)

// Only our service worker talks to content scripts, relaying for other frames.
// It checked every message's shape before passing it on.
chrome.runtime.onMessage.addListener((raw: { type?: unknown; command?: unknown; count?: unknown; text?: unknown }, sender) => {
  if (sender.id !== chrome.runtime.id || sender.tab) return
  if (!isTop) {
    if (raw.type === 'hints') frameHints.receive(raw as ToChild)
    return
  }
  if (raw.type === 'hints') hints.remote(raw as FromChild)
  else if (raw.type === 'toast' && typeof raw.text === 'string') say(raw.text)
  else if (raw.type === 'run' && isCommandId(raw.command) && typeof raw.count === 'number') {
    // Help reads keys here, so take focus back from the child frame that asked.
    if (raw.command === 'help' && document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur()
    run(raw.command, { repeat: false, code: '', count: raw.count })
  }
})

let started = false

function startUp(): void {
  if (started) return
  started = true
  watchSettings(apply)
  void loadSettings().then((loaded) => {
    apply(loaded)
    if (__TEST__) document.documentElement.dataset.glint = 'ready'
  })
}

// Pages can hold dozens of ad frames that never get focus. They never read settings.
if (isTop || document.hasFocus()) startUp()
else addEventListener('focus', startUp, { once: true })
