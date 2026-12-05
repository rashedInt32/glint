import { afterEach, expect, test } from 'vitest'
import { deepActiveElement, isEditable } from '../../src/content/editable'

afterEach(() => {
  document.body.innerHTML = ''
})

const make = (html: string): Element => {
  document.body.innerHTML = html
  return document.body.firstElementChild!
}

test('text-like inputs are editable', () => {
  for (const type of ['text', 'search', 'email', 'password', 'number', 'url']) {
    expect(isEditable(make(`<input type="${type}">`)), type).toBe(true)
  }
})

test('non-text inputs are not editable', () => {
  for (const type of ['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file']) {
    expect(isEditable(make(`<input type="${type}">`)), type).toBe(false)
  }
})

test('readonly and disabled fields are not editable', () => {
  expect(isEditable(make('<input readonly>'))).toBe(false)
  expect(isEditable(make('<input disabled>'))).toBe(false)
  expect(isEditable(make('<textarea readonly></textarea>'))).toBe(false)
})

test('textarea, select and contenteditable are editable', () => {
  expect(isEditable(make('<textarea></textarea>'))).toBe(true)
  expect(isEditable(make('<select><option>a</option></select>'))).toBe(true)
  expect(isEditable(make('<div contenteditable="true">x</div>'))).toBe(true)
})

test('plain elements and null are not editable', () => {
  expect(isEditable(make('<button>b</button>'))).toBe(false)
  expect(isEditable(make('<a href="#">a</a>'))).toBe(false)
  expect(isEditable(null)).toBe(false)
})

test('focus is followed into open shadow roots', () => {
  const host = make('<div></div>')
  const input = document.createElement('input')
  host.attachShadow({ mode: 'open' }).append(input)
  input.focus()
  expect(deepActiveElement()).toBe(input)
})
