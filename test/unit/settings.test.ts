import { describe, expect, test } from 'vitest'
import { normalizeHost, ruleFor, toggleSite } from '../../src/shared/rules'
import { defaults, maxRules, parseSettings, type Rule } from '../../src/shared/settings'

describe('parseSettings', () => {
  test('empty or junk storage gives the defaults', () => {
    for (const raw of [undefined, null, 'x', 42, [], {}]) expect(parseSettings(raw)).toEqual(defaults)
  })

  test('valid values come through', () => {
    const raw = {
      hintChars: 'asdf', theme: 'dark', smoothScroll: false, scrollStep: 80,
      rules: [{ host: 'mail.google.com', mode: 'off' }, { host: '*.x.com', mode: 'pass', keys: 'jk' }],
      keymap: { n: 'scrollDown', gh: 'back' },
      searchUrl: 'https://duckduckgo.com/?q=%s',
    }
    expect(parseSettings(raw)).toEqual(raw)
  })

  test('each bad field falls back on its own', () => {
    const s = parseSettings({ hintChars: 'a', theme: 'neon', smoothScroll: 'yes', scrollStep: 9000, rules: 'nope', keymap: [] })
    expect(s).toEqual(defaults)
  })

  test('hint chars must be 2+ distinct, typeable characters', () => {
    expect(parseSettings({ hintChars: 'aa' }).hintChars).toBe(defaults.hintChars)
    expect(parseSettings({ hintChars: 'a b' }).hintChars).toBe(defaults.hintChars)
    expect(parseSettings({ hintChars: 'AB' }).hintChars).toBe(defaults.hintChars)
    expect(parseSettings({ hintChars: 'a<' }).hintChars).toBe(defaults.hintChars)
    expect(parseSettings({ hintChars: 'jk;' }).hintChars).toBe('jk;')
  })

  test('scroll step must be a whole number in range', () => {
    expect(parseSettings({ scrollStep: 60.5 }).scrollStep).toBe(60)
    expect(parseSettings({ scrollStep: 5 }).scrollStep).toBe(60)
    expect(parseSettings({ scrollStep: 500 }).scrollStep).toBe(500)
  })

  test('bad rules are dropped one by one', () => {
    const rules = parseSettings({
      rules: [
        { host: 'ok.com', mode: 'off' },
        { host: 'https://bad.com', mode: 'off' },     // not a host
        { host: 'Upper.com', mode: 'off' },           // hosts are stored lowercase
        { host: 'a.com:8080', mode: 'off' },          // no ports
        { host: 'b.com', mode: 'pass' },              // pass needs keys
        { host: 'c.com', mode: 'pass', keys: '' },
        { host: 'd.com', mode: 'sometimes' },
        null,
        { host: '*.e.com', mode: 'pass', keys: 'j', extra: 1 },
      ],
    }).rules
    expect(rules).toEqual([{ host: 'ok.com', mode: 'off' }, { host: '*.e.com', mode: 'pass', keys: 'j' }])
  })

  test('rule count is capped', () => {
    const many = Array.from({ length: maxRules + 20 }, (_, i) => ({ host: `h${i}.com`, mode: 'off' }))
    expect(parseSettings({ rules: many }).rules).toHaveLength(maxRules)
  })

  test('keymap keeps only short sequences mapped to real commands', () => {
    const keymap = parseSettings({
      keymap: { n: 'scrollDown', toolong: 'back', ' ': 'back', '\u0007': 'back', z: 'rm -rf', __proto__: 'back' },
    }).keymap
    expect(keymap).toEqual({ n: 'scrollDown' })
  })

  test('a "__proto__" key cannot pollute the prototype', () => {
    const raw = JSON.parse('{"keymap": {"__proto__": {"polluted": "scrollDown"}}}')
    const keymap = parseSettings(raw).keymap
    expect(Object.getPrototypeOf(keymap)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('rules', () => {
  const rules: Rule[] = [
    { host: '*.google.com', mode: 'off' },
    { host: 'docs.google.com', mode: 'pass', keys: 'jk' },
  ]

  test('exact host beats a wildcard', () => {
    expect(ruleFor(rules, 'docs.google.com')).toEqual(rules[1])
  })

  test('a wildcard covers the domain and its subdomains', () => {
    expect(ruleFor(rules, 'mail.google.com')).toEqual(rules[0])
    expect(ruleFor(rules, 'google.com')).toEqual(rules[0])
    expect(ruleFor(rules, 'notgoogle.com')).toBeUndefined()
  })

  test('matching ignores hostname case', () => {
    expect(ruleFor(rules, 'MAIL.Google.com')).toEqual(rules[0])
  })

  test('toggle adds an exact off rule, then removes it', () => {
    const on = toggleSite([], 'x.com')!
    expect(on).toEqual([{ host: 'x.com', mode: 'off' }])
    expect(toggleSite(on, 'x.com')).toEqual([])
  })

  test('toggle on a wildcard-off host removes the wildcard', () => {
    expect(toggleSite(rules, 'mail.google.com')).toEqual([rules[1]])
  })

  test('toggle replaces an exact pass rule with off', () => {
    expect(toggleSite(rules, 'docs.google.com')).toEqual([rules[0], { host: 'docs.google.com', mode: 'off' }])
  })

  test('toggle refuses when the list is full', () => {
    const full = Array.from({ length: maxRules }, (_, i): Rule => ({ host: `h${i}.com`, mode: 'off' }))
    expect(toggleSite(full, 'new.com')).toBeNull()
  })
})

describe('normalizeHost', () => {
  test('pasted URLs become their hostname, lowercase', () => {
    expect(normalizeHost('https://Mail.Google.com/mail/u/0/#inbox')).toBe('mail.google.com')
    expect(normalizeHost('  X.com/home ')).toBe('x.com')
    expect(normalizeHost('*.google.com')).toBe('*.google.com')
    expect(normalizeHost('http://localhost:3000/')).toBe('localhost')
  })
})
