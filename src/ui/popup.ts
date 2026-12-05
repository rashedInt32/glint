// Popup: shows whether glint is on for the current site and flips it.
// activeTab grants the tab's URL only after the user clicks the toolbar button.
import { ruleFor, toggleSite } from '../shared/rules'
import { isHost, loadSettings } from '../shared/settings'

const status = document.getElementById('status')!
const button = document.getElementById('toggle') as HTMLButtonElement

// Builds the status line with textContent only. Hostnames come from pages.
function say(parts: [text: string, className?: string][]): void {
  status.replaceChildren(
    ...parts.map(([text, className]) => {
      const span = document.createElement('span')
      span.textContent = text
      if (className) span.className = className
      return span
    }),
  )
}

async function currentHost(): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.url) return null
  const url = new URL(tab.url)
  return /^https?:$/.test(url.protocol) && isHost(url.hostname) ? url.hostname : null
}

async function render(host: string): Promise<void> {
  const { rules } = await loadSettings()
  const rule = ruleFor(rules, host)
  const off = rule?.mode === 'off'
  const parts: [string, string?][] = [[off ? 'Off' : 'On', off ? 'off' : 'on'], [' for '], [host, 'host']]
  if (rule && rule.host !== host) parts.push([` by rule ${rule.host}`])
  if (rule?.mode === 'pass') parts.push([`, passing ${rule.keys}`])
  say(parts)
  button.textContent = off ? 'Turn on here' : 'Turn off here'
  button.hidden = false
}

async function main(): Promise<void> {
  const host = await currentHost()
  if (!host) {
    say([["glint can't run on this page."]])
    return
  }
  button.addEventListener('click', async () => {
    const { rules } = await loadSettings()
    const next = toggleSite(rules, host)
    if (!next) {
      say([['Too many site rules. Remove some in options.']])
      return
    }
    await chrome.storage.sync.set({ rules: next })
    await render(host)
  })
  await render(host)
}

document.getElementById('options')!.addEventListener('click', (event) => {
  event.preventDefault()
  void chrome.runtime.openOptionsPage()
})

void main()
