// Commands that act on this page, plus tab commands forwarded to the service worker.
import { tabCommandIds, type CommandId, type Message } from '../shared/commands'
import { isEditable } from './editable'
import type { RunContext } from './engine'

// The async clipboard needs a secure page. Plain-http pages fall back to a
// hidden textarea, which works under the keypress's user activation.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    const previous = document.activeElement
    document.documentElement.append(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    if (previous instanceof HTMLElement) previous.focus()
    return ok
  }
}

// First visible text field, preferring one on screen. Selects are skipped:
// gi is for typing.
export function focusFirstInput(): void {
  const fields = document.querySelectorAll<HTMLElement>('input, textarea, [contenteditable=""], [contenteditable="true"]')
  let offscreen: HTMLElement | undefined
  for (const el of fields) {
    if (!isEditable(el) || !el.checkVisibility()) continue
    const box = el.getBoundingClientRect()
    if (box.bottom > 0 && box.top < innerHeight) {
      el.focus()
      return
    }
    offscreen ??= el
  }
  offscreen?.focus()
}

export function send(message: Message): void {
  // After the extension reloads, an old content script's channel is gone and
  // sendMessage throws, sometimes synchronously. Nothing to do then.
  try {
    chrome.runtime.sendMessage(message).catch(() => {})
  } catch {
    // context invalidated
  }
}

export const pageCommands: Partial<Record<CommandId, (ctx: RunContext) => void>> = {
  back: (ctx) => history.go(-ctx.count),
  forward: (ctx) => history.go(ctx.count),
  reload: () => location.reload(),
  copyUrl: () => void copyText(location.href),
  focusInput: focusFirstInput,
  ...Object.fromEntries(tabCommandIds.map((command) => [command, (ctx: RunContext) => send({ type: 'tab', command, count: ctx.count })])),
}
