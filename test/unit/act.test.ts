import { expect, test } from 'vitest'
import { effectiveAction } from '../../src/content/hints/act'

const none = { shift: false, ctrl: false }
const shift = { shift: true, ctrl: false }
const ctrl = { shift: false, ctrl: true }

test('no modifier keeps the mode', () => {
  expect(effectiveAction('click', none)).toBe('click')
  expect(effectiveAction('newTab', none)).toBe('newTab')
})

test('Shift flips between this tab and a background tab, like Vimium', () => {
  expect(effectiveAction('click', shift)).toBe('newTab')
  expect(effectiveAction('newTab', shift)).toBe('click')
})

test('Ctrl opens a front tab from either mode', () => {
  expect(effectiveAction('click', ctrl)).toBe('newTabActive')
  expect(effectiveAction('newTab', ctrl)).toBe('newTabActive')
})

test('copy ignores modifiers', () => {
  expect(effectiveAction('copy', shift)).toBe('copy')
  expect(effectiveAction('copy', ctrl)).toBe('copy')
})
