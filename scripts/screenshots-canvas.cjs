// Screenshots and drive-through of the canvas instrument in the web preview (in-browser mock).
//   npx vite --config vite.web.config.ts --port 5211 &
//   BASE=http://127.0.0.1:5211/ node scripts/screenshots-canvas.cjs <out-dir> [filter] [--themes=light,dark] [--size=1440x900]
// Draws with real pointer events (mouse down, moves, up), submits, opens results, plays lesson embeds and walks the editor.
const { chromium } = require('playwright-core')
const fs = require('fs'), path = require('path')

const OUT = process.argv[2] || '/tmp/payirchi-canvas-shots'
const FILTER = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : ''
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d
const [W, H] = arg('size', '1440x900').split('x').map(Number)
const THEMES = arg('themes', 'light,dark').split(',')
const BASE = process.env.BASE || 'http://127.0.0.1:5211/'
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
const PACK = '#/pack/kolam-first-patterns'
fs.mkdirSync(OUT, { recursive: true })

const settle = (p, ms = 400) => p.waitForTimeout(ms)
const click = async (p, name, opts = {}) => { await p.getByRole('button', { name }).first().click({ timeout: 4000, ...opts }) }

/** Page position of a grid point (units) on the first drawing surface. */
async function at(p, [x, y], sel = '.in-cv-board .in-cv-svg') {
  return p.evaluate(([x, y, sel]) => {
    const svg = document.querySelector(sel)
    const m = svg.getScreenCTM()
    const pt = svg.createSVGPoint(); pt.x = x; pt.y = y
    const q = pt.matrixTransform(m)
    return [q.x, q.y]
  }, [x, y, sel])
}
/** Press at the first point, move through the rest in small steps, release. `jitter` makes a hand-like wobble. */
async function stroke(p, pts, { jitter = 0, steps = 10, sel } = {}) {
  const P = []
  for (const q of pts) P.push(await at(p, q, sel))
  await p.mouse.move(P[0][0], P[0][1])
  await p.mouse.down()
  let k = 0
  for (let i = 1; i < P.length; i++) {
    for (let s = 1; s <= steps; s++) {
      k++
      const t = s / steps
      const j = jitter ? Math.sin(k * 0.9) * jitter + Math.cos(k * 1.7) * jitter * 0.6 : 0
      await p.mouse.move(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t + j, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t - j)
    }
  }
  await p.mouse.up()
}
const poly = (cx, cy, rx, ry, n = 40) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2 - Math.PI / 2) * rx, cy + Math.sin((i / n) * Math.PI * 2 - Math.PI / 2) * ry])
const item = (id) => `${PACK}/practise/${id}`
const submit = async (p) => { await click(p, /Check drawing/); await p.locator('.in-result').waitFor({ timeout: 6000 }); await settle(p, 500) }
const dup = async (p) => { await p.waitForFunction(() => window.study && window.study.duplicatePack); const s = await p.evaluate(() => window.study.duplicatePack('kolam-first-patterns', 'Kolam copy')); await p.waitForTimeout(700); return s }
const centre = (p, sel, n = 0) => p.locator(sel).nth(n).evaluate((el) => el.scrollIntoView({ block: 'center' }))

