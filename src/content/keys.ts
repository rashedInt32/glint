// Key sequences as a prefix tree, plus a matcher that walks it one key at a time.
import { tokenize, type CommandId } from '../shared/commands'

export type Trie = Map<string, Trie | CommandId>

export type Step =
  | { kind: 'command'; command: CommandId }
  | { kind: 'pending' }
  | { kind: 'none' }

// A mapping that clashes with an earlier one is dropped and reported,
// e.g. "g" after "gg": one would make the other unreachable.
export function buildTrie(keymap: Readonly<Record<string, CommandId>>): { trie: Trie; dropped: string[] } {
  const trie: Trie = new Map()
  const dropped: string[] = []
  for (const [sequence, command] of Object.entries(keymap)) {
    const keys = tokenize(sequence)
    if (keys.length === 0 || !insert(trie, keys, command)) dropped.push(sequence)
  }
  return { trie, dropped }
}

function insert(trie: Trie, keys: string[], command: CommandId): boolean {
  let node = trie
  for (const [i, key] of keys.entries()) {
    const next = node.get(key)
    if (i === keys.length - 1) {
      if (next !== undefined) return false
      node.set(key, command)
      return true
    }
    if (typeof next === 'string') return false
    if (next === undefined) {
      const child: Trie = new Map()
      node.set(key, child)
      node = child
    } else {
      node = next
    }
  }
  return false
}

export function createMatcher(root: Trie) {
  let node = root
  const feed = (key: string): Step => {
    const next = node.get(key)
    if (next === undefined) {
      if (node === root) return { kind: 'none' }
      // A dead end mid-sequence starts over with this key, so "gj" still scrolls.
      node = root
      return feed(key)
    }
    if (typeof next === 'string') {
      node = root
      return { kind: 'command', command: next }
    }
    node = next
    return { kind: 'pending' }
  }
  return {
    feed,
    reset: () => {
      node = root
    },
    isPending: () => node !== root,
    // Does some sequence start with this key? Digits that don't start one are counts.
    starts: (key: string) => root.has(key),
  }
}
