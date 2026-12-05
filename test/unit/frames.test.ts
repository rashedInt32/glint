import { expect, test } from 'vitest'
import { route } from '../../src/background/frames'
import { parseMessage } from '../../src/background/messages'

const good: Record<string, unknown>[] = [
  { type: 'top', command: 'help', count: 1 },
  { type: 'top', command: 'urlUp', count: 3 },
  { type: 'toast', text: 'Copied' },
  { type: 'hints', op: 'collect', session: 7 },
  { type: 'hints', op: 'end', session: 7 },
  { type: 'hints', op: 'state', session: 7, typed: 'sa', mode: 'background' },
  { type: 'hints', op: 'draw', session: 7, frame: 3, labels: ['sa', '', 'sd'], focus: -1, theme: 'auto', mode: 'click' },
  { type: 'hints', op: 'act', session: 7, frame: 3, index: 2, action: 'newTab' },
  { type: 'hints', op: 'found', session: 7, targets: [{ text: 'next page', weight: 1200 }], frames: 1 },
  { type: 'hints', op: 'key', session: 7, key: 'Escape', shift: false, ctrl: false },
  { type: 'hints', op: 'copy', session: 7, url: 'https://example.com/' },
]

test('accepts every frame message shape', () => {
  for (const m of good) expect(parseMessage(m), JSON.stringify(m)).toEqual(m)
})

test('rejects bad frame messages', () => {
  const bad: unknown[] = [
    { type: 'top', command: 'help' }, // count is required
    { type: 'top', command: 'scrollDown', count: 1 }, // runs fine in the frame itself
    { type: 'top', command: 'closeTab', count: 1 },
    { type: 'toast', text: '' },
    { type: 'toast', text: 'x'.repeat(201) },
    { type: 'hints', op: 'collect' },
    { type: 'hints', op: 'collect', session: -1 },
    { type: 'hints', op: 'collect', session: 7, frame: 0 }, // extra field
    { type: 'hints', op: 'state', session: 7, typed: '<b>', mode: 'click' },
    { type: 'hints', op: 'state', session: 7, typed: 'sa', mode: 'explode' },
    { type: 'hints', op: 'draw', session: 7, frame: 0, labels: [], focus: -1, theme: 'auto', mode: 'click' }, // the top frame draws itself
    { type: 'hints', op: 'draw', session: 7, frame: 3, labels: ['a b'], focus: -1, theme: 'auto', mode: 'click' },
    { type: 'hints', op: 'draw', session: 7, frame: 3, labels: new Array(501).fill('s'), focus: -1, theme: 'auto', mode: 'click' },
    { type: 'hints', op: 'draw', session: 7, frame: 3, labels: [], focus: -1, theme: 'neon', mode: 'click' },
    { type: 'hints', op: 'act', session: 7, frame: 3, index: 500, action: 'click' },
    { type: 'hints', op: 'act', session: 7, frame: 3, index: 0, action: 'delete' },
    { type: 'hints', op: 'found', session: 7, targets: [{ text: 'a', weight: 1, el: {} }], frames: 0 },
    { type: 'hints', op: 'found', session: 7, targets: [{ text: 'a', weight: Number.NaN }], frames: 0 },
    { type: 'hints', op: 'found', session: 7, targets: new Array(501).fill({ text: 'a', weight: 1 }), frames: 0 },
    { type: 'hints', op: 'found', session: 7, targets: [], frames: 0, frame: 0 }, // a child naming its own frame
    { type: 'hints', op: 'key', session: 7, key: '', shift: false, ctrl: false },
    { type: 'hints', op: 'key', session: 7, key: 'a', shift: 'no', ctrl: false },
    { type: 'hints', op: 'copy', session: 7, url: 'x'.repeat(8193) },
    { type: 'hints', op: 'wipe', session: 7 },
  ]
  for (const raw of bad) expect(parseMessage(raw), JSON.stringify(raw).slice(0, 120)).toBeNull()
})

const parsed = (m: Record<string, unknown>) => {
  const message = parseMessage(m)
  if (!message || message.type === 'tab' || message.type === 'open' || message.type === 'clipboard') throw new Error('not a frame message')
  return message
}

test('a child frame reaches only the top frame, and the worker names the child', () => {
  expect(route(parsed(good[0]!), 4)).toEqual({ to: 0, message: { type: 'run', command: 'help', count: 1 } })
  expect(route(parsed(good[2]!), 4)).toEqual({ to: 0, message: { type: 'toast', text: 'Copied' } })
  const found = route(parsed(good[8]!), 4)
  expect(found).toEqual({ to: 0, message: { ...good[8], frame: 4 } })
  expect(route(parsed(good[9]!), 4)?.message).toMatchObject({ frame: 4 })
  expect(route(parsed(good[10]!), 4)?.message).toMatchObject({ frame: 4 })
})

test('a child frame cannot drive other frames', () => {
  for (const i of [3, 4, 5, 6, 7]) expect(route(parsed(good[i]!), 4), String(i)).toBeNull()
})

test('the top frame broadcasts session changes and addresses one frame to draw or act', () => {
  expect(route(parsed(good[3]!), 0)).toEqual({ to: 'all', message: good[3] })
  expect(route(parsed(good[5]!), 0)?.to).toBe('all')
  expect(route(parsed(good[4]!), 0)?.to).toBe('all')
  expect(route(parsed(good[6]!), 0)).toEqual({ to: 3, message: good[6] })
  expect(route(parsed(good[7]!), 0)).toEqual({ to: 3, message: good[7] })
})

test('the top frame never sends itself child messages', () => {
  for (const i of [0, 2, 8, 9, 10]) expect(route(parsed(good[i]!), 0), String(i)).toBeNull()
})
