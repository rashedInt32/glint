// glint's on-page UI layer. One host element with a closed shadow root. Inside
// it, a popover so the layer lands in the browser's top layer, above page
// dialogs. Page CSS can't reach anything inside. Removed entirely on close.
import { darkPageBelow, luminance, type Rgba, type Tokens } from '../shared/theme'
import { composedParent } from './dom'

export const ownHostTag = 'glint-ui'

// Inline !important beats any page stylesheet rule, !important included.
const hostStyles: [string, string][] = [
  ['all', 'initial'], ['display', 'block'], ['position', 'fixed'], ['top', '0'], ['left', '0'],
  ['width', '0'], ['height', '0'], ['overflow', 'visible'], ['z-index', '2147483647'], ['pointer-events', 'none'],
]

const css = `
.layer[popover] {
  position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; max-height: none;
  margin: 0; padding: 0; border: 0; background: transparent; overflow: visible;
  pointer-events: none; color-scheme: normal; z-index: 2147483647;
}
.layer::backdrop { display: none; }
.hint {
  position: absolute; box-sizing: border-box; padding: 1px 4px;
  border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg); color: var(--fg); box-shadow: 0 1px 3px var(--shadow);
  font: 600 11px/13px ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: 0.04em; text-transform: uppercase; white-space: nowrap;
}
.hint[hidden], .focus[hidden], .filterbar[hidden] { display: none; }
.layer[data-mode="background"] .hint, .layer[data-mode="foreground"] .hint {
  background: var(--newtab); color: var(--newtabFg); border-color: var(--newtabBorder);
}
.layer[data-mode="background"] .hint .typed, .layer[data-mode="foreground"] .hint .typed { color: inherit; text-decoration: underline; }
.layer[data-mode="foreground"] .hint { box-shadow: 0 0 0 2px var(--newtabBorder), 0 1px 3px var(--shadow); }
.filterbar {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); min-width: 120px;
  padding: 4px 12px; box-sizing: border-box; border: 1px solid var(--outline); border-radius: 8px;
  background: var(--bg); color: var(--fg); box-shadow: 0 4px 16px var(--shadow);
  font: 600 13px/18px ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; white-space: pre;
}
.hint .typed { color: var(--typed); }
.focus { position: absolute; box-sizing: border-box; border: 2px solid var(--outline); border-radius: 4px; }
.panel {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  max-height: 80vh; overflow: auto; padding: 16px 20px; box-sizing: border-box;
  border: 1px solid var(--border); border-radius: 10px; background: var(--bg); color: var(--fg);
  box-shadow: 0 8px 32px var(--shadow); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif;
}
.panel h2 { margin: 0 0 10px; font: 600 13px ui-monospace, "SF Mono", monospace; color: var(--outline); }
.panel table { border-collapse: collapse; }
.panel td { padding: 2px 16px 2px 0; vertical-align: top; }
.panel kbd { font: 600 12px ui-monospace, "SF Mono", monospace; color: var(--fg); }
.panel .tip { max-width: 420px; margin: 12px 0 0; color: var(--typed); font-size: 12px; }
.panel .group { padding-top: 8px; color: var(--typed); font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
.toast {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
  padding: 6px 14px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 8px;
  background: var(--bg); color: var(--fg); box-shadow: 0 4px 16px var(--shadow);
  font: 13px/18px ui-sans-serif, system-ui, sans-serif; white-space: nowrap;
}
.toast kbd { font: 600 12px ui-monospace, "SF Mono", monospace; }

/* find: styles below */
.findbar {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
  display: flex; gap: 16px; align-items: baseline; min-width: 260px; max-width: 70vw;
  padding: 6px 12px; box-sizing: border-box; border: 1px solid var(--outline); border-radius: 8px;
  background: var(--bg); color: var(--fg); box-shadow: 0 4px 16px var(--shadow);
  font: 600 13px/18px ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
}
.findbar .query { flex: 1; white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.findbar .query::after {
  content: ""; display: inline-block; width: 1px; height: 14px; margin-left: 1px;
  vertical-align: -2px; background: var(--fg);
}
.findbar .count { color: var(--typed); font-weight: 400; white-space: nowrap; }

/* visual: styles below */
.visualpill {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
  padding: 4px 14px; box-sizing: border-box; border: 1px solid var(--outline); border-radius: 999px;
  background: var(--bg); color: var(--fg); box-shadow: 0 4px 16px var(--shadow);
  font: 600 12px/18px ui-sans-serif, system-ui, sans-serif; white-space: nowrap;
}
.visualpill .keys { margin-left: 12px; color: var(--typed); font-weight: 400; }
.visualpill .query { margin-left: 10px; font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; white-space: pre; }
.visualpill .query::after {
  content: ""; display: inline-block; width: 1px; height: 13px; margin-left: 1px;
  vertical-align: -2px; background: var(--fg);
}
/* The selection's moving end. The ring shows once, where the selection lands. */
.vcursor {
  position: absolute; width: 2px; margin-left: -1px; border-radius: 1px;
  background: var(--outline); box-shadow: 0 0 0 1px var(--bg);
}
.vcursor[hidden], .visualpill[hidden] { display: none; }
/* Before a selection starts, the cursor is a block over one letter. */
.vcursor.block {
  margin-left: 0; border-radius: 2px;
  background: color-mix(in srgb, var(--outline) 45%, transparent); box-shadow: 0 0 0 1px var(--outline);
}
/* A block's label sits in the margin to its left when there's room. */
.hint.before { transform: translateX(-100%); }
.vcursor.ping::after {
  content: ""; position: absolute; left: 50%; top: 50%; width: 40px; height: 40px; margin: -20px 0 0 -20px;
  box-sizing: border-box; border: 2px solid var(--outline); border-radius: 50%;
  opacity: 0; animation: ping 0.6s ease-out;
}
@keyframes ping { from { transform: scale(0.3); opacity: 1; } to { transform: scale(1); opacity: 0; } }
/* A key press slides the cursor to its new place. Scrolling doesn't: it must stick to the text. */
.vcursor.glide { transition: left 80ms ease-out, top 80ms ease-out, width 80ms ease-out, height 80ms ease-out; }
/* Jump and block labels fade in the first time they show. */
.hint.in { animation: fadein 100ms ease-out; }
/* The pill's old words fade out under the new ones when the mode changes. */
.visualpill .face.in { animation: fadein 120ms ease-out; }
.visualpill .face.out {
  position: absolute; left: 50%; top: 4px; transform: translateX(-50%);
  animation: fadeout 120ms ease-out forwards;
}
@keyframes fadein { from { opacity: 0; } to { opacity: 1; } }
@keyframes fadeout { from { opacity: 1; } to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .vcursor.ping::after, .hint.in, .visualpill .face { animation: none; }
  .vcursor.glide { transition: none; }
}

/* frames: styles below */

/* omnibar: styles below */
.omnibar {
  position: fixed; inset: 0; display: block; width: 100vw; height: 100vh; margin: 0; padding: 0;
  border: 0; background: transparent; color-scheme: light; pointer-events: auto;
}
`

