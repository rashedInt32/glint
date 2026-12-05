// Options page. Every save goes through parseSettings, the same check the
// content script uses on read, so nothing invalid reaches storage.
import { commandGroups, defaultKeymap, formatKeys, keysByCommand } from '../shared/commands'
import { isHost, loadSettings, maxRules, parseSettings, type Rule, type Settings, type Theme } from '../shared/settings'
import type { Permission } from '../shared/omnibar'
import { granted, request, revoke } from '../shared/permissions'
import { labelSet } from '../content/hints/labels'
import { normalizeHost } from '../shared/rules'
import { prism, type Tokens } from '../shared/theme'

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

const hintChars = $<HTMLInputElement>('hintChars')
const smoothScroll = $<HTMLInputElement>('smoothScroll')
const scrollStep = $<HTMLInputElement>('scrollStep')
const searchUrl = $<HTMLInputElement>('searchUrl')
const status = $<HTMLSpanElement>('status')
const rulesBody = $<HTMLTableElement>('rules').tBodies[0]!
const ruleHost = $<HTMLInputElement>('rule-host')
const ruleMode = $<HTMLSelectElement>('rule-mode')
const ruleKeys = $<HTMLInputElement>('rule-keys')

let saved: Settings
let rules: Rule[] = []

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}

function say(text: string, kind: 'ok' | 'error' | '' = ''): void {
  status.textContent = text
  status.className = kind
}

const theme = (): Theme => (document.querySelector<HTMLInputElement>('input[name="theme"]:checked')?.value as Theme) ?? 'auto'

function paintSample(id: string, tokens: Tokens): void {
  const sample = $(id)
  for (const [name, value] of Object.entries(tokens)) sample.style.setProperty(`--${name}`, value)
  const labels = labelSet(16, hintChars.value || saved.hintChars)
  const pick = [labels[0]!, labels[1]!, labels[15]!]
  sample.replaceChildren(
    ...pick.flatMap((label, i) => {
      const hint = el('span', undefined, 'hint')
      if (i === 2) hint.append(el('span', label[0], 'typed'), label.slice(1))
      else hint.textContent = label
      return [hint, el('span', ['Home', 'Explore', 'Profile'][i], 'word')]
    }),
  )
}

function paintPreview(): void {
  const t = theme()
  paintSample('preview-dark', prism[t === 'light' ? 'light' : 'dark'])
  paintSample('preview-light', prism[t === 'dark' ? 'dark' : 'light'])
}

function paintRules(): void {
  rulesBody.replaceChildren(
    ...rules.map((rule, i) => {
      const remove = el('button', 'Remove')
      remove.type = 'button'
      remove.addEventListener('click', () => {
        rules.splice(i, 1)
        paintRules()
      })
      const row = el('tr')
      row.append(el('td', rule.host), el('td', rule.mode === 'off' ? 'Off' : 'Pass'), el('td', rule.mode === 'pass' ? rule.keys : ''), el('td'))
      row.lastElementChild!.append(remove)
      return row
    }),
  )
}

function paintKeys(keymap: Settings['keymap']): void {
  const keys = keysByCommand({ ...defaultKeymap, ...keymap })
  const body = $<HTMLTableElement>('keys').tBodies[0]!
  body.replaceChildren()
  for (const [group, commands] of commandGroups) {
    const head = el('tr', undefined, 'group')
    const cell = el('td', group)
    cell.colSpan = 2
    head.append(cell)
    body.append(head)
    for (const [command, label] of commands) {
      const row = el('tr')
      const keyCell = el('td')
      keyCell.append(...(keys.get(command) ?? []).flatMap((k, i) => (i ? [' ', el('kbd', formatKeys(k))] : [el('kbd', formatKeys(k))])))
      row.append(keyCell, el('td', label))
      body.append(row)
    }
  }
}

