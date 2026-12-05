import { expect, test } from 'vitest'
import { matchBlocks, pieceAt, queryPattern, type Block } from '../../src/content/find'

const all = (query: string, text: string): string[] => [...text.matchAll(queryPattern(query)!)].map((m) => m[0])

test('smartcase: lowercase finds any case, an uppercase letter makes it exact', () => {
  expect(all('needle', 'Needle needle NEEDLE')).toEqual(['Needle', 'needle', 'NEEDLE'])
  expect(all('Needle', 'Needle needle NEEDLE')).toEqual(['Needle'])
})

test('spaces match any run of whitespace, and regex characters are literal', () => {
  expect(all('foo bar', 'foo\n   bar foobar')).toEqual(['foo\n   bar'])
  expect(all('a.b (c)', 'a.b (c) axb (c)')).toEqual(['a.b (c)'])
  expect(all('é', 'café CAFÉ')).toEqual(['é', 'É'])
})

test('an empty or blank query is no search', () => {
  expect(queryPattern('')).toBeNull()
  expect(queryPattern('   ')).toBeNull()
})

test('matches come in page order, stop at the cap, and respect the veto', () => {
  const blocks: Block[] = [
    { text: 'one ab two ab', starts: [0] },
    { text: 'ab', starts: [0] },
  ]
  const hits = matchBlocks(blocks, queryPattern('ab')!, 10)
  expect(hits).toEqual([{ block: 0, start: 4, end: 6 }, { block: 0, start: 11, end: 13 }, { block: 1, start: 0, end: 2 }])
  expect(matchBlocks(blocks, queryPattern('ab')!, 2)).toHaveLength(2)
  expect(matchBlocks(blocks, queryPattern('ab')!, 10, (h) => h.block === 1)).toEqual([{ block: 1, start: 0, end: 2 }])
})

test('an offset maps to the text node it falls in, empty nodes included', () => {
  // Pieces: "Read " (0), "" (5), "the docs" (5), " today" (13)
  const starts = [0, 5, 5, 13]
  expect(pieceAt(starts, 0)).toBe(0)
  expect(pieceAt(starts, 4)).toBe(0)
  expect(pieceAt(starts, 5)).toBe(2)
  expect(pieceAt(starts, 12)).toBe(2)
  expect(pieceAt(starts, 13)).toBe(3)
})
