// Messages between frames of one tab. Content scripts can't reach each other,
// so they go through the service worker. Only the top frame coordinates hints:
// it collects targets from child frames, hands out labels, and reads the keys.
import type { CommandId } from './commands'
import type { Theme } from './settings'
import type { HintAction } from '../content/hints/act'

// Commands a child frame hands to the top frame. They need the whole screen,
// or they're about the tab rather than the frame, like yy and r.
export const topCommandIds = [
  'help', 'tabSearch', 'openUrl', 'openUrlNewTab', 'openBookmark', 'openBookmarkNewTab',
  'openClipboard', 'openClipboardNewTab', 'hintClick', 'hintNewTab', 'hintMulti', 'hintHover', 'hintCopy',
  'copyUrl', 'reload', 'urlUp', 'urlRoot', 'nextPage', 'prevPage',
] as const satisfies readonly CommandId[]

export type TopCommandId = (typeof topCommandIds)[number]

export const hintActions = ['click', 'newTab', 'newTabActive', 'copy', 'hover'] as const satisfies readonly HintAction[]

// The tint hints show: where a pick will open, or what it will do.
export const hintModes = ['click', 'background', 'foreground', 'copy', 'hover'] as const
export type HintMode = (typeof hintModes)[number]

export type RemoteTarget = { text: string; weight: number }

// A frame's targets are capped, so a hostile page can't flood the top frame.
export const maxFrameTargets = 500

// What content scripts send. `frame` is never trusted from a child: the worker
// fills it in from sender.frameId when it forwards to the top frame.
export type FrameMessage =
  | { type: 'top'; command: TopCommandId; count: number }
  | { type: 'toast'; text: string }
  // top frame to every child frame
  | { type: 'hints'; op: 'collect'; session: number }
  | { type: 'hints'; op: 'state'; session: number; typed: string; mode: HintMode }
  | { type: 'hints'; op: 'end'; session: number }
  // top frame to one child frame
  | { type: 'hints'; op: 'draw'; session: number; frame: number; labels: string[]; focus: number; theme: Theme; mode: HintMode }
  | { type: 'hints'; op: 'act'; session: number; frame: number; index: number; action: HintAction }
  // child frame to the top frame
  | { type: 'hints'; op: 'found'; session: number; targets: RemoteTarget[]; frames: number }
  | { type: 'hints'; op: 'key'; session: number; key: string; shift: boolean; ctrl: boolean }
  | { type: 'hints'; op: 'copy'; session: number; url: string }

// What the top frame receives from a child, with the sender's frame filled in.
export type FromChild = Extract<FrameMessage, { op: 'found' | 'key' | 'copy' }> & { frame: number }
