// p and P: open the URL on the clipboard. A service worker has no DOM, so an
// offscreen document reads the clipboard, then closes. Nothing stays running.
// The text goes worker-side only. The page that pressed p never sees it.
import { type ClipboardReply } from '../shared/commands'
import { clipboardPermissions } from '../shared/omnibar'
import { granted } from '../shared/permissions'
import { maxTextLength, toUrl } from '../shared/search'
import { loadSettings } from '../shared/settings'

export const pasteRequest = { type: 'glint:paste' } as const

// One read at a time: Chrome allows a single offscreen document.
let queue: Promise<unknown> = Promise.resolve()

function readClipboard(): Promise<string> {
  const read = queue.then(async () => {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.CLIPBOARD],
      justification: 'Read the URL on the clipboard when you press p or P.',
    })
    try {
      const text: unknown = await chrome.runtime.sendMessage(pasteRequest)
      return typeof text === 'string' ? text : ''
    } finally {
      await chrome.offscreen.closeDocument()
    }
  })
  queue = read.catch(() => {})
  return read
}

export async function openClipboard(tab: chrome.tabs.Tab, newTab: boolean): Promise<ClipboardReply> {
  if (tab.id === undefined) return 'failed'
  if (!(await granted(clipboardPermissions))) return 'grant'
  const text = (await readClipboard()).trim()
  if (!text) return 'empty'
  if (text.length > maxTextLength) return 'failed'
  const url = toUrl(text, (await loadSettings()).searchUrl)?.url
  if (!url) return 'failed'
  if (newTab) await chrome.tabs.create({ url, windowId: tab.windowId, index: tab.index + 1, openerTabId: tab.id })
  else await chrome.tabs.update(tab.id, { url })
  return 'opened'
}