const states = [
  ['runner-trace-empty', item('dl-square-frame')],
  ['runner-trace-drawn', item('dl-square-frame'), async (p) => {
    await stroke(p, [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]], { steps: 12 })
    await settle(p, 300)
  }],
  ['result-pass', item('dl-square-frame'), async (p) => { await stroke(p, [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]); await submit(p) }],
  ['result-partial', item('dl-envelope-reproduce'), async (p) => { await stroke(p, [[0, 0], [2, 0], [2, 2]]); await submit(p) }],
  ['result-partial-side', item('dl-envelope-reproduce'), async (p) => { await stroke(p, [[0, 0], [2, 0], [2, 2]]); await submit(p); await p.getByRole('radio', { name: 'Side by side' }).click(); await settle(p, 300) }],
  ['runner-hint', item('dl-envelope-reproduce'), async (p) => { await stroke(p, [[0, 0], [2, 0]]); await click(p, /Show next stroke/); await settle(p, 700) }],
  ['runner-freehand-trace', item('lp-ring-plus'), async (p) => {
    await stroke(p, poly(1, 1, 1.5, 1.5).map(([x, y]) => [x + 0.04 * Math.sin(x * 9), y + 0.04 * Math.cos(y * 7)]), { steps: 2 })
    await settle(p, 300)
  }],
  ['result-freehand-ring', item('lp-ring-plus'), async (p) => { await stroke(p, poly(1, 1, 1.5, 1.5), { steps: 2, jitter: 2 }); await submit(p) }],
  ['result-ring-missing-dots', item('lp-ring-3x3'), async (p) => { await stroke(p, poly(0.5, 0.5, 1.0, 1.0), { steps: 2 }); await submit(p) }],
  ['runner-complete', item('dl-star-complete'), async (p) => { await stroke(p, [[0, 0], [2, 2]]); await settle(p, 300) }],
  ['runner-symmetry-live', item('sy-pinwheel'), async (p) => { await stroke(p, [[0, 0], [1, 0], [1, 1]]); await settle(p, 300) }],
  ['runner-mirror-assist', item('sy-arch-assist'), async (p) => { await click(p, /Mirror my strokes/); await stroke(p, [[0, 3], [0, 1], [1, 0]]); await settle(p, 300) }],
  ['runner-keyboard', item('dl-diamond'), async (p) => {
    await p.locator('.in-cv-board').focus()
    for (const k of ['ArrowRight', 'Enter', 'ArrowRight', 'ArrowDown', 'Enter']) { await p.keyboard.press(k); await settle(p, 60) }
    await settle(p, 200)
  }],
  ['runner-undo-eraser', item('dl-zigzag'), async (p) => {
    await stroke(p, [[0, 3], [1, 0], [2, 3]])
    await stroke(p, [[2, 3], [3, 0]])
    await p.locator('.in-cv-board').click({ position: { x: 5, y: 5 } })
    await p.keyboard.press('Control+z'); await settle(p, 200)
    await p.keyboard.press('Control+Shift+z'); await settle(p, 200)
    await click(p, /Eraser/)
    const [x, y] = await at(p, [0.5, 1.5])
    await p.mouse.move(x, y); await settle(p, 200)
  }],
  ['lesson-playback', `${PACK}/learn/start-here`, async (p) => { await centre(p, '.in-cv-embed', 0); await settle(p, 300) }],
  ['lesson-playback-mid', `${PACK}/learn/straight-lines`, async (p) => {
    const e = p.locator('.in-cv-embed').nth(1)
    await centre(p, '.in-cv-embed', 1)
    await e.getByRole('button', { name: /Replay|Play/ }).click()
    await p.waitForTimeout(1800)
    await e.getByRole('button', { name: /Pause/ }).click().catch(() => {})
    await centre(p, '.in-cv-embed', 1)
    await settle(p, 200)
  }],
  ['lesson-symmetry', `${PACK}/learn/mirror-and-turn`, async (p) => { await centre(p, '.in-cv-embed', 0); await settle(p, 300) }],
  ['editor-item', '#/', async (p) => {
    const s = await dup(p)
    await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/items/sy-arch-assist` }, s.manifest.id)
    await settle(p, 1200)
  }],
  ['editor-draw-reference', '#/', async (p) => {
    const s = await dup(p)
    await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/items/dl-zigzag` }, s.manifest.id)
    await settle(p, 1000)
    await p.getByRole('radio', { name: 'Draw the reference' }).click()
    await settle(p, 400)
    await centre(p, '.in-cv-ed-board')
    await click(p, /Clear everything/)
    await stroke(p, [[0, 0], [0, 3], [3, 3]], { sel: '.in-cv-ed-board .in-cv-svg' })
    await stroke(p, [[0, 0], [3, 0]], { sel: '.in-cv-ed-board .in-cv-svg' })
    await settle(p, 400)
    await click(p, /Test this pattern/)
    await settle(p, 400)
  }],
  ['editor-playback', '#/', async (p) => {
    const s = await dup(p)
    await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/items/sy-pinwheel` }, s.manifest.id)
    await settle(p, 1000)
    await p.getByRole('radio', { name: 'Playback' }).click()
    await settle(p, 500)
  }],
  ['pack-overview', PACK],
  ['practise-board', `${PACK}/practise`]
]

;(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  const fails = []
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme })
    await ctx.addInitScript((t) => { try { localStorage.setItem('ssg.theme', t) } catch {} ; try { sessionStorage.clear(); localStorage.removeItem('payirchi.tutor.open'); localStorage.removeItem('payirchi.rail.collapsed') } catch {} }, theme)
    for (const [name, hash, run] of states) {
      if (FILTER && !name.includes(FILTER)) continue
      const page = await ctx.newPage()
      const errs = []
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
      page.on('pageerror', (e) => errs.push(e.message))
      try {
        await page.goto(BASE + hash.replace(/^#?/, '#'))
        await page.waitForTimeout(900)
        if (run) await run(page)
        await page.evaluate(() => { const e = document.querySelector('.in-result .ir-result-head') || document.querySelector('.in-prompt'); if (e && /practise/.test(location.hash)) e.scrollIntoView({ block: 'start' }) })
        await page.waitForTimeout(150)
      } catch (e) { fails.push(`${theme}/${name}: ${String(e.message).split('\n')[0]}`) }
      await page.screenshot({ path: path.join(OUT, `${theme}-${W}-${name}.png`) })
      const real = errs.filter((e) => !/favicon|Failed to load resource/.test(e))
      if (real.length) fails.push(`${theme}/${name}: CONSOLE ${real[0].slice(0, 200)}`)
      await page.close()
    }
    await ctx.close()
  }
  await browser.close()
  console.log(fails.length ? 'ISSUES:\n' + fails.join('\n') : 'all states captured')
})()
