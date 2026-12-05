// Frame messages: strict shape checks, then where each one may go.
// A child frame can only ever reach its own tab's top frame. Only the top
// frame (frameId 0) can address child frames, and only in its own tab.
import { maxCount } from '../shared/commands'
import { hintActions, hintModes, maxFrameTargets, topCommandIds, type FrameMessage, type RemoteTarget } from '../shared/frames'

const maxSession = 2 ** 31
const labelText = /^[a-z0-9;,./'[\]-]{0,16}$/

const int = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)
const theme = (v: unknown): v is 'auto' | 'dark' | 'light' => v === 'auto' || v === 'dark' || v === 'light'

function target(v: unknown): RemoteTarget | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
  const t = v as Record<string, unknown>
  if (Object.keys(t).length !== 2 || !str(t.text, 200)) return null
  if (typeof t.weight !== 'number' || !Number.isFinite(t.weight) || t.weight < 0 || t.weight > 20_000) return null
  return { text: t.text, weight: t.weight }
}

// `m` is already a plain object with a string `type`.
export function parseFrameMessage(m: Record<string, unknown>): FrameMessage | null {
  const keys = Object.keys(m).length
  if (m.type === 'top') {
    return keys === 3 && oneOf(topCommandIds, m.command) && int(m.count, 1, maxCount) ? { type: 'top', command: m.command, count: m.count } : null
  }
  if (m.type === 'toast') return keys === 2 && str(m.text, 200) && m.text.length > 0 ? { type: 'toast', text: m.text } : null
  if (m.type !== 'hints' || !int(m.session, 0, maxSession)) return null
  const session = m.session
  switch (m.op) {
    case 'collect':
    case 'end':
      return keys === 3 ? { type: 'hints', op: m.op, session } : null
    case 'state':
      return keys === 5 && str(m.typed, 16) && labelText.test(m.typed) && oneOf(hintModes, m.mode)
        ? { type: 'hints', op: 'state', session, typed: m.typed, mode: m.mode }
        : null
    case 'draw': {
      if (keys !== 8 || !int(m.frame, 1, maxSession) || !int(m.focus, -1, maxFrameTargets - 1)) return null
      if (!theme(m.theme) || !oneOf(hintModes, m.mode) || !Array.isArray(m.labels) || m.labels.length > maxFrameTargets) return null
      const labels = m.labels as unknown[]
      if (!labels.every((l) => typeof l === 'string' && labelText.test(l))) return null
      return { type: 'hints', op: 'draw', session, frame: m.frame, labels: labels as string[], focus: m.focus, theme: m.theme, mode: m.mode }
    }
    case 'act':
      return keys === 6 && int(m.frame, 1, maxSession) && int(m.index, 0, maxFrameTargets - 1) && oneOf(hintActions, m.action)
        ? { type: 'hints', op: 'act', session, frame: m.frame, index: m.index, action: m.action }
        : null
    case 'found': {
      if (keys !== 5 || !int(m.frames, 0, 1000) || !Array.isArray(m.targets) || m.targets.length > maxFrameTargets) return null
      const targets = (m.targets as unknown[]).map(target)
      if (targets.some((t) => t === null)) return null
      return { type: 'hints', op: 'found', session, targets: targets as RemoteTarget[], frames: m.frames }
    }
    case 'key':
      return keys === 6 && str(m.key, 32) && m.key.length > 0 && typeof m.shift === 'boolean' && typeof m.ctrl === 'boolean'
        ? { type: 'hints', op: 'key', session, key: m.key, shift: m.shift, ctrl: m.ctrl }
        : null
    case 'copy':
      return keys === 4 && str(m.url, 8192) && m.url.length > 0 ? { type: 'hints', op: 'copy', session, url: m.url } : null
  }
  return null
}

export type Route = { to: number | 'all'; message: unknown }

// Where a parsed frame message goes, given the frame that sent it.
// null drops it: a message in the wrong direction is never forwarded.
export function route(message: FrameMessage, from: number): Route | null {
  const fromTop = from === 0
  if (message.type === 'top') return fromTop ? null : { to: 0, message: { type: 'run', command: message.command, count: message.count } }
  if (message.type === 'toast') return fromTop ? null : { to: 0, message }
  switch (message.op) {
    case 'collect':
    case 'state':
    case 'end':
      return fromTop ? { to: 'all', message } : null
    case 'draw':
    case 'act':
      return fromTop ? { to: message.frame, message } : null
    case 'found':
    case 'key':
    case 'copy':
      return fromTop ? null : { to: 0, message: { ...message, frame: from } }
  }
}
