import { beforeEach, expect, test, vi } from 'vitest'
import { createEngine, type KeyEventLike } from '../../src/content/engine'
import { buildTrie } from '../../src/content/keys'
import { defaultKeymap } from '../../src/shared/commands'

type FakeEvent = KeyEventLike & { prevented: boolean; stopped: boolean }

const key = (k: string, extra: Partial<KeyEventLike> = {}, type = 'keydown'): FakeEvent => {
  const e = {
    type, key: k, code: `Key${k.toUpperCase()}`, repeat: false, isTrusted: true, isComposing: false,
    ctrlKey: false, metaKey: false, altKey: false, prevented: false, stopped: false,
    preventDefault() { e.prevented = true },
    stopImmediatePropagation() { e.stopped = true },
    ...extra,
  }
  return e as FakeEvent
}

let editable = false
let off = false
let passKeys = ''
let wanted = true
const run = vi.fn()
const blurFocus = vi.fn()
const release = vi.fn()
const ran = (): unknown[] => run.mock.calls.map((c) => c[0])
let engine: ReturnType<typeof createEngine>

beforeEach(() => {
  editable = false
  off = false
  passKeys = ''
  wanted = true
  run.mockClear()
  blurFocus.mockClear()
  release.mockClear()
  engine = createEngine({
    trie: buildTrie(defaultKeymap).trie,
    run,
    focusIsEditable: () => editable,
    blurFocus,
    release,
    isOff: () => off,
    passKeys: () => passKeys,
    wants: (command) => wanted || command !== 'findNext',
  })
})

test('mapped key runs its command and is swallowed', () => {
  const e = key('j')
  engine.onKeyDown(e)
  expect(run).toHaveBeenCalledWith('scrollDown', { repeat: false, code: 'KeyJ', count: 1 })
  expect(e.prevented && e.stopped).toBe(true)
})

test('held key reports repeat, keyup reports release', () => {
  engine.onKeyDown(key('j', { repeat: true }))
  expect(run).toHaveBeenCalledWith('scrollDown', { repeat: true, code: 'KeyJ', count: 1 })
  engine.onKeyUp(key('j', {}, 'keyup'))
  expect(release).toHaveBeenCalledWith('KeyJ')
})

test('site rule off passes every key', () => {
  off = true
  const e = key('j')
  engine.onKeyDown(e)
  expect(run).not.toHaveBeenCalled()
  expect(e.stopped).toBe(false)
})

test('pass keys go to the page, other keys still work', () => {
  passKeys = 'jk'
  const j = key('j')
  engine.onKeyDown(j)
  expect(j.stopped).toBe(false)
  engine.onKeyDown(key('d'))
  expect(run).toHaveBeenCalledWith('halfPageDown', { repeat: false, code: 'KeyD', count: 1 })
})

test('a pass key still completes a pending sequence', () => {
  passKeys = 't'
  engine.onKeyDown(key('g'))
  engine.onKeyDown(key('t'))
  expect(run).toHaveBeenCalledWith('nextTab', { repeat: false, code: 'KeyT', count: 1 })
})

test('setTrie swaps the keymap live', () => {
  engine.setTrie(buildTrie({ n: 'scrollDown' }).trie)
  engine.onKeyDown(key('j'))
  expect(run).not.toHaveBeenCalled()
  engine.onKeyDown(key('n'))
  expect(run).toHaveBeenCalledWith('scrollDown', { repeat: false, code: 'KeyN', count: 1 })
})

test('keyup and keypress of a swallowed key are swallowed too', () => {
  engine.onKeyDown(key('j'))
  const press = key('j', {}, 'keypress')
  const up = key('j', {}, 'keyup')
  engine.onKeyPress(press)
  engine.onKeyUp(up)
  expect(press.stopped && up.stopped).toBe(true)
  const laterUp = key('j', {}, 'keyup')
  engine.onKeyUp(laterUp)
  expect(laterUp.stopped).toBe(false)
})

test('unmapped key passes through untouched', () => {
  const e = key('q')
  engine.onKeyDown(e)
  expect(run).not.toHaveBeenCalled()
  expect(e.prevented || e.stopped).toBe(false)
})

test('pending prefix is swallowed so the page never sees a stray g', () => {
  const g = key('g')
  engine.onKeyDown(g)
  expect(g.stopped).toBe(true)
  expect(run).not.toHaveBeenCalled()
  engine.onKeyDown(key('g'))
  expect(ran()).toContain('scrollTop')
})

test('Shift alone does not break a sequence', () => {
  engine.onKeyDown(key('g'))
  engine.onKeyDown(key('Shift', { code: 'ShiftLeft' }))
  engine.onKeyDown(key('T', { code: 'KeyT' }))
  expect(ran()).toContain('prevTab')
})

test('untrusted events are ignored', () => {
  const e = key('x', { isTrusted: false })
  engine.onKeyDown(e)
  expect(run).not.toHaveBeenCalled()
  expect(e.stopped).toBe(false)
})

