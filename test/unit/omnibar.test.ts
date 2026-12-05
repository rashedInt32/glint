import { describe, expect, test } from 'vitest'
import { parseMessage } from '../../src/background/messages'
import { match, merge, rank } from '../../src/shared/fuzzy'
import { frameHash, parseFrameHash, parseFrameMessage } from '../../src/shared/omnibar'
import { displayUrl, toUrl } from '../../src/shared/search'
import { defaults, parseSearchUrl, parseSettings } from '../../src/shared/settings'

const search = 'https://search.example/?q=%s'
const nonce = '0b6f2c1e-8a3d-4f5b-9c7e-1d2e3f4a5b6c'

describe('fuzzy matching', () => {
  test('every word must match, in the title or the URL', () => {
    expect(match('git hub', 'GitHub', 'https://github.com')).not.toBeNull()
    expect(match('git lab', 'GitHub', 'https://github.com')).toBeNull()
    expect(match('', 'anything', 'https://x.y')).toEqual({ score: 0, title: [], url: [] })
  })

  test('scattered letters match titles, like initials', () => {
    const m = match('gml', 'Gmail inbox', 'https://mail.google.com')
    expect(m).not.toBeNull()
    expect(m!.title).toEqual([[0, 2], [4, 5]])
    expect(match('zq', 'Gmail inbox', 'https://mail.google.com')).toBeNull()
  })

  test('word starts beat middles, titles beat URLs, exact beats scattered', () => {
    const ranked = rank(
      [
        { t: 'Docs portal', u: 'https://example.com/docs' },
        { t: 'My documents', u: 'https://drive.example' },
        { t: 'Dark octopus cave', u: 'https://x.example' }, // d-o-c scattered
        { t: 'Paradox', u: 'https://example.com/paradocs' },
      ],
      'doc',
      (r) => [r.t, r.u],
    )
    expect(ranked.map((r) => r.t)).toEqual(['Docs portal', 'My documents', 'Paradox', 'Dark octopus cave'])
  })

  test('equal scores keep input order, so recency survives', () => {
    const ranked = rank([{ t: 'a one' }, { t: 'a two' }, { t: 'a six' }], 'a', (r) => [r.t, ''])
    expect(ranked.map((r) => r.t)).toEqual(['a one', 'a two', 'a six'])
  })

  test('highlight ranges merge when they touch or overlap', () => {
    expect(merge([[5, 7], [0, 2], [1, 3], [7, 9]])).toEqual([[0, 3], [5, 9]])
  })
})

describe('URL or search', () => {
  test('URLs as typed open as URLs', () => {
    expect(toUrl('https://example.com/a?b=1', search)).toEqual({ url: 'https://example.com/a?b=1', search: false })
    expect(toUrl('example.com', search)).toEqual({ url: 'https://example.com/', search: false })
    expect(toUrl('docs.example.co.uk/path#x', search)).toEqual({ url: 'https://docs.example.co.uk/path#x', search: false })
    expect(toUrl('localhost:3000', search)).toEqual({ url: 'http://localhost:3000/', search: false })
    expect(toUrl('192.168.0.1/admin', search)).toEqual({ url: 'http://192.168.0.1/admin', search: false })
    expect(toUrl('  example.com  ', search)?.url).toBe('https://example.com/')
  })

  test('words, and things that only look like hosts, are searches', () => {
    expect(toUrl('hello world', search)).toEqual({ url: 'https://search.example/?q=hello%20world', search: true })
    expect(toUrl('e.g', search)?.search).toBe(true)
    expect(toUrl('v1.2', search)?.search).toBe(true)
    expect(toUrl('a  b\n c', search)?.url).toBe('https://search.example/?q=a%20b%20c')
  })

  test('script and data URLs never open: they become searches', () => {
    for (const text of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>x</script>', 'chrome://settings', 'vbscript:x']) {
      const target = toUrl(text, search)
      expect(target?.search, text).toBe(true)
      expect(target?.url.startsWith('https://search.example/'), text).toBe(true)
    }
  })

  test('empty or huge text opens nothing', () => {
    expect(toUrl('   ', search)).toBeNull()
    expect(toUrl('x'.repeat(9000), search)).toBeNull()
  })

  test('rows show URLs without https:// or a lone trailing slash', () => {
    expect(displayUrl('https://example.com/')).toBe('example.com')
    expect(displayUrl('https://example.com/a/')).toBe('example.com/a/')
    expect(displayUrl('http://localhost:3000/')).toBe('http://localhost:3000/')
  })
})

describe('search URL setting', () => {
  test('https with %s only', () => {
    expect(parseSearchUrl('https://duckduckgo.com/?q=%s')).toBe('https://duckduckgo.com/?q=%s')
    expect(parseSearchUrl('https://kagi.com/search?q=%s&r=%s')).toBe('https://kagi.com/search?q=%s&r=%s')
    for (const bad of ['http://example.com/?q=%s', 'https://example.com/?q=', 'javascript:%s', 'https://user:pw@example.com/?q=%s', 'https://%s', 'https://%s.example.com/', 42, null, `https://x.com/?q=%s${'a'.repeat(600)}`]) {
      expect(parseSearchUrl(bad), String(bad)).toBeUndefined()
    }
  })

  test('a bad stored value falls back to the default', () => {
    expect(parseSettings({ searchUrl: 'http://evil.example/?q=%s' }).searchUrl).toBe(defaults.searchUrl)
  })
})

describe('frame hash and messages', () => {
  test('the hash round-trips and rejects anything else', () => {
    const config = { nonce, mode: 'tabs', scheme: 'dark' } as const
    expect(parseFrameHash(frameHash(config))).toEqual(config)
    for (const bad of ['', '#', `#${nonce}`, `#${nonce}.tabs`, `#${nonce}.evil.dark`, `#${nonce}.tabs.blue`, `#not-a-uuid.tabs.dark`, `#${nonce}.tabs.dark.extra`]) {
      expect(parseFrameHash(bad), bad).toBeNull()
    }
  })

  test('iframe messages must match the exact shape', () => {
    expect(parseFrameMessage({ type: 'glint:omnibar', nonce, action: 'close' })).toEqual({ type: 'glint:omnibar', nonce, action: 'close' })
    expect(parseFrameMessage({ type: 'glint:omnibar', nonce, action: 'retry' })?.action).toBe('retry')
    const bad: unknown[] = [
      null, 'close', [], {},
      { type: 'glint:omnibar', nonce, action: 'open' },
      { type: 'glint:omnibar', nonce: 'x', action: 'close' },
      { type: 'glint:omnibar', nonce, action: 'close', url: 'https://x.y' },
      { type: 'tab', nonce, action: 'close' },
    ]
    for (const raw of bad) expect(parseFrameMessage(raw), JSON.stringify(raw)).toBeNull()
  })

  test('the clipboard message to the worker is exactly { type, newTab }', () => {
    expect(parseMessage({ type: 'clipboard', newTab: true })).toEqual({ type: 'clipboard', newTab: true })
    expect(parseMessage({ type: 'clipboard', newTab: false })).toEqual({ type: 'clipboard', newTab: false })
    for (const raw of [{ type: 'clipboard' }, { type: 'clipboard', newTab: 'yes' }, { type: 'clipboard', newTab: true, url: 'https://x.y' }, { type: 'clipboard', newTab: true, text: 'x' }]) {
      expect(parseMessage(raw), JSON.stringify(raw)).toBeNull()
    }
  })
})
