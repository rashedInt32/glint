// Idle cost: script and task time over 10 quiet seconds, with and without
// glint, on a page that runs no script of its own. Run after `npm run build:test`:
//
//   node test/live/idle.ts
import puppeteer from 'puppeteer'
import { createServer } from 'node:http'
import { resolve } from 'node:path'

const html = '<!doctype html><title>idle</title><p>quiet page, no scripts</p><a href="#a">a link</a>'
const server = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html))
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
const address = server.address()
const url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`

async function measure(withGlint: boolean): Promise<{ script: number; task: number }> {
  const browser = await puppeteer.launch({ headless: true, ...(withGlint ? { enableExtensions: [resolve('dist-test')] } : {}) })
  const page = await browser.newPage()
  await page.goto(url, { waitUntil: 'load' })
  await new Promise((d) => setTimeout(d, 2_000))
  const cdp = await page.createCDPSession()
  await cdp.send('Performance.enable')
  const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  const before = await read()
  await new Promise((d) => setTimeout(d, 10_000))
  const after = await read()
  await browser.close()
  const ms = (k: string) => Math.round(((after[k] ?? 0) - (before[k] ?? 0)) * 1000 * 100) / 100
  return { script: ms('ScriptDuration'), task: ms('TaskDuration') }
}

const without = await measure(false)
const withGlint = await measure(true)
server.close()
console.log(`10s idle, no extension: script ${without.script}ms, tasks ${without.task}ms`)
console.log(`10s idle, glint loaded: script ${withGlint.script}ms, tasks ${withGlint.task}ms`)
