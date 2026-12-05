import { expect, test } from 'vitest'
import { matchesPattern, rootUrl, upUrl } from '../../src/content/nav'

test('gu drops the query and hash, then one path level per count', () => {
  expect(upUrl('https://github.com/a/b/issues?q=x#top')).toBe('https://github.com/a/b')
  expect(upUrl('https://github.com/a/b/issues')).toBe('https://github.com/a/b')
  expect(upUrl('https://site.com/docs/guide/')).toBe('https://site.com/docs')
  expect(upUrl('https://github.com/a/b/issues', 2)).toBe('https://github.com/a')
  expect(upUrl('https://github.com/a/b/issues', 9)).toBe('https://github.com/')
  expect(upUrl('https://site.com/?q=1')).toBe('https://site.com/')
})

test('gu does nothing at the root or on odd URLs', () => {
  expect(upUrl('https://site.com/')).toBeNull()
  expect(upUrl('chrome://settings/privacy')).toBeNull()
  expect(upUrl('javascript:alert(1)')).toBeNull()
  expect(upUrl('not a url')).toBeNull()
})

test('gU goes to the site root', () => {
  expect(rootUrl('https://github.com/a/b?q=1')).toBe('https://github.com/')
  expect(rootUrl('https://github.com/')).toBeNull()
  expect(rootUrl('file:///Users/me/a.html')).toBeNull()
})

test('pager words match whole words in short link text', () => {
  expect(matchesPattern('Next', 'next')).toBe(true)
  expect(matchesPattern('Next page', 'next')).toBe(true)
  expect(matchesPattern('  NEXT  ', 'next')).toBe(true)
  expect(matchesPattern('Older posts', 'older')).toBe(true)
  expect(matchesPattern('Nextcloud', 'next')).toBe(false)
  expect(matchesPattern('previous', 'prev')).toBe(false)
  expect(matchesPattern('What to read next if you liked this one', 'next')).toBe(false)
})

test('arrows match at either end, plain < and > only when they stand apart', () => {
  expect(matchesPattern('Next ›', '›')).toBe(true)
  expect(matchesPattern('»', '»')).toBe(true)
  expect(matchesPattern('Next >', '>')).toBe(true)
  expect(matchesPattern('>', '>')).toBe(true)
  expect(matchesPattern('a>b', '>')).toBe(false)
  expect(matchesPattern('<< First', '<<')).toBe(true)
})
