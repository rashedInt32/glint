// The omnibar's page side: o, O, b, B, T, p and P. It mounts glint's
// extension-origin iframe in the overlay and removes it when the iframe says
// it's done. Tab, history, bookmark and clipboard data never pass through
// here. They stay in the iframe and the service worker.
import type { ClipboardReply, Message } from '../shared/commands'
import { frameHash, parseFrameMessage, type OmnibarMode } from '../shared/omnibar'
import type { Theme } from '../shared/settings'
import { prism, tokensFor } from '../shared/theme'
import type { KeyEventLike } from './engine'
import type { Feature } from './modes'
import { openOverlay, pageIsDark, toast, type Overlay } from './overlay'

export type OmnibarDeps = { theme: () => Theme }

type Session = { overlay: Overlay; frame: HTMLIFrameElement; nonce: string; mode: OmnibarMode; previous: Element | null }

// A random v4 UUID. crypto.randomUUID only exists on secure pages.
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function createOmnibar(deps: OmnibarDeps): Feature {
  let s: Session | null = null
  const tokens = () => tokensFor(deps.theme(), pageIsDark)

  // Only glint's own contexts can reach this listener, and only the iframe
  // knows the nonce. It's attached while the omnibar is open, never otherwise.
  function onMessage(raw: unknown, sender: chrome.runtime.MessageSender): undefined {
    const m = sender.id === chrome.runtime.id ? parseFrameMessage(raw) : null
    if (!m || !s || m.nonce !== s.nonce) return undefined
    const retry = m.action === 'retry' && s.mode.startsWith('clipboard') ? s.mode : null
    stop()
    if (retry) void clipboard(retry === 'clipboardNewTab')
    return undefined
  }

  function stop(): void {
    if (!s) return
    const { overlay, previous } = s
    s = null
    try {
      chrome.runtime.onMessage.removeListener(onMessage)
    } catch {
      // The extension reloaded. Nothing left to detach from.
    }
    overlay.close()
    if (previous instanceof HTMLElement && previous !== document.body && previous.isConnected) previous.focus({ preventScroll: true })
    if (__TEST__) document.documentElement.dataset.glintOmnibar = ''
  }

  function show(mode: OmnibarMode): void {
    stop()
    const t = tokens()
    const nonce = uuid()
    const overlay = openOverlay(t)
    const frame = document.createElement('iframe')
    frame.className = 'omnibar'
    frame.title = 'glint'
    frame.src = chrome.runtime.getURL('omnibar.html') + frameHash({ nonce, mode, scheme: t === prism.dark ? 'dark' : 'light' })
    let loads = 0
    frame.addEventListener('load', () => {
      if (s?.frame !== frame) return
      // A second load means something navigated the frame. It isn't glint's any more.
      if (++loads > 1) stop()
      else frame.focus()
    })
    s = { overlay, frame, nonce, mode, previous: document.activeElement }
    chrome.runtime.onMessage.addListener(onMessage)
    overlay.layer.append(frame)
    if (__TEST__) document.documentElement.dataset.glintOmnibar = mode
  }

  // p and P. The worker reads the clipboard and opens it. It asks for the
  // omnibar only when the permission is missing, so the grant gets a keypress.
  async function clipboard(newTab: boolean): Promise<void> {
    const message: Message = { type: 'clipboard', newTab }
    let reply: ClipboardReply | undefined
    try {
      reply = (await chrome.runtime.sendMessage(message)) as ClipboardReply | undefined
    } catch {
      return
    }
    if (reply === 'grant') show(newTab ? 'clipboardNewTab' : 'clipboard')
    else if (reply === 'empty') toast('The clipboard is empty', tokens())
    else if (reply === 'failed') toast('Could not open what’s on the clipboard', tokens())
  }

  return {
    commands: {
      openUrl: () => show('url'),
      openUrlNewTab: () => show('urlNewTab'),
      openBookmark: () => show('bookmark'),
      openBookmarkNewTab: () => show('bookmarkNewTab'),
      tabSearch: () => show('tabs'),
      openClipboard: () => void clipboard(false),
      openClipboardNewTab: () => void clipboard(true),
    },
    active: () => s !== null,
    // Keys reach here only if the page took focus from the iframe. Escape
    // closes. Anything else hands focus back to the omnibar.
    key(e: KeyEventLike): boolean {
      if (!s) return false
      if (e.key === 'Escape') stop()
      else s.frame.focus()
      return true
    },
    stop,
  }
}
