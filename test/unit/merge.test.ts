import { expect, test } from 'vitest'
import { mergeCandidates, mergeKey } from '../../src/content/hints/merge'
import type { Box, Candidate, Kind } from '../../src/content/hints/types'

const page = 'https://x.com/home'

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })

// Fake candidates. `parent` stands in for DOM ancestry.
type Fake = Candidate & { id: string; parent?: Fake }
const fake = (id: string, kind: Kind, b: Box, extra: Partial<Fake> = {}): Fake =>
  ({ id, kind, box: b, text: id, el: {} as Element, ...extra })

const contains = (outer: Candidate, inner: Candidate): boolean => {
  for (let n: Fake | undefined = inner as Fake; n; n = n.parent) if (n === outer) return true
  return false
}

const ids = (cs: Candidate[]) => cs.map((c) => (c as Fake).id)
const merge = (cs: Candidate[]) => ids(mergeCandidates(cs, { pageUrl: page, contains }))

test('an author avatar, name and handle become one hint on the biggest', () => {
  const avatar = fake('avatar', 'link', box(0, 0, 40, 40), { href: 'https://x.com/theo' })
  const name = fake('name', 'link', box(50, 0, 80, 18), { href: 'https://x.com/theo' })
  const handle = fake('handle', 'link', box(140, 0, 50, 18), { href: 'https://x.com/theo' })
  expect(merge([avatar, name, handle])).toEqual(['avatar'])
})

test('the same author in two tweets keeps one hint per tweet', () => {
  const href = 'https://x.com/theo'
  const t1 = [fake('t1-avatar', 'link', box(0, 0, 40, 40), { href }), fake('t1-name', 'link', box(50, 0, 80, 18), { href })]
  const t2 = [fake('t2-avatar', 'link', box(0, 200, 40, 40), { href }), fake('t2-name', 'link', box(50, 200, 80, 18), { href })]
  expect(merge([...t1, ...t2])).toEqual(['t1-avatar', 't2-avatar'])
})

test('tall avatars in back-to-back posts stay separate', () => {
  const href = 'https://x.com/theo'
  const t1 = fake('t1', 'link', box(0, 12, 40, 92), { href }) // stretched to its row
  const t2 = fake('t2', 'link', box(0, 129, 40, 72), { href }) // 25px below
  expect(merge([t1, t2])).toEqual(['t1', 't2'])
})

test('a name stacked right over its headline link merges', () => {
  const href = 'https://linkedin.com/in/someone'
  const name = fake('name', 'link', box(0, 0, 120, 20), { href })
  const title = fake('title', 'link', box(0, 22, 200, 18), { href })
  expect(merge([name, title])).toEqual(['title'])
})

test('a chain of close same-URL links merges even when the ends are far apart', () => {
  const href = 'https://x.com/theo'
  const a = fake('a', 'link', box(0, 0, 40, 40), { href })
  const b = fake('b', 'link', box(100, 0, 80, 18), { href }) // 60px from a
  const c = fake('c', 'link', box(240, 0, 50, 18), { href }) // 60px from b, 200px from a
  expect(merge([a, b, c])).toEqual(['a'])
})

test('different URLs stay separate', () => {
  const a = fake('a', 'link', box(0, 0, 40, 20), { href: 'https://x.com/a' })
  const b = fake('b', 'link', box(50, 0, 40, 20), { href: 'https://x.com/b' })
  expect(merge([a, b])).toEqual(['a', 'b'])
})

test('javascript: and bare # links are never merged by URL', () => {
  const j1 = fake('j1', 'link', box(0, 0, 40, 20), { href: 'javascript:void(0)' })
  const j2 = fake('j2', 'link', box(50, 0, 40, 20), { href: 'javascript:void(0)' })
  const h1 = fake('h1', 'link', box(100, 0, 40, 20), { href: `${page}#` })
  const h2 = fake('h2', 'link', box(150, 0, 40, 20), { href: `${page}#` })
  expect(merge([j1, j2, h1, h2])).toEqual(['j1', 'j2', 'h1', 'h2'])
})

test('in-page anchors to different sections stay separate', () => {
  expect(mergeKey(`${page}#replies`, page)).toBe(`${page}#replies`)
  expect(mergeKey(page, page)).toBeUndefined()
})

test('a control drawn twice, nested at the same size, keeps the surer kind', () => {
  const wrapper = fake('wrapper', 'role', box(0, 0, 100, 30))
  const button = fake('button', 'button', box(1, 1, 98, 28), { parent: wrapper })
  expect(merge([wrapper, button])).toEqual(['button'])
})

test('on a tie the outer control stays', () => {
  const outer = fake('outer', 'role', box(0, 0, 100, 30))
  const inner = fake('inner', 'role', box(0, 0, 100, 30), { parent: outer })
  expect(merge([outer, inner])).toEqual(['outer'])
})

test('a small control inside a big card keeps its own hint', () => {
  const card = fake('card', 'handler', box(0, 0, 600, 300))
  const like = fake('like', 'button', box(20, 260, 30, 30), { parent: card })
  expect(merge([card, like])).toEqual(['card', 'like'])
})

test('same-size boxes that are not nested stay separate', () => {
  const a = fake('a', 'button', box(0, 0, 100, 30))
  const b = fake('b', 'button', box(0, 0, 100, 30))
  expect(merge([a, b])).toEqual(['a', 'b'])
})
