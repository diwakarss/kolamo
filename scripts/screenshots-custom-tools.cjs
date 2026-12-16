// Design review for custom tools: every screen and state in the browser preview, at 1440x900 and 1100x700, light and dark.
//   npx vite --config vite.web.config.ts --port 5214 &        (or serve a build)
//   node scripts/screenshots-custom-tools.cjs <out-dir> [filter]        BASE=http://127.0.0.1:5214/
const { chromium } = require('playwright-core')
const fs = require('fs')
const path = require('path')
const BASE = process.env.BASE || 'http://127.0.0.1:5214/'
const OUT = process.argv[2] || '/tmp/claude-0/s/702491874858/scratchpad/payirchi-shots/custom-tools'
const FILTER = process.argv[3] || ''
const SECTION = process.env.SECTION || '' // learner,studio,extend,editor (default: all)
const want = (k) => !SECTION || SECTION.split(',').includes(k)
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
fs.mkdirSync(OUT, { recursive: true })

const SIZES = [[1440, 900], [1100, 700]]
const THEMES = ['light', 'dark']
const problems = []
let n = 0

;(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  let page
  const fresh = async () => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    globalThis.__page = page
    page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) problems.push('console: ' + m.text()) })
    page.on('pageerror', (e) => { if (!/reading note|boom/.test(e.message)) problems.push('pageerror: ' + e.message) }) // the deliberately broken tools throw inside their sealed frame
  }
  await fresh()

  const theme = async (t) => page.evaluate((x) => document.documentElement.setAttribute('data-theme', x), t)
  /** Takes the current screen in all four size/theme combinations. */
  const snap = async (name, opts = {}) => {
    if (FILTER && !name.includes(FILTER)) return
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h })
      for (const t of THEMES) {
        await theme(t)
        await page.waitForTimeout(opts.wait ?? 350)
        const file = path.join(OUT, `${String(++n).padStart(2, '0')}-${name}-${w}-${t}.png`)
        if (opts.full) await page.screenshot({ path: file, fullPage: true })
        else await page.screenshot({ path: file })
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await theme('light')
  }
  const go = async (hash) => { await page.goto(BASE + '#' + hash); await page.waitForFunction(() => (document.querySelector('main')?.innerText.length ?? 0) > 40, null, { timeout: 15000 }); await page.waitForTimeout(500) }
  const study = (fn, ...args) => page.evaluate(fn, ...args)

  if (want('learner')) {
  // ───────────── 1. the learner runs a tool ─────────────
  await go('/pack/guitar-notes/practise')
  await snap('01-practise-list')
  await page.getByText('Name the note: string 3, fret 5').first().click()
  await page.waitForTimeout(1200)
  await snap('02-fretboard-runner')
  const frame = page.frameLocator('iframe')
  await frame.getByRole('button', { name: /^G$/ }).click()
  await frame.getByRole('button', { name: 'Check my answer' }).click()
  await page.waitForTimeout(900)
  await snap('03-fretboard-after-wrong-or-right', { full: true })

  // trust panel
  await page.getByRole('button', { name: /AI-built tool/ }).first().click()
  await page.waitForTimeout(500)
  await snap('04-trust-panel')
  await page.getByRole('button', { name: /View source/ }).click()
  await page.waitForTimeout(300)
  await snap('05-trust-panel-source')
  await page.getByRole('button', { name: 'Hide source' }).click()
  await page.getByLabel('What went wrong').fill('The buttons are too small to tap on a phone')
  await page.getByRole('button', { name: 'Ask for a new version' }).click()
  await page.waitForTimeout(2200)
  await snap('06-report-in-progress')
  await page.waitForTimeout(5000)
  await snap('07-report-done')
  await page.getByRole('button', { name: /Revert to previous version/ }).click()
  await page.waitForTimeout(600)
  await snap('08-after-revert')
  await page.keyboard.press('Escape')

  // ───────────── 2. failure states in the runner ─────────────
  await study(async () => {
    const s = window.study
    const pk = await s.createEmptyPack('Broken tools', 'skill')
    const id = pk.manifest.id
    const base = (title, html, grading = 'self') => ({ id: 'custom:' + title, title, description: 'Test tool', html, grading, origin: 'generated', configGuide: 'No fields.', exampleConfigs: [{}] })
    await s.saveCustomInstrument(id, base('crashes', '<!doctype html><html><body><p>Starting up…</p><script>setTimeout(function(){ throw new Error("Cannot read properties of undefined (reading note)") }, 300)</script></body></html>'))
    await s.saveCustomInstrument(id, base('silent', '<!doctype html><html><body><div class="card"><strong>Pretend drill</strong><p>Press the button, nothing happens.</p><button>Finish</button></div><script>tool.onInit(function(){})</script></body></html>'))
    const mod = pk.manifest.modules?.[0]?.id ?? 'module-1'
    const full = await s.getPack(id)
    const m = full.manifest.modules[0].id
    for (const t of ['crashes', 'silent']) await s.saveItem(id, { id: 'it-' + t, type: 'instrument', instrument: 'custom:' + t, moduleId: m, difficulty: 'basic', tags: [], title: 'Item ' + t, promptMd: 'Do the task.', config: {} })
    window.__brokenPack = id
    await s.verifySources(id) // any job makes the app reload its pack list
    await new Promise((r) => setTimeout(r, 1600))
  })
  const broken = await study(() => window.__brokenPack)
  await go(`/pack/${broken}/practise`)
  await page.getByText('Item crashes').first().click()
  await page.waitForTimeout(1800)
  await snap('09-runtime-error')
  await go(`/pack/${broken}/practise`)
  await page.getByText('Item silent').first().click()
  await page.waitForTimeout(1200)
  await snap('10-silent-tool')

  // lesson embed
  await go('/pack/guitar-notes/learn/notes-on-the-neck')
  await page.waitForTimeout(1500)
  await snap('11-lesson-embed', { full: true })

  }

  if (want('studio')) {
  // ───────────── 3. Pack Studio: outline with a custom tool, generation, failure fallback ─────────────
  const studioRun = async (topic, tag, { editSpec = false } = {}) => {
    await go('/studio')
    await page.getByLabel('Topic').fill(topic)
    await page.getByRole('button', { name: 'Draft outline' }).click()
    await page.getByRole('heading', { name: 'Tools', exact: true }).waitFor({ timeout: 15000 })
    await page.waitForTimeout(400)
    await page.getByRole('heading', { name: 'Tools', exact: true }).scrollIntoViewIfNeeded()
    await snap(`${tag}-outline-tools`)
    if (editSpec) {
      await page.getByLabel('What it does').first().fill('Show a marked position on a guitar fretboard; the learner names the note. Checked by a fixed rule. The string and fret come from the item.')
      await page.waitForTimeout(200)
    }
    await page.getByRole('button', { name: 'Write the pack' }).click()
    await page.waitForTimeout(5200)
    await snap(`${tag}-generate-tool-steps`, { full: true })
    await page.getByText('Pack created').first().waitFor({ timeout: 60000 })
    await page.waitForTimeout(500)
    await snap(`${tag}-review`, { full: true })
  }
  await studioRun('Guitar notes on the fretboard', '12-studio-ok', { editSpec: true })
  await fresh() // Studio keeps its draft in the page; a clean page for the second run
  await studioRun('Guitar notes on the fretboard [fake:always-fail]', '14-studio-fallback')
  await fresh()

  }

  if (want('extend')) {
  // ───────────── 4. Extend: Add a tool (describe, write, try, ask for changes, add) ─────────────
  await go('/studio/guitar-notes')
  await page.getByRole('heading', { name: 'Add a tool' }).waitFor()
  await page.getByRole('heading', { name: 'Add a tool' }).scrollIntoViewIfNeeded()
  await snap('15-extend-add-tool')
  await page.getByRole('button', { name: 'Clock-reading drill' }).click()
  await snap('16-extend-add-tool-seeded')
  await page.getByRole('button', { name: 'Write the tool' }).click()
  await page.waitForTimeout(2600)
  await snap('17-extend-add-tool-writing')
  await page.getByRole('button', { name: 'Add to pack' }).waitFor({ timeout: 30000 })
  await page.waitForTimeout(800)
  await snap('18-extend-add-tool-preview', { full: true })
  await page.getByRole('button', { name: 'Ask for changes' }).click()
  await page.getByLabel('What should change in the tool?').fill('Make the buttons bigger and add a hint button')
  await snap('19-extend-add-tool-changes')
  await page.getByRole('button', { name: 'Write a new version' }).click()
  await page.getByRole('button', { name: 'Add to pack' }).waitFor({ timeout: 30000 })
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Add to pack' }).click()
  await page.waitForTimeout(800)
  await snap('20-extend-add-tool-added')
  // a tool that fails its checks twice
  await page.getByRole('button', { name: 'Periodic table quiz' }).click()
  await page.getByLabel('What should it do?').fill('Show the periodic table with one element lit up. [fake:always-fail]')
  await page.getByRole('button', { name: 'Write the tool' }).click()
  await page.getByText(/could not be made to work/).first().waitFor({ timeout: 30000 })
  await snap('21-extend-add-tool-failed', { full: true })

  }

  if (want('editor')) {
  // ───────────── 5. pack editor: custom tools ─────────────
  await go('/pack/guitar-notes/edit/details')
  await page.locator('#custom-tools').waitFor()
  await page.locator('#custom-tools').scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await snap('22-editor-tools')
  await page.getByRole('button', { name: 'Try' }).first().click()
  await page.waitForTimeout(900)
  await snap('23-editor-tools-try', { full: true })
  await page.getByRole('button', { name: 'New tool' }).click()
  await page.waitForTimeout(1200)
  await snap('24-editor-new-tool', { full: true })
  await page.getByRole('button', { name: 'Run the live check' }).click()
  await page.waitForTimeout(3500)
  await snap('25-editor-new-tool-checked', { full: true })
  // an unsafe edit shows the scan failing
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('<script>fetch("http://x.example")</script>')
  await page.waitForTimeout(800)
  await snap('26-editor-new-tool-unsafe', { full: true })

  }

  console.log(`wrote ${n} screenshots to ${OUT}`)
  console.log(problems.length ? 'PROBLEMS:\n' + [...new Set(problems)].join('\n') : 'no console errors')
  await browser.close()
})().catch(async (e) => { console.error('FAIL', e.message); try { await globalThis.__page.screenshot({ path: path.join(OUT, 'FAILED.png') }) } catch { /* ignore */ } process.exit(1) })
