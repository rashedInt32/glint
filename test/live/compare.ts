// glint vs Vimium on real public pages: hint count, keypress-to-hints time,
// and screenshots. Not part of `npm test`; it needs the network.
//
//   npm run build:test
//   node test/live/compare.ts /path/to/unpacked/vimium [out-dir]
//
// The Vimium folder is a copy of the installed extension without `_metadata`.
// Same viewport for both. Counts are for the top frame only.
import puppeteer, { type Browser, type Page } from 'puppeteer'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [vimiumDir, outDir = 'tasks/live-checks'] = process.argv.slice(2)
if (!vimiumDir) throw new Error('usage: node test/live/compare.ts <vimium-dir> [out-dir]')

// Hacker News and Reddit rate-limit headless browsers, so they're left out.
const sites = [
  ['github', 'https://github.com/philc/vimium'],
  ['wikipedia', 'https://en.wikipedia.org/wiki/Vim_(text_editor)'],
  ['mdn', 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element/a'],
  ['youtube', 'https://www.youtube.com/'],
  ['stackoverflow', 'https://stackoverflow.com/questions/tagged/vim'],
] as const

type Tool = 'glint' | 'vimium'
type Row = { site: string; tool: Tool; hints: number | null; ms: number | null; error?: string }

const viewport = { width: 1440, height: 900 }

// Records when the tool's hints are in the DOM, in epoch ms. glint's test
// build sets data-glint-hints after the last hint is drawn; Vimium inserts
// its markers once they're all built.
const watch = (page: Page, tool: Tool) =>
  page.evaluate((t) => {
    const w = window as unknown as { __shown?: number }
    delete w.__shown
    const seen = () => (t === 'glint' ? !!document.documentElement.dataset.glintHints : !!document.querySelector('.vimiumHintMarker'))
    new MutationObserver((_, obs) => {
      if (!seen()) return
      w.__shown = performance.timeOrigin + performance.now()
      obs.disconnect()
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-glint-hints'] })
  }, tool)

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

const count = (page: Page, tool: Tool) =>
  page.evaluate((t) =>
    t === 'glint'
      ? Number(document.documentElement.dataset.glintHints || 0)
      : document.querySelectorAll('.vimiumHintMarker').length, tool)

async function run(browser: Browser, tool: Tool): Promise<Row[]> {
  const rows: Row[] = []
  for (const [site, url] of sites) {
    const page = await browser.newPage()
    await page.setViewport(viewport)
    try {
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 30_000 })
      await new Promise((d) => setTimeout(d, 1_500))
      const times: number[] = []
      for (let run = 0; run < 3; run++) {
        await watch(page, tool)
        const pressed = Date.now()
        await page.keyboard.press('f')
        await page.waitForFunction(() => (window as unknown as { __shown?: number }).__shown, { timeout: 8_000 })
        times.push((await page.evaluate(() => (window as unknown as { __shown: number }).__shown)) - pressed)
        await new Promise((d) => setTimeout(d, 300))
        if (run < 2) {
          await page.keyboard.press('Escape')
          await new Promise((d) => setTimeout(d, 300))
        }
      }
      rows.push({ site, tool, hints: await count(page, tool), ms: Math.round(median(times)) })
      await page.screenshot({ path: join(outDir, `${site}-${tool}.png`) })
    } catch (error) {
      rows.push({ site, tool, hints: null, ms: null, error: String(error).slice(0, 120) })
    }
    await page.close()
  }
  return rows
}

mkdirSync(outDir, { recursive: true })
const launch = (dir: string) => puppeteer.launch({ headless: true, enableExtensions: [resolve(dir)] })

const glint = await launch('dist-test')
const glintRows = await run(glint, 'glint')
await glint.close()

const vimium = await launch(vimiumDir)
const vimiumRows = await run(vimium, 'vimium')
await vimium.close()

const rows = [...glintRows, ...vimiumRows]
writeFileSync(join(outDir, 'results.json'), `${JSON.stringify(rows, null, 2)}\n`)
for (const [site] of sites) {
  const g = glintRows.find((r) => r.site === site)!
  const v = vimiumRows.find((r) => r.site === site)!
  const ratio = g.hints && v.hints ? `${Math.round((g.hints / v.hints) * 100)}%` : '-'
  console.log(`${site.padEnd(10)} glint ${String(g.hints ?? g.error).padEnd(5)} ${String(g.ms ?? '-').padStart(4)}ms   vimium ${String(v.hints ?? v.error).padEnd(5)} ${String(v.ms ?? '-').padStart(4)}ms   ${ratio}`)
}
