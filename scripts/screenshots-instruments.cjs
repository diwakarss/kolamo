// Screenshots of the instrument framework (numeric reference instrument, Studio tools, editor tools, overview row),
// from the web preview (in-browser mock). Use it as the template for your own instrument's screenshots.
//   npm i --no-save playwright-core      (a system Chrome is used when CHROME or /usr/bin/google-chrome exists)
//   npm run build:web && python3 -m http.server 5301 --directory out/web &
//   node scripts/screenshots-instruments.cjs <out-dir> [filter] [--themes=light,dark] [--size=1440x900]
const { chromium } = require('playwright-core')
const fs = require('fs'), path = require('path')

const OUT = process.argv[2] || '/tmp/payirchi-instrument-shots'
const FILTER = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : ''
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d
const [W, H] = arg('size', '1440x900').split('x').map(Number)
const THEMES = arg('themes', 'light,dark').split(',')
const BASE = process.env.BASE || 'http://127.0.0.1:5301/'
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
const AI = '#/pack/ai-devtools-support'
fs.mkdirSync(OUT, { recursive: true })

const click = async (p, name, opts = {}) => { await p.getByRole('button', { name }).first().click({ timeout: 4000, ...opts }) }
const settle = (p, ms = 500) => p.waitForTimeout(ms)
// the editable copy the editor states work on (the built-in pack is read-only)
const copy = (p) => p.evaluate(() => window.study.duplicatePack('ai-devtools-support', 'Instrument copy'))
const typeNumber = async (p, text) => { const i = p.getByLabel(/Your answer/).first(); await i.fill(text); await i.press('Enter'); await settle(p, 700) }

const states = [
  ['numeric-runner', `${AI}/practise/n-downtime`],
  ['numeric-runner-typed', `${AI}/practise/n-downtime`, async (p) => { await p.getByLabel(/Your answer/).first().fill('43.2') ; await settle(p, 200) }],
  ['numeric-result-right', `${AI}/practise/n-downtime`, async (p) => { await typeNumber(p, '43.3') }],
  ['numeric-result-wrong', `${AI}/practise/n-kv-token`, async (p) => { await typeNumber(p, '1,280') }],
  ['numeric-result-slip', `${AI}/practise/n-quant-size`, async (p) => { await typeNumber(p, '65') }],
  ['lesson-embed', `${AI}/learn/inference-serving`, async (p) => { await p.locator('.in-embed').first().scrollIntoViewIfNeeded(); await p.locator('.in-embed input').first().fill('14'); await p.locator('.in-embed button').first().evaluate((b) => b.click()); await settle(p, 400) }],
  ['lesson-embed-errors', '#/', async (p) => {
    const s = await copy(p)
    await p.evaluate(async (id) => {
      const pack = await window.study.getPack(id)
      const l = pack.lessons[0]
      const bad = '\n\n```instrument\n{ "instrument": "numeric", "config": \n```\n\n```instrument\n{ "instrument": "teleporter", "config": {} }\n```\n\n```instrument\n{ "instrument": "numeric", "config": { "answer": "lots" } }\n```\n'
      await window.study.saveLesson(id, { ...l, bodyMd: l.bodyMd + bad })
      location.hash = `#/pack/${id}/learn/${l.id}`
    }, s.manifest.id)
    await settle(p, 900)
    await p.locator('.in-embed.is-error').first().scrollIntoViewIfNeeded()
  }],
  ['practise-board-filter', `${AI}/practise?type=instrument:numeric`],
  ['overview-instruments', AI],
  ['editor-item-numeric', '#/', async (p) => { const s = await copy(p); await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/items/n-downtime` }, s.manifest.id); await settle(p, 900) }],
  ['editor-item-numeric-json', '#/', async (p) => { const s = await copy(p); await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/items/n-downtime` }, s.manifest.id); await settle(p, 900); await p.getByRole('radio', { name: 'JSON' }).click(); await settle(p, 300) }],
  ['editor-item-numeric-preview', '#/', async (p) => { const s = await copy(p); await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/items/n-downtime` }, s.manifest.id); await settle(p, 900); await p.getByRole('radio', { name: /Preview as learner/ }).click(); await settle(p, 500) }],
  ['editor-details-tools', '#/', async (p) => { const s = await copy(p); await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/details` }, s.manifest.id); await settle(p, 900); await p.getByText('Tools', { exact: true }).first().scrollIntoViewIfNeeded(); await settle(p, 300) }],
  ['editor-add-tool-catalog', '#/', async (p) => { const s = await copy(p); await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/details` }, s.manifest.id); await settle(p, 900); await click(p, /Add a tool/); await settle(p, 500) }],
  ['editor-custom-tool-modal', '#/', async (p) => { const s = await copy(p); await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/details` }, s.manifest.id); await settle(p, 900); await p.getByRole('button', { name: /New tool/ }).first().click({ timeout: 4000 }); await settle(p, 500) }],
  ['editor-new-item-picker', '#/', async (p) => { const s = await copy(p); await p.evaluate((id) => { location.hash = `#/pack/${id}/edit/items` }, s.manifest.id); await settle(p, 900); await click(p, /^New$/); await settle(p, 500) }],
  ['studio-outline-tools', '#/studio', async (p) => {
    await p.getByPlaceholder(/Supporting AI/).fill('Kolam patterns and baking calculations')
    await click(p, /Draft outline/)
    await p.getByText('Check the plan', { exact: false }).first().waitFor({ timeout: 30000 })
    await p.getByRole('region', { name: 'Tools' }).scrollIntoViewIfNeeded()
    await settle(p, 400)
  }],
  ['studio-outline-module-plan', '#/studio', async (p) => {
    await p.getByPlaceholder(/Supporting AI/).fill('Kolam patterns and baking calculations')
    await click(p, /Draft outline/)
    await p.getByText('Check the plan', { exact: false }).first().waitFor({ timeout: 30000 })
    await p.getByText('In practice', { exact: true }).first().click()
    await settle(p, 400)
  }]
]

;(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  const fails = []
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme })
    await ctx.addInitScript((t) => { try { localStorage.setItem('ssg.theme', t) } catch {} ; try { sessionStorage.clear(); localStorage.removeItem('payirchi.tutor.open'); localStorage.removeItem('payirchi.rail.collapsed') } catch {} }, theme)
    for (const [name, url, act] of states) {
      if (FILTER && !name.includes(FILTER)) continue
      const page = await ctx.newPage()
      const errs = []
      page.on('pageerror', (e) => errs.push(e.message))
      try {
        const target = url.startsWith('#') || url.startsWith('?') ? BASE + url : BASE + '#' + url
        await page.goto(target)
        await settle(page, 800)
        if (act) await act(page)
      } catch (e) { fails.push(`${theme}/${name}: ${String(e.message).split('\n')[0]}`) }
      await page.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) })
      if (errs.length) fails.push(`${theme}/${name}: PAGE ERROR ${errs[0]}`)
      await page.close()
    }
    await ctx.close()
  }
  await browser.close()
  console.log(fails.length ? 'ISSUES:\n' + fails.join('\n') : 'all states captured')
})()
