// What glint in every frame costs on a page with 20 iframes, like an ad-heavy
// site. Frames are same origin so they share the page's process, and Chrome's
// page metrics count their script time. Run after `npm run build:test`:
//
//   node test/live/frames.ts
import puppeteer, { type Page } from 'puppeteer'
import { createServer } from 'node:http'
import { resolve } from 'node:path'

const frameCount = 20
const child = '<!doctype html><title>ad</title><a href="#x">an ad link</a>'
const parent = `<!doctype html><title>frames</title><a href="#top">top link</a>
<div style="display:grid;grid-template-columns:repeat(5,150px);gap:4px">
${Array.from({ length: frameCount }, (_, i) => `<iframe src="/child?${i}" style="width:150px;height:60px;border:0"></iframe>`).join('\n')}
</div>`
const server = createServer((req, res) =>
  res.writeHead(200, { 'content-type': 'text/html' }).end(req.url?.startsWith('/child') ? child : parent),
)
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
const address = server.address()
const url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`

const metrics = async (page: Page) => {
  const cdp = await page.createCDPSession()
  await cdp.send('Performance.enable')
  return async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
}
const ms = (a: Record<string, number>, b: Record<string, number>, k: string) => Math.round(((b[k] ?? 0) - (a[k] ?? 0)) * 1000 * 10) / 10

async function measure(withGlint: boolean) {
  const browser = await puppeteer.launch({ headless: true, ...(withGlint ? { enableExtensions: [resolve('dist-test')] } : {}) })
  const page = await browser.newPage()
  const read = await metrics(page)
  const start = await read()
  await page.goto(url, { waitUntil: 'load' })
  await new Promise((d) => setTimeout(d, 1_000))
  const loaded = await read()
  await new Promise((d) => setTimeout(d, 10_000))
  const idle = await read()
  const result = {
    loadScript: ms(start, loaded, 'ScriptDuration'),
    idleScript: ms(loaded, idle, 'ScriptDuration'),
    idleTask: ms(loaded, idle, 'TaskDuration'),
    frames: page.frames().length,
    ready: withGlint ? await Promise.all(page.frames().map((f) => f.evaluate(() => document.documentElement.dataset.glint ?? ''))) : [],
    hintMs: [] as number[],
    hintLabels: 0,
  }
  if (withGlint) {
    for (let i = 0; i < 5; i++) {
      const t = performance.now()
      await page.keyboard.press('f')
      await page.waitForFunction(() => Number(document.documentElement.dataset.glintHints || 0) > 0, { polling: 'raf' })
      result.hintMs.push(Math.round(performance.now() - t))
      result.hintLabels = Number(await page.evaluate(() => document.documentElement.dataset.glintHints))
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => !document.documentElement.dataset.glintHints)
    }
  }
  await browser.close()
  return result
}

const without = await measure(false)
const withGlint = await measure(true)
server.close()
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
console.log(`${frameCount} iframes + top, ${withGlint.frames} frames`)
console.log(`load script: no extension ${without.loadScript}ms, glint ${withGlint.loadScript}ms, ` +
  `glint's share ${(withGlint.loadScript - without.loadScript).toFixed(1)}ms, ${((withGlint.loadScript - without.loadScript) / withGlint.frames).toFixed(2)}ms per frame`)
console.log(`10s idle: no extension script ${without.idleScript}ms tasks ${without.idleTask}ms, glint script ${withGlint.idleScript}ms tasks ${withGlint.idleTask}ms`)
console.log(`frames that read settings: ${withGlint.ready.filter((r) => r === 'ready').length} of ${withGlint.frames}`)
console.log(`f to labels in every frame: median ${median(withGlint.hintMs)}ms of ${withGlint.hintMs.join(', ')}, ${withGlint.hintLabels} labels`)