function fill(settings: Settings): void {
  saved = settings
  rules = [...settings.rules]
  hintChars.value = settings.hintChars
  smoothScroll.checked = settings.smoothScroll
  scrollStep.value = String(settings.scrollStep)
  searchUrl.value = settings.searchUrl
  document.querySelector<HTMLInputElement>(`input[name="theme"][value="${settings.theme}"]`)!.checked = true
  paintRules()
  paintKeys(settings.keymap)
  paintPreview()
}

$('add-rule').addEventListener('submit', (event) => {
  event.preventDefault()
  const host = normalizeHost(ruleHost.value)
  const keys = ruleKeys.value.trim()
  if (!isHost(host)) return say(`"${ruleHost.value}" isn't a site name. Try mail.google.com or *.google.com.`, 'error')
  if (ruleMode.value === 'pass' && !keys) return say('Pass rules need the keys to pass, like jk.', 'error')
  if (rules.length >= maxRules) return say(`That's the limit of ${maxRules} rules.`, 'error')
  rules = [...rules.filter((r) => r.host !== host), ruleMode.value === 'pass' ? { host, mode: 'pass', keys } : { host, mode: 'off' }]
  ruleHost.value = ''
  ruleKeys.value = ''
  paintRules()
  say('Rule added. Save to keep it.')
})

ruleMode.addEventListener('change', () => {
  ruleKeys.disabled = ruleMode.value !== 'pass'
})

hintChars.addEventListener('input', paintPreview)
for (const radio of document.querySelectorAll('input[name="theme"]')) radio.addEventListener('change', paintPreview)

$('save').addEventListener('click', async () => {
  const raw = {
    hintChars: hintChars.value.trim(),
    theme: theme(),
    smoothScroll: smoothScroll.checked,
    scrollStep: Number(scrollStep.value),
    rules,
    keymap: saved.keymap,
    searchUrl: searchUrl.value.trim(),
  }
  const parsed = parseSettings(raw)
  const problems = [
    parsed.hintChars !== raw.hintChars && 'Hint letters need at least 2 different lowercase letters or digits.',
    parsed.scrollStep !== raw.scrollStep && 'Step must be a whole number from 10 to 500.',
    parsed.searchUrl !== raw.searchUrl && 'Search URL must start with https:// and contain %s.',
  ].filter(Boolean)
  if (problems.length) return say(problems.join(' '), 'error')
  await chrome.storage.sync.set(parsed)
  fill(parsed)
  say('Saved. Open tabs pick it up right away.', 'ok')
})

// Optional permissions, one row per feature. Allow and Remove are clicks,
// which is the user gesture Chrome's request needs.
const features: [string, string, Permission[]][] = [
  ['Tab search', 'T reads tab titles and URLs.', ['tabs']],
  ['History and bookmarks in o', 'o suggests pages you visited or saved.', ['history', 'bookmarks']],
  ['Bookmarks', 'b searches your bookmarks.', ['bookmarks']],
  ['Clipboard', 'p and P open the URL you copied.', ['clipboardRead', 'offscreen']],
]

async function paintPermissions(): Promise<void> {
  const body = $<HTMLTableElement>('permissions').tBodies[0]!
  const rows = await Promise.all(
    features.map(async ([name, what, permissions]) => {
      const on = await granted(permissions)
      const button = el('button', on ? 'Remove' : 'Allow')
      button.type = 'button'
      button.dataset.permissions = permissions.join(' ')
      button.addEventListener('click', async () => {
        const ok = on ? await revoke(permissions) : await request(permissions)
        if (!ok) say(on ? 'Chrome kept that permission.' : 'Not allowed.', 'error')
        await paintPermissions()
      })
      const row = el('tr')
      const label = el('td')
      label.append(el('strong', name), el('br'), el('small', what))
      row.append(label, el('td', on ? 'Allowed' : 'Not allowed', on ? 'allowed' : 'denied'), el('td'))
      row.lastElementChild!.append(button)
      return row
    }),
  )
  body.replaceChildren(...rows)
}

void loadSettings().then(fill)
void paintPermissions()
