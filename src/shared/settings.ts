// Settings live in chrome.storage.sync. Synced data can come from any device
// or an older version, so every read goes through parseSettings. Each bad field
// falls back to its default. A bad rule or key mapping is dropped on its own.
import { isCommandId, isSequence, type CommandId } from './commands'

export type Theme = 'auto' | 'dark' | 'light'
export type Rule = { host: string; mode: 'off' } | { host: string; mode: 'pass'; keys: string }

export type Settings = {
  hintChars: string
  theme: Theme
  smoothScroll: boolean
  scrollStep: number
  rules: Rule[]
  keymap: Record<string, CommandId> // overrides on top of the defaults
  searchUrl: string // where o and p send text that isn't a URL; %s is the text
}

export const defaults: Readonly<Settings> = {
  hintChars: 'sadfjklewcmpgh',
  theme: 'auto',
  smoothScroll: true,
  scrollStep: 60,
  rules: [],
  keymap: {},
  searchUrl: 'https://www.google.com/search?q=%s',
}

// An https URL with a %s for the text. https only, so a search never leaves
// the typed words readable on the network. The %s can't be in the host, or
// the typed words would pick the site.
export function parseSearchUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 512 || !v.includes('%s')) return undefined
  try {
    const a = new URL(v.split('%s').join('a'))
    const b = new URL(v.split('%s').join('b'))
    const ok = a.protocol === 'https:' && a.host === b.host && !a.username && !a.password
    return ok ? v : undefined
  } catch {
    return undefined
  }
}

// sync storage allows 8 KB per item. 100 short rules stay well under it.
export const maxRules = 100
const maxMappings = 100

// An exact host or a *.domain wildcard. Lowercase, no port, no path.
const hostPattern = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$/
const hintChar = /^[a-z0-9;,./'[\]-]$/

const record = (v: unknown): Record<string, unknown> | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined

export const isHost = (v: unknown): v is string => typeof v === 'string' && v.length <= 253 && hostPattern.test(v)

export function parseHintChars(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const chars = Array.from(v)
  if (chars.length < 2 || chars.length > 32 || new Set(chars).size !== chars.length) return undefined
  return chars.every((c) => hintChar.test(c)) ? v : undefined
}

export function parseRule(v: unknown): Rule | undefined {
  const r = record(v)
  if (!r || !isHost(r.host)) return undefined
  if (r.mode === 'off') return { host: r.host, mode: 'off' }
  if (r.mode === 'pass' && typeof r.keys === 'string' && r.keys.length > 0 && r.keys.length <= 64) {
    return { host: r.host, mode: 'pass', keys: r.keys }
  }
  return undefined
}

function parseKeymap(v: unknown): Record<string, CommandId> {
  const r = record(v)
  if (!r) return {}
  // fromEntries defines own properties, so a "__proto__" key can't touch the prototype.
  return Object.fromEntries(
    Object.entries(r)
      .slice(0, maxMappings)
      .filter((entry): entry is [string, CommandId] => isSequence(entry[0]) && isCommandId(entry[1])),
  )
}

export function parseSettings(raw: unknown): Settings {
  const s = record(raw) ?? {}
  const step = s.scrollStep
  return {
    hintChars: parseHintChars(s.hintChars) ?? defaults.hintChars,
    theme: s.theme === 'auto' || s.theme === 'dark' || s.theme === 'light' ? s.theme : defaults.theme,
    smoothScroll: typeof s.smoothScroll === 'boolean' ? s.smoothScroll : defaults.smoothScroll,
    scrollStep: typeof step === 'number' && Number.isInteger(step) && step >= 10 && step <= 500 ? step : defaults.scrollStep,
    rules: Array.isArray(s.rules) ? s.rules.slice(0, maxRules).flatMap((r) => parseRule(r) ?? []) : [],
    keymap: parseKeymap(s.keymap),
    searchUrl: parseSearchUrl(s.searchUrl) ?? defaults.searchUrl,
  }
}

export async function loadSettings(): Promise<Settings> {
  return parseSettings(await chrome.storage.sync.get(null))
}

export function watchSettings(apply: (settings: Settings) => void): void {
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'sync') void loadSettings().then(apply)
  })
}
