// Service worker entry: runs tab commands, opens links, reads the clipboard,
// and relays messages between the frames of a tab for content scripts.
import { openClipboard } from './clipboard'
import { runTabCommand } from './commands'
import { route } from './frames'
import { parseMessage, trustedSender } from './messages'

chrome.runtime.onMessage.addListener((raw, sender, reply) => {
  if (!trustedSender(sender, chrome.runtime.id)) return
  const message = parseMessage(raw)
  if (!message) return
  const { tab } = sender
  if (message.type === 'clipboard') {
    // The content script waits for this answer, so the listener returns true.
    openClipboard(tab, message.newTab).then(reply, (error: unknown) => {
      if (__DEV__) console.debug('[glint] clipboard failed', error)
      reply('failed')
    })
    return true
  }
  let work: Promise<unknown>
  if (message.type === 'tab') work = runTabCommand(message.command, tab, message.count)
  else if (message.type === 'open') {
    work = chrome.tabs.create({ url: message.url, active: message.active, windowId: tab.windowId, index: tab.index + 1, openerTabId: tab.id })
  } else {
    // Always the sender's own tab. The frame comes from Chrome, not the message.
    const next = route(message, sender.frameId)
    if (!next) return
    work = next.to === 'all'
      ? chrome.tabs.sendMessage(tab.id, next.message)
      : chrome.tabs.sendMessage(tab.id, next.message, { frameId: next.to })
  }
  work.catch((error: unknown) => {
    if (__DEV__) console.debug('[glint] command failed', error)
  })
  return undefined
})
