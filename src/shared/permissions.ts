// Optional permissions, for the iframe, the worker and the options page.
// Content scripts have no chrome.permissions, so they ask the worker or open the iframe.
//
// Test builds hold every optional permission as a required one, so e2e can use
// them. A `testDenied` list in local storage stands in for "not granted yet".
import type { Permission } from './omnibar'

async function testDenied(): Promise<string[]> {
  const { testDenied } = await chrome.storage.local.get('testDenied')
  return Array.isArray(testDenied) ? testDenied : []
}

export async function granted(permissions: readonly Permission[]): Promise<boolean> {
  if (permissions.length === 0) return true
  if (__TEST__ && (await testDenied()).some((p) => permissions.includes(p as Permission))) return false
  return chrome.permissions.contains({ permissions: [...permissions] })
}

// Must run inside the user's keypress or click: Chrome rejects the request
// otherwise. So the request starts before any await.
export async function request(permissions: readonly Permission[]): Promise<boolean> {
  const asked = chrome.permissions.request({ permissions: [...permissions] })
  const ok = await asked.catch(() => false)
  if (__TEST__ && ok) {
    const left = (await testDenied()).filter((p) => !permissions.includes(p as Permission))
    await chrome.storage.local.set({ testDenied: left })
  }
  return ok
}

export async function revoke(permissions: readonly Permission[]): Promise<boolean> {
  return chrome.permissions.remove({ permissions: [...permissions] }).catch(() => false)
}
