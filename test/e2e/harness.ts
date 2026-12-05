// Launches Chrome for Testing with dist-test/ loaded and serves test/fixtures
// on a random local port. Run `npm run test:e2e`, which builds dist-test first.
import puppeteer, { type Browser, type Page, type WebWorker } from 'puppeteer'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const extensionDir = resolve('dist-test')
const fixturesDir = resolve('test/fixtures')

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
}

export type Harness = {
  browser: Browser
  baseUrl: string
  // Same server under a fake host. Not localhost, so pages there aren't a secure context.
  insecureUrl: string
  open(fixture: string): Promise<Page>
  worker(): Promise<WebWorker>
  close(): Promise<void>
}

// Static server for fixtures only. Paths that escape the fixtures dir get a 404.
function serveFixtures(): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    const file = resolve(fixturesDir, `.${path}`)
    if (!file.startsWith(fixturesDir + sep)) {
      res.writeHead(404).end()
      return
    }
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': contentTypes[extname(file)] ?? 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      done({ server, baseUrl: `http://127.0.0.1:${port}` })
    })
  })
}

export async function start(): Promise<Harness> {
  const { server, baseUrl } = await serveFixtures()
  const browser = await puppeteer.launch({
    headless: true,
    enableExtensions: [extensionDir],
    args: ['--host-resolver-rules=MAP glint.test 127.0.0.1'],
  })

  return {
    browser,
    baseUrl,
    insecureUrl: baseUrl.replace('127.0.0.1', 'glint.test'),
    async open(fixture) {
      const page = await browser.newPage()
      await page.goto(fixture.startsWith('http') ? fixture : `${baseUrl}/${fixture}`, { waitUntil: 'load' })
      return page
    },
    async worker() {
      const target = await browser.waitForTarget(
        (t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'),
      )
      const worker = await target.worker()
      if (!worker) throw new Error('glint service worker not found')
      return worker
    },
    async close() {
      await browser.close()
      await new Promise((done) => server.close(done))
    },
  }
}
