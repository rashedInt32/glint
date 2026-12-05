// Offscreen document: reads the clipboard for the service worker, then the
// worker closes it. It answers only the worker. Content scripts can't ask it,
// since their messages carry a tab.
const area = document.getElementById('paste') as HTMLTextAreaElement

chrome.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
  const fromWorker = sender.id === chrome.runtime.id && sender.tab === undefined && sender.url?.endsWith('/background.js')
  if (!fromWorker || typeof raw !== 'object' || raw === null || (raw as { type?: unknown }).type !== 'glint:paste') return undefined
  area.value = ''
  area.focus()
  document.execCommand('paste')
  const text = area.value
  area.value = ''
  reply(text)
  return undefined
})
