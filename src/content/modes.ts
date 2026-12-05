// The shape every keyboard-owning mode shares: hints, help, find, visual,
// the omnibar and one-key prompts. While one is active it gets every key first.
import type { CommandId } from '../shared/commands'
import type { KeyEventLike, RunContext } from './engine'

export type KeyMode = {
  active(): boolean
  // True when the mode used the key, so the engine swallows it.
  key(e: KeyEventLike): boolean
  // Shift and Ctrl presses and releases while active.
  modifier?(e: KeyEventLike): void
  stop(): void
}

export type Commands = Partial<Record<CommandId, (ctx: RunContext) => void>>

export type Feature = KeyMode & { commands: Commands }
