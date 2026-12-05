// Waits for one key after a command, like the letter after m or `.
// Escape cancels. A named key like an arrow cancels and still does its job.
import type { KeyEventLike } from './engine'
import type { KeyMode } from './modes'

export type Prompt = KeyMode & { ask(next: (key: string) => void): void }

export function createPrompt(): Prompt {
  let pending: ((key: string) => void) | null = null
  return {
    ask(next) {
      pending = next
    },
    active: () => pending !== null,
    key(e: KeyEventLike) {
      const next = pending
      pending = null
      if (e.key === 'Escape') return true
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false
      next?.(e.key)
      return true
    },
    stop() {
      pending = null
    },
  }
}