test('IME composition is ignored', () => {
  engine.onKeyDown(key('j', { isComposing: true }))
  expect(run).not.toHaveBeenCalled()
})

test('modifier combos pass through and reset a pending sequence', () => {
  engine.onKeyDown(key('g'))
  const e = key('t', { metaKey: true })
  engine.onKeyDown(e)
  expect(e.stopped).toBe(false)
  engine.onKeyDown(key('t'))
  expect(ran()).toContain('newTab')
})

test('keys typed into an editable field go to the page', () => {
  editable = true
  const e = key('j')
  engine.onKeyDown(e)
  expect(run).not.toHaveBeenCalled()
  expect(e.stopped).toBe(false)
})

test('Escape in an editable field blurs it', () => {
  editable = true
  const e = key('Escape', { code: 'Escape' })
  engine.onKeyDown(e)
  expect(blurFocus).toHaveBeenCalled()
  expect(e.stopped).toBe(true)
})

test('Escape with nothing to do belongs to the page', () => {
  const e = key('Escape', { code: 'Escape' })
  engine.onKeyDown(e)
  expect(e.stopped).toBe(false)
})

test('Escape cancels a pending sequence', () => {
  engine.onKeyDown(key('g'))
  const esc = key('Escape', { code: 'Escape' })
  engine.onKeyDown(esc)
  expect(esc.stopped).toBe(true)
  engine.onKeyDown(key('g'))
  expect(run).not.toHaveBeenCalled()
})

test('insert mode passes every key until Escape', () => {
  engine.onKeyDown(key('i'))
  expect(engine.mode()).toBe('insert')
  const j = key('j')
  engine.onKeyDown(j)
  expect(j.stopped).toBe(false)
  expect(run).not.toHaveBeenCalled()
  engine.onKeyDown(key('Escape', { code: 'Escape' }))
  expect(engine.mode()).toBe('normal')
  engine.onKeyDown(key('j'))
  expect(ran()).toContain('scrollDown')
})

const digit = (d: string) => key(d, { code: `Digit${d}` })

test('a typed count reaches the command, and the digits still reach the page', () => {
  const five = digit('5')
  engine.onKeyDown(five)
  expect(five.stopped).toBe(false)
  engine.onKeyDown(digit('2'))
  engine.onKeyDown(key('j'))
  expect(run).toHaveBeenLastCalledWith('scrollDown', { repeat: false, code: 'KeyJ', count: 52 })
  engine.onKeyDown(key('j'))
  expect(run).toHaveBeenLastCalledWith('scrollDown', { repeat: false, code: 'KeyJ', count: 1 })
})

test('counts work across a sequence, cap at 99, and 0 alone is no count', () => {
  for (const d of '3') engine.onKeyDown(digit(d))
  engine.onKeyDown(key('g'))
  engine.onKeyDown(key('t'))
  expect(run).toHaveBeenLastCalledWith('nextTab', { repeat: false, code: 'KeyT', count: 3 })
  for (const d of '12345') engine.onKeyDown(digit(d))
  engine.onKeyDown(key('j'))
  expect(run).toHaveBeenLastCalledWith('scrollDown', { repeat: false, code: 'KeyJ', count: 99 })
  engine.onKeyDown(digit('0'))
  engine.onKeyDown(key('j'))
  expect(run).toHaveBeenLastCalledWith('scrollDown', { repeat: false, code: 'KeyJ', count: 1 })
})

test('g0 still works: a digit inside a sequence is a key, not a count', () => {
  engine.onKeyDown(key('g'))
  const zero = digit('0')
  engine.onKeyDown(zero)
  expect(zero.stopped).toBe(true)
  expect(ran()).toEqual(['firstTab'])
})

test('Escape and unmapped keys drop a count', () => {
  engine.onKeyDown(digit('4'))
  engine.onKeyDown(key('Escape', { code: 'Escape' }))
  engine.onKeyDown(key('j'))
  expect(run).toHaveBeenLastCalledWith('scrollDown', { repeat: false, code: 'KeyJ', count: 1 })
  engine.onKeyDown(digit('4'))
  engine.onKeyDown(key('q'))
  engine.onKeyDown(key('j'))
  expect(run).toHaveBeenLastCalledWith('scrollDown', { repeat: false, code: 'KeyJ', count: 1 })
})

test('Alt keys are read from the physical key, so Mac Alt+f still means <a-f>', () => {
  const e = key('ƒ', { code: 'KeyF', altKey: true })
  engine.onKeyDown(e)
  expect(e.stopped).toBe(true)
  expect(ran()).toEqual(['hintMulti'])
  const unmapped = key('∑', { code: 'KeyW', altKey: true })
  engine.onKeyDown(unmapped)
  expect(unmapped.stopped).toBe(false)
})

test('a command that is not wanted leaves its key with the page', () => {
  wanted = false
  const n = key('n')
  engine.onKeyDown(n)
  expect(n.stopped).toBe(false)
  expect(run).not.toHaveBeenCalled()
  wanted = true
  engine.onKeyDown(key('n'))
  expect(ran()).toEqual(['findNext'])
})
