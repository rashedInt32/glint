// Decides, per key event, whether glint acts and whether the page sees the key.
// DOM access is injected, so the rules unit test with plain objects.
import { createMatcher, type Trie } from './keys'
import { maxCount, type CommandId } from '../shared/commands'

export type Mode = 'normal' | 'insert'

export type KeyEventLike = Pick<
  KeyboardEvent,
  'type' | 'key' | 'code' | 'repeat' | 'isTrusted' | 'isComposing' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
  | 'preventDefault' | 'stopImmediatePropagation'
>

// count is the number typed before the key, like the 5 in 5j. 1 when none was typed.
export type RunContext = { repeat: boolean; code: string; count: number }

export type EngineDeps = {
  trie: Trie
  run: (command: CommandId, ctx: RunContext) => void
  focusIsEditable: () => boolean
  blurFocus: () => void
  // Called on keyup of a key glint swallowed, so held-key scrolling can stop.
  release?: (code: string) => void
  // Site rules. `off` passes every key; `passKeys` lists keys the page keeps.
  isOff?: () => boolean
  passKeys?: () => string
  // An open overlay (hints, help) gets every key first. `key` returns true
  // when it used the key; false lets the key through to the page.
  // `modifier` hears Shift and Ctrl presses and releases while it's open.
  overlay?: { active: () => boolean; key: (e: KeyEventLike) => boolean; modifier?: (e: KeyEventLike) => void }
  // False leaves a command's key with the page, e.g. n before any search.
  wants?: (command: CommandId) => boolean
}

// Keys that never start or break a sequence. Shift alone must not reset "g" before "T".
const ignoredKeys = new Set([
  'Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Fn', 'FnLock',
  'Hyper', 'Super', 'Symbol', 'SymbolLock', 'OS', 'Dead', 'Process', 'Unidentified',
])

const isModifier = (key: string): boolean => key === 'Shift' || key === 'Control'

// Alt changes the character on a Mac (Alt+f types ƒ), so Alt keys are read
// from the physical key: <a-f>, or <a-F> with Shift.
export function altToken(e: Pick<KeyEventLike, 'code' | 'shiftKey'>): string | null {
  const letter = /^Key([A-Z])$/.exec(e.code)?.[1]
  if (letter) return `<a-${e.shiftKey ? letter : letter.toLowerCase()}>`
  const digit = /^Digit([0-9])$/.exec(e.code)?.[1]
  return digit ? `<a-${digit}>` : null
}

export function createEngine(deps: EngineDeps) {
  let matcher = createMatcher(deps.trie)
  // Physical keys whose keydown we ate. Their keypress and keyup get eaten too.
  const swallowed = new Set<string>()
  let mode: Mode = 'normal'
  // Digits typed so far. They still reach the page, so YouTube's 0-9 keep seeking.
  let count = 0

  const swallow = (e: KeyEventLike): void => {
    e.preventDefault()
    e.stopImmediatePropagation()
    swallowed.add(e.code)
  }

  function onKeyDown(e: KeyEventLike): void {
    // Pages can dispatch fake key events. Only real keystrokes drive glint.
    if (!e.isTrusted || e.isComposing) return
    if (ignoredKeys.has(e.key)) {
      if (deps.overlay?.active() && isModifier(e.key)) deps.overlay.modifier?.(e)
      return
    }
    if (deps.overlay?.active()) {
      if (deps.overlay.key(e)) swallow(e)
      return
    }
    if (deps.isOff?.()) {
      matcher.reset()
      mode = 'normal'
      count = 0
      return
    }

    if (e.key === 'Escape') {
      count = 0
      if (mode !== 'normal' || matcher.isPending()) {
        mode = 'normal'
        matcher.reset()
        swallow(e)
      } else if (deps.focusIsEditable()) {
        deps.blurFocus()
        swallow(e)
      }
      // Otherwise Escape belongs to the page, e.g. closing its own dialog.
      return
    }

    if (mode === 'insert') return
    if (e.ctrlKey || e.metaKey || deps.focusIsEditable()) {
      matcher.reset()
      count = 0
      return
    }
    const key = e.altKey ? altToken(e) : e.key
    if (key === null) {
      matcher.reset()
      count = 0
      return
    }
    if (!matcher.isPending() && !e.altKey && deps.passKeys?.().includes(key)) return
    if (!matcher.isPending() && /^[0-9]$/.test(key) && !matcher.starts(key) && (key !== '0' || count > 0)) {
      count = Math.min(count * 10 + Number(key), maxCount)
      return
    }

    const step = matcher.feed(key)
    if (step.kind === 'none' || (step.kind === 'command' && deps.wants?.(step.command) === false)) {
      count = 0
      return
    }
    swallow(e)
    if (step.kind !== 'command') return
    const n = count || 1
    count = 0
    if (step.command === 'insertMode') mode = 'insert'
    else deps.run(step.command, { repeat: e.repeat, code: e.code, count: n })
  }

  function onKeyRest(e: KeyEventLike): void {
    if (e.type === 'keyup' && e.isTrusted && isModifier(e.key) && deps.overlay?.active()) deps.overlay.modifier?.(e)
    if (!swallowed.has(e.code)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type !== 'keyup') return
    swallowed.delete(e.code)
    deps.release?.(e.code)
  }

  return {
    onKeyDown,
    onKeyPress: onKeyRest,
    onKeyUp: onKeyRest,
    mode: () => mode,
    setTrie(trie: Trie) {
      matcher = createMatcher(trie)
    },
  }
}
