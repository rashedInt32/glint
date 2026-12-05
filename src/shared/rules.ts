// Site rules. An exact host beats a *.domain wildcard. A wildcard covers the
// domain itself and every subdomain.
import { maxRules, type Rule } from './settings'

const covers = (pattern: string, host: string): boolean => {
  if (!pattern.startsWith('*.')) return false
  const domain = pattern.slice(2)
  return host === domain || host.endsWith(`.${domain}`)
}

export function ruleFor(rules: readonly Rule[], hostname: string): Rule | undefined {
  const host = hostname.toLowerCase()
  return rules.find((r) => r.host === host) ?? rules.find((r) => covers(r.host, host))
}

// The popup's one button. If an off rule applies, remove it, wildcard included.
// Otherwise add an exact off rule, replacing any exact pass rule.
// Returns null when the rule list is full.
export function toggleSite(rules: readonly Rule[], hostname: string): Rule[] | null {
  const host = hostname.toLowerCase()
  const match = ruleFor(rules, host)
  if (match?.mode === 'off') return rules.filter((r) => r !== match)
  const rest = rules.filter((r) => r.host !== host)
  if (rest.length >= maxRules) return null
  return [...rest, { host, mode: 'off' }]
}

// Accepts a bare host or a pasted URL. Hosts are stored lowercase.
export function normalizeHost(input: string): string {
  const value = input.trim().toLowerCase()
  if (!value.includes('://')) return value.replace(/\/.*$/, '')
  try {
    return new URL(value).hostname
  } catch {
    return value
  }
}