let sheet: CSSStyleSheet | null = null

export type Overlay = { layer: HTMLElement; close(): void }

export function openOverlay(tokens: Tokens): Overlay {
  const host = document.createElement(ownHostTag)
  for (const [property, value] of hostStyles) host.style.setProperty(property, value, 'important')
  const shadow = host.attachShadow({ mode: __TEST__ ? 'open' : 'closed' })
  try {
    // Constructed sheets aren't subject to the page's CSP style-src.
    if (!sheet) {
      sheet = new CSSStyleSheet()
      sheet.replaceSync(css)
    }
    shadow.adoptedStyleSheets = [sheet]
  } catch {
    const style = document.createElement('style')
    style.textContent = css
    shadow.append(style)
  }
  const layer = document.createElement('div')
  layer.className = 'layer'
  layer.setAttribute('popover', 'manual')
  for (const [name, value] of Object.entries(tokens)) layer.style.setProperty(`--${name}`, value)
  shadow.append(layer)
  document.documentElement.append(host)
  try {
    layer.showPopover()
  } catch {
    // No top layer. The fixed host at max z-index still covers most pages.
  }
  return { layer, close: () => host.remove() }
}

// A short message at the bottom of the screen, gone after a moment.
// A new toast replaces the old one. It never takes keys.
let toasting: { overlay: Overlay; timer: number } | null = null

export function toast(text: string, tokens: Tokens, ms = 1500): void {
  if (toasting) {
    clearTimeout(toasting.timer)
    toasting.overlay.close()
  }
  const overlay = openOverlay(tokens)
  const box = document.createElement('div')
  box.className = 'toast'
  box.setAttribute('role', 'status')
  box.textContent = text
  overlay.layer.append(box)
  if (__TEST__) document.documentElement.dataset.glintToast = text
  const timer = window.setTimeout(() => {
    overlay.close()
    toasting = null
    if (__TEST__) document.documentElement.dataset.glintToast = ''
  }, ms)
  toasting = { overlay, timer }
}

// Any CSS color to RGBA, via a 1×1 canvas, so oklch(), color() and named
// colors all work without a parser.
let pixel: CanvasRenderingContext2D | null = null
function toRgba(color: string): Rgba | null {
  pixel ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }) as unknown as CanvasRenderingContext2D | null
  if (!pixel) return null
  pixel.clearRect(0, 0, 1, 1)
  pixel.fillStyle = color
  pixel.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data
  return [r!, g!, b!, a! / 255]
}

// The first mostly-opaque background behind the viewport center.
export function pageIsDark(): boolean {
  for (let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); el; el = composedParent(el)) {
    const color = toRgba(getComputedStyle(el).backgroundColor)
    if (color && color[3] > 0.5) return luminance(color) < darkPageBelow
  }
  // Nothing painted: the canvas color depends on the page's color scheme.
  return getComputedStyle(document.documentElement).colorScheme.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches
}
