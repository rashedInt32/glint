// Message checks. Content scripts live in page processes, so a compromised page
// process could send anything. Only exact, known shapes get through.
import { isTabCommandId, maxCount, openableUrl, type Message } from '../shared/commands'
import { parseFrameMessage } from './frames'

const maxUrlLength = 8192

export function parseMessage(raw: unknown): Message | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const m = raw as Record<string, unknown>
  const keys = Object.keys(m).length
  if (
    m.type === 'tab' && keys === 3 && isTabCommandId(m.command)
    && typeof m.count === 'number' && Number.isInteger(m.count) && m.count >= 1 && m.count <= maxCount
  ) {
    return { type: 'tab', command: m.command, count: m.count }
  }
  if (
    m.type === 'open' && keys === 3 && typeof m.active === 'boolean'
    && typeof m.url === 'string' && m.url.length <= maxUrlLength && openableUrl(m.url)
  ) {
    return { type: 'open', url: m.url, active: m.active }
  }
  if (m.type === 'clipboard' && keys === 2 && typeof m.newTab === 'boolean') return { type: 'clipboard', newTab: m.newTab }
  return parseFrameMessage(m)
}

// Only our own content scripts, and only from a real frame of a real tab.
export const trustedSender = (
  sender: chrome.runtime.MessageSender,
  ownId: string,
): sender is chrome.runtime.MessageSender & { tab: chrome.tabs.Tab & { id: number }; frameId: number } =>
  sender.id === ownId && sender.tab?.id !== undefined && typeof sender.frameId === 'number'
