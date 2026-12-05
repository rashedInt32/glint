import { expect, test } from 'vitest'
import { lastUsed, movedIndex, targetIndex } from '../../src/background/commands'
import { parseMessage, trustedSender } from '../../src/background/messages'
import { tabCommandIds } from '../../src/shared/commands'

test('accepts every known tab command', () => {
  for (const command of tabCommandIds) {
    expect(parseMessage({ type: 'tab', command, count: 3 })).toEqual({ type: 'tab', command, count: 3 })
  }
})

test('rejects anything else', () => {
  const bad: unknown[] = [
    null, undefined, 'tab', 42, [], ['tab', 'nextTab'],
    {}, { type: 'tab' }, { command: 'nextTab' },
    { type: 'tab', command: 'scrollDown' },        // a real command, but not a tab one
    { type: 'tab', command: 'NEXTTAB' },
    { type: 'open', command: 'nextTab' },
    { type: 'tab', command: 'nextTab', count: 1, tabId: 7 }, // extra field could smuggle a target
    { type: 'tab', command: 'nextTab' },               // count is required
    { type: 'tab', command: 'nextTab', count: 0 },
    { type: 'tab', command: 'nextTab', count: 100 },   // above the cap
    { type: 'tab', command: 'nextTab', count: 1.5 },
    { type: 'tab', command: 'nextTab', count: '2' },
    { type: 'tab', command: { toString: () => 'nextTab' } },
  ]
  for (const raw of bad) expect(parseMessage(raw), JSON.stringify(raw)).toBeNull()
})

test('only our own content scripts in real frames of real tabs are trusted', () => {
  const tab = { id: 3, index: 0, windowId: 1 } as chrome.tabs.Tab
  expect(trustedSender({ id: 'me', tab, frameId: 0 }, 'me')).toBe(true)
  expect(trustedSender({ id: 'me', tab, frameId: 4 }, 'me')).toBe(true)
  expect(trustedSender({ id: 'other', tab, frameId: 0 }, 'me')).toBe(false)
  expect(trustedSender({ id: 'me', frameId: 0 }, 'me')).toBe(false)
  expect(trustedSender({ id: 'me', tab }, 'me')).toBe(false)
  expect(trustedSender({ id: 'me', tab: { ...tab, id: undefined } as chrome.tabs.Tab, frameId: 0 }, 'me')).toBe(false)
})

test('tab switches wrap around the window', () => {
  expect(targetIndex('nextTab', 2, 3)).toBe(0)
  expect(targetIndex('prevTab', 0, 3)).toBe(2)
  expect(targetIndex('nextTab', 0, 3)).toBe(1)
  expect(targetIndex('firstTab', 2, 3)).toBe(0)
  expect(targetIndex('lastTab', 0, 3)).toBe(2)
})

test('counts move several tabs and still wrap', () => {
  expect(targetIndex('nextTab', 1, 5, 3)).toBe(4)
  expect(targetIndex('nextTab', 4, 5, 2)).toBe(1)
  expect(targetIndex('prevTab', 1, 5, 3)).toBe(3)
  expect(targetIndex('prevTab', 0, 3, 7)).toBe(2)
})

test('moved tabs stay inside the window', () => {
  expect(movedIndex(2, -1, 5)).toBe(1)
  expect(movedIndex(0, -3, 5)).toBe(0)
  expect(movedIndex(3, 9, 5)).toBe(4)
})

test('last used tab skips this tab and tabs Chrome has no time for', () => {
  const t = (id: number, lastAccessed?: number) => ({ id, lastAccessed }) as chrome.tabs.Tab
  expect(lastUsed([t(1, 50), t(2, 40), t(3, 30)], 1)?.id).toBe(2)
  expect(lastUsed([t(1, 50), t(2), t(3, 30)], 1)?.id).toBe(3)
  expect(lastUsed([t(1, 50)], 1)).toBeUndefined()
})
