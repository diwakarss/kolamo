// Draws the app icon and favicon from the sidebar mark (four dots and one closed line, see Rail.tsx).
//   npm i --no-save playwright-core && node scripts/build-icons.cjs       (uses the installed Chrome)
// Writes build/icon.ico (Windows, 16 to 256), build/icon.png (macOS and Linux, 1024 with the usual margin) and
// src/renderer/public/favicon.svg. The results are committed; run this only when the mark changes.
const fs = require('fs'), path = require('path')
const { chromium } = require('playwright-core')
const root = path.join(__dirname, '..')

const LINE = 'M14 2.5c4 0 4.5 4 7 6.500s4.500 3 4.500 5-2 2.500-4.500 5-3 6.500-7 6.500-4.500-4-7-6.500-4.500-3-4.500-5 2-2.500 4.500-5 3-6.500 7-6.500Z'
/** `small` is for 32 px and below: the mark fills the tile and everything is thicker. */
function icon({ small = false, margin = 0 } = {}) {
  const scale = small ? 2.3 : 1.95, stroke = small ? 2.5 : 1.9, dot = small ? 2 : 1.75, r = small ? 10 : 14
  const dots = [[14, 8.4], [14, 19.6], [8.4, 14], [19.6, 14]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${dot}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-margin} ${-margin} ${64 + 2 * margin} ${64 + 2 * margin}"><rect width="64" height="64" rx="${r}" fill="#1a2023"/>` +
    `<g transform="translate(32 32) scale(${scale}) translate(-14 -14)"><path d="${LINE}" fill="none" stroke="#f0bd45" stroke-width="${stroke}" stroke-linejoin="round"/><g fill="#f4f6f5">${dots}</g></g></svg>\n`
}

/** An .ico holding PNG images, which every supported Windows version reads. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4)
  let at = head.length
  images.forEach(({ size, png }, i) => {
    const o = 6 + 16 * i
    head.writeUInt8(size % 256, o); head.writeUInt8(size % 256, o + 1)
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12)
    at += png.length
  })
  return Buffer.concat([head, ...images.map((x) => x.png)])
}

;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  const render = async (svg, size) => {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
    return page.screenshot({ omitBackground: true })
  }
  const images = []
  for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) images.push({ size, png: await render(icon({ small: size <= 32 }), size) })
  fs.mkdirSync(path.join(root, 'build'), { recursive: true })
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), ico(images))
  fs.writeFileSync(path.join(root, 'build', 'icon.png'), await render(icon({ margin: 7.8 }), 1024))
  fs.writeFileSync(path.join(root, 'src', 'renderer', 'public', 'favicon.svg'), icon({ small: true }))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
