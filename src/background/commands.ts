// Tab commands. The tab always comes from the message sender, never the message.
// None of these read a tab's URL or title, so glint still needs no `tabs` permission.
import type { TabCommandId } from '../shared/commands'

type Switch = Extract<TabCommandId, 'prevTab' | 'nextTab' | 'firstTab' | 'lastTab'>

// Chrome keeps 25 closed tabs to reopen. Closing more at once couldn't be undone.
export const maxClose = 25

// Which tab index a switch lands on. prev/next move `count` tabs and wrap around the window.
export function targetIndex(command: Switch, index: number, total: number, count = 1): number {
  switch (command) {
    case 'prevTab': return (((index - count) % total) + total) % total
    case 'nextTab': return (index + count) % total
    case 'firstTab': return 0
    case 'lastTab': return total - 1
  }
}

// Where a moved tab lands, kept inside the window.
export const movedIndex = (index: number, by: number, total: number): number =>
  Math.max(0, Math.min(total - 1, index + by))

// The most recently used tab other than this one, across all windows.
export function lastUsed(tabs: chrome.tabs.Tab[], currentId: number): chrome.tabs.Tab | undefined {
  let best: chrome.tabs.Tab | undefined
  for (const t of tabs) {
    if (t.id === currentId || t.lastAccessed === undefined) continue
    if (!best || t.lastAccessed > best.lastAccessed!) best = t
  }
  return best
}

async function activate(tab: chrome.tabs.Tab): Promise<void> {
  if (tab.id === undefined) return
  await chrome.tabs.update(tab.id, { active: true })
  await chrome.windows.update(tab.windowId, { focused: true })
}

export async function runTabCommand(command: TabCommandId, tab: chrome.tabs.Tab, count = 1): Promise<void> {
  const { id, windowId, index } = tab
  if (id === undefined) return
  switch (command) {
    case 'closeTab': {
      // This tab and the ones to its right, like Vimium's 3x.
      const n = Math.min(count, maxClose)
      if (n === 1) return chrome.tabs.remove(id)
      const tabs = await chrome.tabs.query({ windowId })
      const ids = tabs.filter((t) => t.index >= index && t.index < index + n).flatMap((t) => (t.id === undefined ? [] : [t.id]))
      return chrome.tabs.remove(ids)
    }
    case 'restoreTab':
      for (let i = 0; i < Math.min(count, maxClose); i++) await chrome.sessions.restore()
      return
    case 'newTab':
      await chrome.tabs.create({ windowId, index: index + 1 })
      return
    case 'duplicateTab':
      await chrome.tabs.duplicate(id)
      return
    case 'togglePin':
      await chrome.tabs.update(id, { pinned: !tab.pinned })
      return
    case 'toggleMute':
      await chrome.tabs.update(id, { muted: !tab.mutedInfo?.muted })
      return
    case 'moveTabToWindow': {
      // A window's only tab is already alone.
      const tabs = await chrome.tabs.query({ windowId })
      if (tabs.length > 1) await chrome.windows.create({ tabId: id })
      return
    }
    case 'lastUsedTab': {
      const target = lastUsed(await chrome.tabs.query({}), id)
      if (target) await activate(target)
      return
    }
    case 'moveTabLeft':
    case 'moveTabRight': {
      const tabs = await chrome.tabs.query({ windowId })
      const by = command === 'moveTabLeft' ? -count : count
      await chrome.tabs.move(id, { index: movedIndex(index, by, tabs.length) })
      return
    }
  }
  const tabs = await chrome.tabs.query({ windowId })
  const target = tabs.find((t) => t.index === targetIndex(command, index, tabs.length, count))
  if (target?.id !== undefined) await chrome.tabs.update(target.id, { active: true })
}
