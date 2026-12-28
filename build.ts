// Bundles the extension. `--test` builds dist-test/ with test hooks on.
// `--watch` rebuilds on change; manifest, HTML and icons are copied once at start.
// `--zip` also packs dist/ into glint-<version>.zip for upload.
import * as esbuild from 'esbuild'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const args = new Set(process.argv.slice(2))
const test = args.has('--test')
const watch = args.has('--watch')
const zip = args.has('--zip')
const outdir = test ? 'dist-test' : 'dist'

const entries = [
  { from: 'src/content/index.ts', to: 'content.js', format: 'iife' },
  { from: 'src/main/index.ts', to: 'main.js', format: 'iife' },
  { from: 'src/background/index.ts', to: 'background.js', format: 'esm' },
  { from: 'src/ui/popup.ts', to: 'popup.js', format: 'iife' },
  { from: 'src/ui/options.ts', to: 'options.js', format: 'iife' },
  { from: 'src/ui/omnibar.ts', to: 'omnibar.js', format: 'iife' },
  { from: 'src/ui/offscreen.ts', to: 'offscreen.js', format: 'iife' },
] as const

const pages = [
  'src/ui/popup.html', 'src/ui/options.html', 'src/ui/options.css',
  'src/ui/omnibar.html', 'src/ui/omnibar.css', 'src/ui/offscreen.html',
  // Drawn and rendered by scripts/icons.ts.
  'assets/icon-16.png', 'assets/icon-32.png', 'assets/icon-48.png', 'assets/icon-128.png',
]

const options = (entry: (typeof entries)[number]): esbuild.BuildOptions => ({
  entryPoints: [entry.from],
  outfile: join(outdir, entry.to),
  bundle: true,
  format: entry.format,
  target: 'chrome121',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'warning',
  define: { __TEST__: String(test), __DEV__: String(watch) },
})

// The manifest version comes from package.json, so the two never drift.
// Test builds hold the optional permissions as required ones, so e2e can use
// them without Chrome's dialog. Tests fake "not granted" through storage.
async function writeManifest(): Promise<void> {
  const pkg = JSON.parse(await readFile('package.json', 'utf8')) as { version: string }
  const manifest = JSON.parse(await readFile('manifest.json', 'utf8')) as Record<string, unknown> & { permissions: string[]; optional_permissions?: string[] }
  manifest.version = pkg.version
  if (test) {
    manifest.permissions = [...manifest.permissions, ...(manifest.optional_permissions ?? [])]
    delete manifest.optional_permissions
  }
  await writeFile(join(outdir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
}

async function printSizes(): Promise<void> {
  for (const entry of entries) {
    const { size } = await stat(join(outdir, entry.to))
    console.log(`${entry.to.padEnd(15)} ${(size / 1024).toFixed(1)} KB`)
  }
}

await rm(outdir, { recursive: true, force: true })
await mkdir(outdir, { recursive: true })
await writeManifest()
await Promise.all(pages.map((page) => copyFile(page, join(outdir, page.split('/').pop()!))))

if (watch) {
  for (const entry of entries) await (await esbuild.context(options(entry))).watch()
  console.log(`watching, output in ${outdir}/`)
} else {
  await Promise.all(entries.map((entry) => esbuild.build(options(entry))))
  await printSizes()
  if (zip) {
    const { version } = JSON.parse(await readFile('package.json', 'utf8')) as { version: string }
    const name = `glint-${version}.zip`
    await rm(name, { force: true })
    execFileSync('zip', ['-r', '-X', '-q', join('..', name), '.'], { cwd: outdir })
    console.log(`wrote ${name}`)
  }
}
