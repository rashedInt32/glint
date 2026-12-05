// The `?` overlay: every active key, grouped, in the PRISM theme.
// Any key closes it. Escape and ? are used up; other keys still work.
import { commandGroups, formatKeys, keysByCommand, type CommandId } from '../shared/commands'
import type { Theme } from '../shared/settings'
import { tokensFor } from '../shared/theme'
import type { KeyEventLike } from './engine'
import { openOverlay, pageIsDark, type Overlay } from './overlay'

export type HelpDeps = {
  keymap: () => Record<string, CommandId>
  theme: () => Theme
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function createHelp(deps: HelpDeps) {
  let overlay: Overlay | null = null

  function close(): void {
    overlay?.close()
    overlay = null
    if (__TEST__) document.documentElement.dataset.glintHelp = ''
  }

  function open(): void {
    close()
    const keys = keysByCommand(deps.keymap())
    const panel = el('div', 'panel')
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-label', 'glint keys')
    panel.append(el('h2', undefined, 'glint keys'))
    const table = el('table')
    for (const [group, commands] of commandGroups) {
      const bound = commands.filter(([command]) => keys.has(command))
      if (bound.length === 0) continue
      const head = el('tr')
      const cell = el('td', 'group', group)
      cell.colSpan = 2
      head.append(cell)
      table.append(head)
      for (const [command, label] of bound) {
        const row = el('tr')
        const keyCell = el('td')
        keyCell.append(...keys.get(command)!.flatMap((k, i) => (i ? [' ', el('kbd', undefined, formatKeys(k))] : [el('kbd', undefined, formatKeys(k))])))
        row.append(keyCell, el('td', undefined, label))
        table.append(row)
      }
    }
    panel.append(table)
    panel.append(
      el('p', 'tip', 'In hint mode: hold Shift to open in a new background tab, Ctrl for a new front tab. / filters by text, Tab goes back to labels, Enter picks the outlined match.'),
    )
    overlay = openOverlay(tokensFor(deps.theme(), pageIsDark))
    overlay.layer.append(panel)
    if (__TEST__) document.documentElement.dataset.glintHelp = 'open'
  }

  function key(e: KeyEventLike): boolean {
    close()
    return e.key === 'Escape' || e.key === '?'
  }

  return { open, close, stop: close, key, active: () => overlay !== null }
}
