// Draws glint's icon and renders the PNG sizes Chrome wants.
// Run `npm run icons` after changing the drawing. The PNGs are committed, so
// a normal build doesn't need a browser.
//
// The mark: a hint pill holding a lowercase g, like the name, with a glint of
// light at the top of its stem. PRISM colors, as in the hints. The g is drawn
// with strokes, so no font is needed to render it.
import puppeteer from 'puppeteer'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const sizes = [16, 32, 48, 128] as const
const outdir = 'assets'

// A four-point star: each arm curves in toward the center.
const star = (cx: number, cy: number, r: number, waist = 0.1): string => {
  const w = r * waist
  return [
    `M${cx} ${cy - r}`,
    `C${cx + w} ${cy - w * 3.2} ${cx + w * 3.2} ${cy - w} ${cx + r} ${cy}`,
    `C${cx + w * 3.2} ${cy + w} ${cx + w} ${cy + w * 3.2} ${cx} ${cy + r}`,
    `C${cx - w} ${cy + w * 3.2} ${cx - w * 3.2} ${cy + w} ${cx - r} ${cy}`,
    `C${cx - w * 3.2} ${cy - w} ${cx - w} ${cy - w * 3.2} ${cx} ${cy - r}Z`,
  ].join('')
}

// Small sizes drop the glint and its glow and thicken the letter, so 16px
// stays a clear g instead of a smudge.
export function icon(small = false): string {
  const edge = small ? 9 : 5
  const letter = small
    ? '<g fill="none" stroke="#f4f1ff" stroke-width="17" stroke-linecap="round"><circle cx="57" cy="54" r="19"/><path d="M79 34V78A20 20 0 0 1 44 92"/></g>'
    : '<g fill="none" stroke="url(#light)" stroke-width="14" stroke-linecap="round"><circle cx="54" cy="60" r="20"/><path d="M76 42V82A21 21 0 0 1 39 96"/></g>'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#16405a"/>
      <stop offset="1" stop-color="#0a1f30"/>
    </linearGradient>
    <linearGradient id="light" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#c9bbff"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop offset="0" stop-color="#8c6ff0" stop-opacity="0.75"/>
      <stop offset="1" stop-color="#8c6ff0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="${edge / 2 + 2}" y="${edge / 2 + 2}" width="${124 - edge}" height="${124 - edge}" rx="${small ? 26 : 28}"
    fill="url(#tile)" stroke="#8c6ff0" stroke-width="${edge}"/>
  ${letter}
  ${small ? '' : `<circle cx="92" cy="33" r="24" fill="url(#glow)"/>
  <path d="${star(92, 33, 19, 0.13)}" fill="#43b581"/>`}
</svg>
`
}

await mkdir(outdir, { recursive: true })
await writeFile(join(outdir, 'icon.svg'), icon())

const browser = await puppeteer.launch({ headless: true })
const page = await browser.newPage()
for (const size of sizes) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 })
  const svg = icon(size <= 16).replace('<svg ', `<svg width="${size}" height="${size}" `)
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`)
  await page.screenshot({ path: join(outdir, `icon-${size}.png`) as `${string}.png`, omitBackground: true })
  console.log(`icon-${size}.png`)
}
await browser.close()
