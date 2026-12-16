// Design review screenshots of every screen and important state, from the web preview (in-browser mock).
//   npm i --no-save playwright-core && npx playwright-core install chromium
//   npm run build:web && python3 -m http.server 5301 --directory out/web &
//   node scripts/screenshots.cjs <out-dir> [filter] [--size=1440x900] [--themes=light,dark]
const { chromium } = require('playwright-core')
const fs = require('fs'), path = require('path')

const OUT = process.argv[2] || '/tmp/payirchi-shots'
const FILTER = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : ''
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d
const [W, H] = arg('size', '1440x900').split('x').map(Number)
const THEMES = arg('themes', 'light,dark').split(',')
const BASE = process.env.BASE || 'http://127.0.0.1:5301/'
const AI = '#/pack/ai-devtools-support'
const SQL = '#/pack/sql-server'
const GEN = '#/pack/oncall-observability'
const KOLAM = '#/pack/kolam-first-patterns'
const PY = '#/pack/python-first-steps'
const BREAD = '#/pack/bread-basics'
fs.mkdirSync(OUT, { recursive: true })

const click = async (p, name, opts = {}) => { await p.getByRole('button', { name }).first().click({ timeout: 4000, ...opts }) }
const settle = (p, ms = 500) => p.waitForTimeout(ms)
const itemUrl = (pack, id, q = '') => `${pack}/practise/${id}${q}`

