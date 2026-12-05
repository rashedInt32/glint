// Marks: m then a letter saves the scroll spot, ` then the letter jumps back.
// ` then ` returns to where you were before the last jump, gg and G included.
// Marks live in memory for this page, so a reload clears them. They're keyed
// by URL, so a single-page app keeps separate marks per view.
import type { Feature } from './modes'
import type { Prompt } from './prompt'
import { currentScroller } from './scroll'

export type MarksDeps = { prompt: Prompt; say: (text: string) => void; smooth: () => boolean }

export type Marks = Pick<Feature, 'commands'> & { remember(): void }

type Spot = { el: Element; left: number; top: number }

const pageKey = (): string => location.href.split('#')[0]!

export function createMarks(deps: MarksDeps): Marks {
  const saved = new Map<string, Map<string, Spot>>()
  const before = new Map<string, Spot>()

  const here = (): Spot => {
    const el = currentScroller()
    return { el, left: el.scrollLeft, top: el.scrollTop }
  }

  const remember = (): void => {
    before.set(pageKey(), here())
  }

  function jump(spot: Spot): void {
    remember()
    const el = spot.el.isConnected ? spot.el : (document.scrollingElement ?? document.documentElement)
    el.scrollTo({ left: spot.left, top: spot.top, behavior: deps.smooth() ? 'smooth' : 'instant' })
  }

  return {
    remember,
    commands: {
      setMark: () =>
        deps.prompt.ask((key) => {
          if (!/^[a-z]$/.test(key)) return deps.say('Marks use the letters a to z')
          const page = saved.get(pageKey()) ?? new Map<string, Spot>()
          page.set(key, here())
          saved.set(pageKey(), page)
          deps.say(`Saved mark ${key}`)
        }),
      jumpMark: () =>
        deps.prompt.ask((key) => {
          const spot = key === '`' ? before.get(pageKey()) : saved.get(pageKey())?.get(key)
          if (spot) return jump(spot)
          deps.say(key === '`' ? 'No jump to go back to yet' : `No mark ${key} on this page`)
        }),
    },
  }
}
