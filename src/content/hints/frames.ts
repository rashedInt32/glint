// Hints in a child frame. The top frame runs the session. This frame tells it
// what it can click, draws the labels it gets back, and acts when told.
// While a session runs, keys typed here go to the top frame.
import { maxFrameTargets, type FrameMessage } from '../../shared/frames'
import { tokensFor } from '../../shared/theme'
import type { KeyEventLike } from '../engine'
import type { KeyMode } from '../modes'
import { ownHostTag, pageIsDark } from '../overlay'
import { act, linkUrl, type ActDeps } from './act'
import { allRoots, collect, visibleFrameCount } from './collect'
import { byWeight, weight } from './labels'
import { mergeCandidates } from './merge'
import { intersects, type Box, type Candidate } from './types'
import { closeView, drawView, openView, paintView, setMode, type View } from './view'

export type ToChild = Extract<FrameMessage, { op: 'collect' | 'state' | 'end' | 'draw' | 'act' }>
type KeyLike = Pick<KeyEventLike, 'key' | 'shiftKey' | 'ctrlKey'>

const used = (k: string): boolean => k.length === 1 || k === 'Escape' || k === 'Enter' || k === 'Backspace' || k === 'Tab'
const escape: KeyLike = { key: 'Escape', shiftKey: false, ctrlKey: false }

// The part of this frame's viewport that shows on screen, in this frame's
// coordinates. Null when the frame is hidden or scrolled out of sight.
// An observer with no root measures against the top-level viewport, even
// across origins, and clips by every ancestor frame on the way.
function visibleRect(): Promise<Box | null> {
  return new Promise((done) => {
    const probe = document.createElement(ownHostTag)
    for (const [property, value] of [['all', 'initial'], ['display', 'block'], ['position', 'fixed'], ['inset', '0'], ['visibility', 'hidden'], ['pointer-events', 'none']]) {
      probe.style.setProperty(property!, value!, 'important')
    }
    const finish = (rect: Box | null): void => {
      clearTimeout(timer)
      observer.disconnect()
      probe.remove()
      done(rect)
    }
    const observer = new IntersectionObserver(([entry]) => {
      const r = entry?.intersectionRect
      finish(entry?.isIntersecting && r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null)
    })
    // The observer reports even for display:none frames, within a frame or two.
    // This only guards against one that never does. A busy frame that reports
    // late still gets labels: the top frame redraws for it.
    const timer = setTimeout(() => finish(null), 2000)
    document.documentElement.append(probe)
    observer.observe(probe)
  })
}

export function createFrameHints(deps: ActDeps): KeyMode & { expect(): void; receive(m: ToChild): void } {
  let session: { id: number; targets: Candidate[]; view: View | null } | null = null
  // After this frame asks the top frame for hints, keys wait here for the session.
  let early: { until: number; keys: KeyLike[] } | null = null

  const forward = (id: number, e: KeyLike): void =>
    deps.send({ type: 'hints', op: 'key', session: id, key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey })

  // This frame's hints went stale, or focus left it: the session is over.
  const onChange = (): void => {
    if (session) forward(session.id, escape)
    end()
  }

  function end(): void {
    if (session?.view) closeView(session.view)
    session = null
    removeEventListener('scroll', onChange)
    removeEventListener('resize', onChange)
    removeEventListener('blur', onChange)
    if (__TEST__) document.documentElement.dataset.glintHints = ''
  }

  async function collectHere(id: number): Promise<void> {
    end()
    session = { id, targets: [], view: null }
    addEventListener('blur', onChange)
    for (const e of early?.keys ?? []) forward(id, e)
    early = null
    const rect = await visibleRect()
    // Hidden or off screen: no answer at all, so the top frame never counts it.
    if (session?.id !== id || !rect) return
    const roots = allRoots()
    const targets = byWeight(mergeCandidates(collect({ pointerRegions: true }, roots), { pageUrl: location.href }))
      .filter((c) => intersects(c.box, rect))
      .slice(0, maxFrameTargets)
    session.targets = targets
    const found = targets.map((c) => ({ text: c.text, weight: weight(c) }))
    deps.send({ type: 'hints', op: 'found', session: id, targets: found, frames: visibleFrameCount(roots, rect) })
  }

  function receive(m: ToChild): void {
    if (m.op === 'collect') return void collectHere(m.session)
    if (session?.id !== m.session) return
    const { targets } = session
    switch (m.op) {
      case 'end':
        return end()
      case 'draw': {
        const items = m.labels.flatMap((label, i) => (label && targets[i] ? [{ target: targets[i], label }] : []))
        if (!session.view && items.length === 0) return
        session.view ??= openView(tokensFor(m.theme, pageIsDark))
        drawView(session.view, items, m.focus >= 0 ? targets[m.focus] : undefined)
        setMode(session.view, m.mode)
        addEventListener('scroll', onChange, { passive: true })
        addEventListener('resize', onChange)
        if (__TEST__) document.documentElement.dataset.glintHints = String(items.length)
        return
      }
      case 'state':
        if (session.view) {
          paintView(session.view, m.typed)
          setMode(session.view, m.mode)
        }
        return
      case 'act': {
        const target = targets[m.index]
        end()
        if (!target) return
        // Copy where the key was read: that frame may write the clipboard, this one may not.
        if (m.action === 'copy') {
          const url = linkUrl(target.el)
          if (url) deps.send({ type: 'hints', op: 'copy', session: m.session, url })
          return
        }
        act(target, m.action, deps)
      }
    }
  }

  return {
    receive,
    // Called when this frame forwards a hint command to the top frame.
    expect() {
      early = { until: performance.now() + 1000, keys: [] }
    },
    active: () => session !== null || (early !== null && performance.now() < early.until),
    key(e) {
      const pass = !used(e.key)
      if (session) {
        forward(session.id, pass ? escape : e)
        if (pass) end()
        return !pass
      }
      if (pass) {
        early = null
        return false
      }
      early?.keys.push({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey })
      return true
    },
    modifier(e) {
      if (session) forward(session.id, e)
    },
    stop() {
      end()
      early = null
    },
  }
}