// state: [name, url (incl. ?flags before #), async (page) => void]
const states = [
  ['library', '#/'],
  ['library-empty', '?empty#/'],
  ['onboarding', '?onboard#/'],
  ['onboarding-start', '?onboard#/', async (p) => { await click(p, /^Next/); await settle(p, 200); await click(p, /^Continue/); await settle(p, 400) }],
  ['pack-overview-kolam', KOLAM],
  ['pack-overview-python', PY],
  ['pack-overview-bread', BREAD],
  ['learn-index-kolam', `${KOLAM}/learn`],
  ['learn-kolam-playback', `${KOLAM}/learn/straight-lines`, async (p) => { await p.locator('.in-cv-embed').first().scrollIntoViewIfNeeded(); await settle(p, 300) }],
  ['learn-python-live-example', `${PY}/learn/numbers-and-operators`, async (p) => { await p.getByRole('button', { name: /^Run/ }).first().click(); await settle(p, 4000) }],
  ['learn-bread-numeric-embed', `${BREAD}/learn/l-hydration`, async (p) => { await p.locator('.in-embed').first().scrollIntoViewIfNeeded(); await settle(p, 300) }],
  ['learn-bread-procedure-embed', `${BREAD}/learn/l-scaling`, async (p) => { await p.locator('.pr-embed, .in-embed').first().scrollIntoViewIfNeeded(); await settle(p, 300) }],
  ['practise-board-kolam', `${KOLAM}/practise`],
  ['practise-board-python', `${PY}/practise`],
  ['practise-board-bread', `${BREAD}/practise`],
  ['practise-board-tools-filter', `${BREAD}/practise?type=instrument:procedure`],
  ['practise-item-numeric-bread', `${BREAD}/practise/n-water-500`],
  ['practise-item-procedure-bread', `${BREAD}/practise/p-loaf`],
  ['practise-item-practice-log-bread', `${BREAD}/practise/pl-crumb`],
  ['practise-item-code-python', `${PY}/practise/code-average`],
  ['practise-item-canvas-kolam', `${KOLAM}/practise/dl-square-frame`],
  ['notes-practice-log-bread', `${BREAD}/notes?view=log`],
  ['reference-kolam', `${KOLAM}/reference`],
  ['pack-overview', AI],
  ['pack-overview-generated-new', GEN],
  ['pack-overview-sql', SQL],
  ['learn-index', `${AI}/learn`],
  ['learn-lesson', `${AI}/learn/case-lifecycle`],
  ['learn-lesson-mermaid', `${AI}/learn/rag-basics`],
  ['learn-lesson-sql', `${SQL}/learn/select-where`],
  ['practise-board', `${AI}/practise`],
  ['practise-board-filtered', `${AI}/practise?module=failures&type=diagnose`],
  ['practise-board-empty-filter', `${AI}/practise?type=sql`],
  ['practise-item-recall-before', itemUrl(AI, 'r-triage')],
  ['practise-item-recall-after', itemUrl(AI, 'r-triage'), async (p) => { await click(p, /Show answer/); await settle(p, 300); await click(p, /Good/) ; await settle(p) }],
  ['practise-item-mcq-before', itemUrl(AI, 'm-sev')],
  ['practise-item-mcq-after', itemUrl(AI, 'm-sev'), async (p) => { await p.locator('.ir-choice').first().click(); await click(p, /Check answer/); await settle(p) }],
  ['practise-item-sequence-before', itemUrl(AI, 's-lifecycle')],
  ['practise-item-sequence-after', itemUrl(AI, 's-lifecycle'), async (p) => { await click(p, /Check order/); await settle(p) }],
  ['practise-item-explain-before', itemUrl(AI, 'e-rag')],
  ['practise-item-explain-after', itemUrl(AI, 'e-rag'), async (p) => { await p.locator('textarea').first().fill('RAG embeds the question, retrieves the nearest chunks from a vector index and sends them with the question to the model so it answers from the documents. Hybrid search and reranking improve recall.'); await click(p, /Grade|Submit|Check/); await settle(p, 1200) }],
  ['practise-item-diagnose-before', itemUrl(AI, 'd-py-path')],
  ['practise-item-diagnose-after', itemUrl(AI, 'd-py-path'), async (p) => { await p.locator('textarea').first().fill('The job uses a relative path and cron runs it from a different working directory, so the file is not found. Use an absolute path or set the working directory.'); await click(p, /Grade|Submit|Check/); await settle(p, 1200) }],
  ['practise-item-sql-before', itemUrl(SQL, 'sx-sweden')],
  ['practise-item-sql-after', itemUrl(SQL, 'sx-sweden'), async (p) => { await p.locator('.cm-content').first().click(); await p.keyboard.type("SELECT CustomerID, Name FROM Customers WHERE Country = 'Sweden' ORDER BY Name"); await click(p, /Check|Run/); await settle(p, 1200) }],
  ['practise-tutor-open', itemUrl(AI, 'm-sev'), async (p) => { await p.locator('.ir-choice').first().click(); await click(p, /Check answer/); await settle(p, 300); await p.keyboard.press('Control+/'); await settle(p, 600) }],
  ['review-empty-or-start', `${AI}/review`],
  ['review-session', `${AI}/review`, async (p) => { await click(p, /Start review|Learn \d+ new/); await settle(p, 600) }],
  ['review-session-revealed', `${AI}/review`, async (p) => { await click(p, /Start review|Learn \d+ new/); await settle(p, 400); await click(p, /Show answer/).catch(()=>{}); await settle(p, 400) }],
  ['interview-setup', `${AI}/interview`],
  ['interview-live', `${AI}/interview`, async (p) => { await click(p, /Start/); await settle(p, 800) }],
  ['interview-live-answered', `${AI}/interview`, async (p) => { await click(p, /Start/); await settle(p, 600); await p.locator('textarea').first().fill('I would collect the environment, reproduce the issue, narrow it down and keep the customer updated on what I ruled out.'); await click(p, /Submit|Send|Answer|Next/); await settle(p, 1500) }],
  ['interview-report', `${AI}/interview`, async (p) => { const hit = p.locator('a[href*="/interview/"], button:has-text("View report"), li:has-text("%")').first(); await hit.click({ timeout: 4000 }); await settle(p, 800) }],
  ['reference', `${AI}/reference`],
  ['reference-sql', `${SQL}/reference`],
  ['notes', `${AI}/notes`],
  ['notes-stories', `${AI}/notes`, async (p) => { await p.getByRole('radio', { name: /stories/i }).or(p.getByRole('button', { name: /stories/i })).first().click({ timeout: 3000 }); await settle(p) }],
  ['sandbox', `${SQL}/sandbox`, async (p) => { await p.locator('.cm-content').first().click(); await p.keyboard.type('SELECT * FROM Customers ORDER BY Name'); await p.keyboard.press('Control+Enter'); await settle(p, 900) }],
  ['studio-brief', '#/studio'],
  ['studio-brief-filled', '#/studio', async (p) => { await p.getByPlaceholder(/Supporting AI/).fill('Reverse proxies for support engineers'); await p.locator('[role="radio"]').nth(1).click(); await settle(p) }],
  ['studio-outline', '#/studio', async (p) => { await p.getByPlaceholder(/Supporting AI/).fill('Reverse proxies for support engineers'); await click(p, /Draft outline/); await p.getByText('Edit the outline', { exact: false }).first().waitFor({ timeout: 30000 }).catch(() => {}); await settle(p, 1500) }],
  ['studio-generate', '#/studio', async (p) => { await p.getByPlaceholder(/Supporting AI/).fill('Reverse proxies for support engineers'); await click(p, /Draft outline/); await settle(p, 6000); await click(p, /Write the pack/); await settle(p, 3500) }],
  ['studio-review', '#/studio', async (p) => { await p.getByPlaceholder(/Supporting AI/).fill('Reverse proxies for support engineers'); await click(p, /Draft outline/); await settle(p, 6000); await click(p, /Write the pack/); await p.getByText('Open the pack', { exact: false }).first().waitFor({ timeout: 90000 }).catch(() => {}); await settle(p, 800) }],
  ['studio-extend', '#/studio/oncall-observability'],
  ['jobs-tray', `${AI}`, async (p) => { await p.evaluate(() => window.study.extendPack('oncall-observability', 'alerting')); await settle(p, 800); await p.getByText(/running|Jobs/).first().click({ timeout: 3000 }); await settle(p, 600) }],
  ['edit-details', `${GEN}/edit`],
  ['edit-lessons', `${GEN}/edit/lessons`],
  ['edit-lesson-form', `${GEN}/edit/lessons/three-signals`],
  ['edit-items-empty', `${GEN}/edit/items`],
  ['edit-reference', `${GEN}/edit/reference`],
  ['edit-builtin-locked', `${AI}/edit`],
  ['settings', '#/settings'],
  ['settings-no-ai', '?noai#/settings'],
  ['palette', AI, async (p) => { await p.keyboard.press('Control+k'); await p.keyboard.type('rev'); await settle(p, 400) }],
  ['palette-empty-query', AI, async (p) => { await p.keyboard.press('Control+k'); await p.keyboard.type('zzzzqq'); await settle(p, 400) }],
  ['error-pack-not-found', '#/pack/does-not-exist'],
  ['error-not-found-page', '#/nowhere'],
  ['practise-noai-explain', `${AI}/practise/e-rag?noai`, async (p) => { await p.locator('textarea').first().fill('RAG embeds the question and retrieves chunks from the index.'); await settle(p, 300); await click(p, /Show|Grade|Check|Submit|Reveal/); await settle(p, 800) }],
  ['tutor-noai', `${AI}?noai`, async (p) => { await p.keyboard.press('Control+/'); await settle(p, 600) }],
  ['library-noai', '?noai#/'],
  ['long-title-library', '#/', async (p) => { await p.evaluate(() => window.study.duplicatePack('ai-devtools-support', 'A very long pack title that keeps going and going so that it has to be cut off gracefully somewhere in the card, the rail and the app bar')); await p.reload(); await settle(p, 800) }],
  ['long-title-overview', '#/', async (p) => { const s = await p.evaluate(() => window.study.duplicatePack('ai-devtools-support', 'A very long pack title that keeps going and going so that it has to be cut off gracefully somewhere in the card, the rail and the app bar')); await p.evaluate((id) => { location.hash = '#/pack/' + id }, s.manifest.id); await settle(p, 900) }],
  ['focus-rings-library', '#/', async (p) => { for (let i = 0; i < 4; i++) await p.keyboard.press('Tab'); await settle(p, 200) }],
  ['focus-rings-mcq', itemUrl(AI, 'm-sev'), async (p) => { await p.locator('.ir-choice').first().focus(); await p.keyboard.press('Tab'); await settle(p, 200) }]
]

;(async () => {
  const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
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
        // onboarding is first-run only; every other state starts after it
        await settle(page, 700)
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
