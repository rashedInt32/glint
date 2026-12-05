import { describe, expect, test } from 'vitest'
import { buildTrie, createMatcher } from '../../src/content/keys'
import { defaultKeymap } from '../../src/shared/commands'

describe('buildTrie', () => {
  test('default keymap has no clashes', () => {
    expect(buildTrie(defaultKeymap).dropped).toEqual([])
  })

  test('drops a mapping that would shadow a longer one', () => {
    const { dropped } = buildTrie({ gg: 'scrollTop', g: 'scrollDown' })
    expect(dropped).toEqual(['g'])
  })

  test('drops a longer mapping behind an existing single key', () => {
    const { dropped } = buildTrie({ g: 'scrollDown', gg: 'scrollTop' })
    expect(dropped).toEqual(['gg'])
  })
})

describe('matcher', () => {
  const matcher = () => createMatcher(buildTrie(defaultKeymap).trie)

  test('single key runs at once', () => {
    expect(matcher().feed('j')).toEqual({ kind: 'command', command: 'scrollDown' })
  })

  test('g waits, then resolves every g-sequence', () => {
    for (const [second, command] of [['g', 'scrollTop'], ['i', 'focusInput'], ['t', 'nextTab'], ['T', 'prevTab'], ['0', 'firstTab'], ['$', 'lastTab']] as const) {
      const m = matcher()
      expect(m.feed('g')).toEqual({ kind: 'pending' })
      expect(m.isPending()).toBe(true)
      expect(m.feed(second)).toEqual({ kind: 'command', command })
      expect(m.isPending()).toBe(false)
    }
  })

  test('a dead end mid-sequence retries the key from the root', () => {
    const m = matcher()
    m.feed('g')
    expect(m.feed('j')).toEqual({ kind: 'command', command: 'scrollDown' })
  })

  test('unmapped key is none and leaves no state', () => {
    const m = matcher()
    expect(m.feed('q')).toEqual({ kind: 'none' })
    expect(m.isPending()).toBe(false)
  })

  test('reset clears a pending sequence', () => {
    const m = matcher()
    m.feed('y')
    m.reset()
    expect(m.feed('t')).toEqual({ kind: 'command', command: 'newTab' })
  })
})

describe('tokens', () => {
  test('<a-x> is one key, << is two', async () => {
    const { tokenize, isSequence, formatKeys } = await import('../../src/shared/commands')
    expect(tokenize('<a-f>')).toEqual(['<a-f>'])
    expect(tokenize('<<')).toEqual(['<', '<'])
    expect(tokenize('g<a-p>')).toEqual(['g', '<a-p>'])
    expect(isSequence('<a-f>')).toBe(true)
    expect(isSequence('<a-ff>')).toBe(false) // reads as <, a, -, f, f, >: six keys
    expect(isSequence('abcde')).toBe(false)
    expect(isSequence('a b')).toBe(false)
    expect(formatKeys('<a-p>')).toMatch(/^(⌥|Alt\+)p$/)
  })

  test('the matcher walks Alt tokens like any key', () => {
    const m = createMatcher(buildTrie({ '<a-f>': 'hintMulti', g: 'scrollTop' } as never).trie)
    expect(m.feed('<a-f>')).toEqual({ kind: 'command', command: 'hintMulti' })
    expect(m.starts('g')).toBe(true)
    expect(m.starts('5')).toBe(false)
  })
})
