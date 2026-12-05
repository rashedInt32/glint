// Scrolling. Picks the element under the viewport center that can still move,
// falling back to the page. A held j/k/h/l runs a frame loop that ends on keyup,
// or when key repeats stop arriving. No loop runs otherwise.
import type { CommandId } from '../shared/commands'
import type { RunContext } from './engine'

export type ScrollSettings = { smoothScroll: boolean; scrollStep: number }
type Axis = 'x' | 'y'
type Dir = 1 | -1

// Held-key speed in steps per second: 16 × 60px is 960px/s at the default step.
const holdStepsPerSecond = 16
// Repeats come every ~30-90ms on macOS. Silence longer than this means the key is up.
const holdHeartbeatMs = 250
// How long a smooth step counts as still running. Chrome's take ~150-400ms.
const glideMs = 450

const page = (): Element => document.scrollingElement ?? document.documentElement

function room(el: Element, axis: Axis, dir: Dir): number {
  if (axis === 'y') return dir > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop
  return dir > 0 ? el.scrollWidth - el.clientWidth - el.scrollLeft : el.scrollLeft
}

function canScroll(el: Element, axis: Axis): boolean {
  const style = getComputedStyle(el)
  return /auto|scroll|overlay/.test(axis === 'y' ? style.overflowY : style.overflowX)
}

const parentOf = (el: Element): Element | null =>
  el.parentElement ?? ((el.getRootNode() as Partial<ShadowRoot>).host ?? null)

export function findScroller(axis: Axis, dir: Dir): Element {
  const root = page()
  let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
  while (el && el !== root) {
    if (room(el, axis, dir) > 1 && canScroll(el, axis)) return el
    el = parentOf(el)
  }
  return root
}

// The element under the viewport center that scrolls at all, else the page.
// Marks save and restore this one.
export function currentScroller(): Element {
  const root = page()
  let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
  while (el && el !== root) {
    if (el.scrollHeight - el.clientHeight > 1 && canScroll(el, 'y')) return el
    el = parentOf(el)
  }
  return root
}

const offset = (axis: Axis, px: number): ScrollToOptions => (axis === 'y' ? { top: px } : { left: px })

export function createScroll(settings: () => ScrollSettings) {
  type Hold = { code: string; el: Element; axis: Axis; dir: Dir; last: number; beat: number; frame: number }
  let hold: Hold | null = null

  const behavior = (): ScrollBehavior => (settings().smoothScroll ? 'smooth' : 'instant')

  // Chrome restarts a smooth scroll from where it is now, so a quick second j
  // would land short. Steps add onto the running scroll's target instead.
  type Glide = { el: Element; axis: Axis; target: number; until: number }
  let glide: Glide | null = null

  function step(el: Element, axis: Axis, px: number): void {
    const now = performance.now()
    const position = axis === 'y' ? el.scrollTop : el.scrollLeft
    const max = axis === 'y' ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth
    const from = glide && glide.el === el && glide.axis === axis && now < glide.until ? glide.target : position
    const target = Math.max(0, Math.min(max, from + px))
    el.scrollTo({ ...offset(axis, target), behavior: behavior() })
    glide = settings().smoothScroll ? { el, axis, target, until: now + glideMs } : null
  }

  // One loop at most: a new hold, or keyup, cancels the old frame.
  function stop(): void {
    glide = null
    if (hold) cancelAnimationFrame(hold.frame)
    hold = null
    if (__TEST__) document.documentElement.dataset.glintHold = ''
  }

  function tick(now: number): void {
    if (!hold) return
    if (now - hold.beat > holdHeartbeatMs || room(hold.el, hold.axis, hold.dir) <= 0) return stop()
    const dt = Math.min(now - hold.last, 50)
    hold.last = now
    const px = (settings().scrollStep * holdStepsPerSecond * dt) / 1000
    hold.el.scrollBy({ ...offset(hold.axis, px * hold.dir), behavior: 'instant' })
    hold.frame = requestAnimationFrame(tick)
  }

  function line(axis: Axis, dir: Dir, ctx: RunContext): void {
    if (ctx.repeat && ctx.count === 1 && settings().smoothScroll) {
      const now = performance.now()
      if (hold?.code === ctx.code) {
        hold.beat = now
        return
      }
      stop()
      hold = { code: ctx.code, el: findScroller(axis, dir), axis, dir, last: now, beat: now, frame: 0 }
      hold.frame = requestAnimationFrame(tick)
      if (__TEST__) document.documentElement.dataset.glintHold = '1'
      return
    }
    step(findScroller(axis, dir), axis, settings().scrollStep * ctx.count * dir)
  }

  function half(dir: Dir, count: number): void {
    const el = findScroller('y', dir)
    const height = el === page() ? innerHeight : el.clientHeight
    step(el, 'y', (height / 2) * count * dir)
  }

  function edge(dir: Dir): void {
    const el = findScroller('y', dir)
    glide = null
    el.scrollTo({ top: dir > 0 ? el.scrollHeight : 0, behavior: behavior() })
  }

  const commands: Partial<Record<CommandId, (ctx: RunContext) => void>> = {
    scrollDown: (ctx) => line('y', 1, ctx),
    scrollUp: (ctx) => line('y', -1, ctx),
    scrollRight: (ctx) => line('x', 1, ctx),
    scrollLeft: (ctx) => line('x', -1, ctx),
    halfPageDown: (ctx) => half(1, ctx.count),
    halfPageUp: (ctx) => half(-1, ctx.count),
    scrollBottom: () => edge(1),
    scrollTop: () => edge(-1),
  }

  return {
    commands,
    release(code: string): void {
      if (hold?.code === code) stop()
    },
  }
}
