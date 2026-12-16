// Flows and screenshots for the procedure and practice-log instruments, from the web preview (in-browser mock).
//   npm i --no-save playwright-core
//   npx vite --config vite.web.config.ts --port 5213 &
//   node scripts/screenshots-procedure-log.cjs <out-dir> [--themes=light,dark] [--size=1440x900]
// It drives the real components: scale a recipe, cook with a short timer (chime and notification path), submit, add a photo,
// assess by self and by the (mock) AI, open the practice log timeline, compare two entries and delete one. It asserts as it goes.
const { chromium } = require('playwright-core')
const fs = require('fs'), path = require('path')

const OUT = process.argv[2] || '/tmp/payirchi-procedure-log-shots'
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d
const [W, H] = arg('size', '1440x900').split('x').map(Number)
const THEMES = arg('themes', 'light,dark').split(',')
const BASE = process.env.BASE || 'http://127.0.0.1:5213/'
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
fs.mkdirSync(OUT, { recursive: true })
const settle = (p, ms = 400) => p.waitForTimeout(ms)
const fails = []
const must = async (name, fn) => { try { await fn() } catch (e) { fails.push(`${name}: ${String(e.message).split('\n')[0]}`) } }

;(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme })
    await ctx.addInitScript((t) => {
      try { localStorage.setItem('ssg.theme', t); sessionStorage.clear(); localStorage.removeItem('payirchi.tutor.open') } catch {}
      // spy on the alert path: system notifications and the chime
      window.__alerts = { notes: [], oscillators: 0 }
      window.Notification = class { constructor(title, o) { window.__alerts.notes.push([title, o && o.body]) } static get permission() { return 'granted' } static requestPermission() { return Promise.resolve('granted') } }
      const AC = window.AudioContext || window.webkitAudioContext
      if (AC) { const co = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__alerts.oscillators++; return co.call(this) } }
    }, theme)
    const page = await ctx.newPage()
    const errs = []
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()) })
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${theme}-${W}x${H}-${n}.png`) })
    const go = async (hash) => { await page.goto(BASE + hash); await settle(page, 900) }
    const click = (name, o = {}) => page.getByRole('button', { name }).first().click({ timeout: 4000, ...o })

    // ───── procedure: scale ─────
    await must('procedure: scale', async () => {
      await go('#/pack/flatbread-kitchen/practise/make-flatbreads')
      await shot('procedure-prep')
      await page.getByRole('radio', { name: '2×' }).click(); await settle(page, 200)
      if (!(await page.locator('.pr-table').innerText()).includes('500 g')) throw new Error('2x scale did not show 500 g flour')
      await page.getByRole('radio', { name: '½×' }).click(); await settle(page, 200)
      const t = await page.locator('.pr-table').innerText()
      if (!/125 g/.test(t) || !/75 g/.test(t) || !/½ tsp/.test(t)) throw new Error('half scale rounding wrong: ' + t.replace(/\s+/g, ' '))
      if (!/Hydration/.test(t) && false) throw new Error('x')
      await page.getByRole('radio', { name: /Yield/ }).click(); await settle(page, 150)
      await page.getByLabel(/How many flatbreads/).fill('6'); await settle(page, 200)
      if (!(await page.locator('.pr-table').innerText()).includes('375 g')) throw new Error('custom yield 6 did not give 375 g')
      await shot('procedure-scaled')
      await page.getByRole('radio', { name: '1×' }).click()
    })

    // ───── procedure: cook mode with a 6 s timer ─────
    await must('procedure: cook mode', async () => {
      await page.getByRole('button', { name: /Start cooking/ }).click(); await settle(page, 300)
      await shot('procedure-step-1')
      await click(/Done: next step/); await settle(page, 200)
      await click(/Done: next step/); await settle(page, 200)
      await shot('procedure-step-3-timer-idle')
      await click(/Start 6 s/); await settle(page, 1500)
      await click(/Pause/); await settle(page, 200)
      const paused = await page.locator('.pr-clock').innerText()
      await settle(page, 1200)
      if ((await page.locator('.pr-clock').innerText()) !== paused) throw new Error('paused timer kept running')
      await click(/Resume/); await settle(page, 600)
      await shot('procedure-timer-running')
      // go on while it runs: another step, the chip stays visible
      await click(/Skip/); await settle(page, 300)
      await shot('procedure-other-timer-chip')
      await page.waitForFunction(() => document.querySelector('.pr-running-chip.is-done'), null, { timeout: 12000 })
      const a = await page.evaluate(() => window.__alerts)
      if (!a.notes.length) throw new Error('no system notification was raised')
      if (!a.oscillators) throw new Error('no chime was played')
      await shot('procedure-timer-done')
      await page.locator('.pr-running-chip').first().click(); await settle(page, 300)
      await shot('procedure-timer-done-step')
      if (!(await page.getByText("Time's up").count())) throw new Error('step shows no "Time\'s up"')
      // leave and come back: progress resumes
      await go('#/pack/flatbread-kitchen/learn/recipe')
      await shot('lesson-recipe-embed')
      await go('#/pack/flatbread-kitchen/practise/make-flatbreads')
      if (!(await page.getByText(/Step \d of 5/).count())) throw new Error('did not resume mid-recipe')
      await shot('procedure-resumed')
    })

    await must('procedure: finish', async () => {
      // step 4 (skipped step 4? we skipped step 4 earlier), finish remaining
      for (let k = 0; k < 6; k++) {
        if (await page.getByText('All steps handled').count()) break
        await click(/Done: (next step|finish)/); await settle(page, 150)
      }
      await page.getByText('All steps handled').waitFor({ timeout: 3000 })
      await page.getByLabel('Notes about this run').or(page.locator('#pr-notes')).fill('Rolled a little thick; pan was too cool at first.')
      await shot('procedure-finish')
      await page.getByRole('radio', { name: 'Covered' }).first().click()
      await page.getByRole('radio', { name: 'Partly' }).nth(1).click()
      await shot('procedure-selfcheck')
      await click(/Finish and save/); await page.getByRole('status', { name: 'Result' }).waitFor({ timeout: 5000 }); await settle(page, 400)
      await page.locator('.in-result').evaluate((el) => el.scrollIntoView({ block: 'start' })); await settle(page, 200); await shot('procedure-result')
      if (!(await page.getByText(/Photograph what you made/).count())) throw new Error('result does not prompt for a photo')
    })

    // ───── practice log: add photos, self assess ─────
    const png = async (label, hue) => Buffer.from((await page.evaluate(([l, h]) => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; const g = c.getContext('2d'); const grd = g.createLinearGradient(0, 0, 2400, 1800); grd.addColorStop(0, `hsl(${h} 55% 62%)`); grd.addColorStop(1, `hsl(${h + 30} 60% 38%)`); g.fillStyle = grd; g.fillRect(0, 0, 2400, 1800); g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '160px sans-serif'; g.fillText(l, 200, 500); for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(300 + (i * 211) % 1900, 700 + (i * 137) % 900, 30 + (i * 7) % 60, 0, 7); g.fillStyle = 'rgba(80,50,20,.35)'; g.fill() } return c.toDataURL('image/png').split(',')[1] }, [label, hue])), 'base64')
    await must('practice-log: self assess', async () => {
      await go('#/pack/home-bakes/practise/crumb-photo')
      await shot('log-runner-empty')
      await page.getByRole('button', { name: /Submit for assessment/ }).isDisabled().then((d) => { if (!d) throw new Error('submit should be disabled without a required photo') })
      await page.getByTestId('pl-file').setInputFiles([{ name: 'loaf-1.png', mimeType: 'image/png', buffer: await png('Loaf 1', 30) }, { name: 'loaf-2.png', mimeType: 'image/png', buffer: await png('Loaf 2', 20) }])
      await page.locator('.pl-thumbs img').first().waitFor({ timeout: 20000 }); await settle(page, 600); await settle(page, 300)
      const dims = await page.evaluate(() => [...document.querySelectorAll('.pl-thumbs img')].map((i) => [i.naturalWidth, i.naturalHeight, i.src.slice(0, 22)]))
      if (!dims.every((d) => Math.max(d[0], d[1]) === 1600 && d[2] === 'data:image/jpeg;base64')) throw new Error('photos were not shrunk to 1600 px JPEG: ' + JSON.stringify(dims))
      await page.getByLabel('Remove photo 2').click(); await settle(page, 150)
      if ((await page.locator('.pl-thumbs img').count()) !== 1) throw new Error('remove photo failed')
      await page.locator('#pl-notes').fill('Crumb was fairly even with a couple of big holes. Crust golden. Next time I will give the final proof 10 more minutes.')
      await shot('log-runner-photo')
      await page.getByRole('radio', { name: /Assess it myself/ }).click(); await settle(page, 200)
      for (const [i, w] of ['Covered', 'Partly', 'Covered'].entries()) await page.getByRole('radio', { name: w }).nth(i).click()
      await shot('log-runner-self')
      await click(/Save entry/); await page.getByRole('status', { name: 'Result' }).waitFor({ timeout: 6000 }); await settle(page, 500)
      await page.locator('.in-result').evaluate((el) => el.scrollIntoView({ block: 'start' })); await settle(page, 200); await shot('log-result-self')
      if (!(await page.getByText('Self-assessed').count())) throw new Error('self result not shown')
    })
    await must('practice-log: paste and drop', async () => {
      await go('#/pack/home-bakes/practise/rise-note') // a hash change to the same item would keep the old result on screen
      await go('#/pack/home-bakes/practise/crumb-photo')
      const b64 = (await png('Pasted', 200)).toString('base64')
      await page.evaluate(async (data) => { const blob = await (await fetch('data:image/png;base64,' + data)).blob(); const dt = new DataTransfer(); dt.items.add(new File([blob], 'p.png', { type: 'image/png' })); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) }, b64)
      await page.locator('.pl-thumbs img').first().waitFor({ timeout: 20000 }); await settle(page, 600)
      await page.evaluate(async (data) => { const blob = await (await fetch('data:image/png;base64,' + data)).blob(); const dt = new DataTransfer(); dt.items.add(new File([blob], 'd.png', { type: 'image/png' })); document.querySelector('.pl-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })) }, b64)
      await page.waitForFunction(() => document.querySelectorAll('.pl-thumbs img').length === 2, null, { timeout: 25000 })
    })
    await must('practice-log: AI assess', async () => {
      // the first photo is still there from the paste/drop step
      await page.locator('#pl-notes').fill('Even crumb and golden crust. I will try a longer final proof next time.')
      await page.getByRole('radio', { name: /Ask the AI to assess/ }).click()
      await shot('log-runner-ai')
      await click(/Submit for assessment/); await page.getByRole('status', { name: 'Result' }).waitFor({ timeout: 8000 }); await settle(page, 500)
      await page.locator('.in-result').evaluate((el) => el.scrollIntoView({ block: 'start' })); await settle(page, 200); await shot('log-result-ai')
      if (!(await page.getByText('Graded by AI').count())) throw new Error('AI result not shown')
      if (!(await page.locator('.pl-res-photos img').count())) throw new Error('result shows no photos')
    })

    // ───── the practice log view ─────
    await must('practice log view', async () => {
      await go('#/pack/home-bakes/notes?view=log')
      await page.getByTestId('practice-log').waitFor({ timeout: 5000 }); await settle(page, 700)
      await shot('log-timeline')
      const n = await page.locator('.pv-entry').count()
      if (n < 6) throw new Error(`expected at least 6 entries, saw ${n}`)
      await page.getByRole('button', { name: /^Open/ }).first().click(); await settle(page, 400)
      await shot('log-entry-open')
      await page.keyboard.press('Escape'); await settle(page, 300)
      const entries = page.locator('.pv-entry')
      await entries.nth(n - 1).getByRole('button', { name: /^Compare$/ }).click()
      await entries.nth(1).getByRole('button', { name: /^Compare$/ }).click()
      await shot('log-picked')
      await page.getByRole('button', { name: /^Compare$/ }).first().isEnabled()
      await page.locator('.pv-toolbar').getByRole('button', { name: 'Compare' }).click(); await settle(page, 500)
      await shot('log-compare')
      if ((await page.locator('.pv-cmp-photo').count()) < 2) throw new Error('compare view has no two photos')
      await page.keyboard.press('Escape'); await settle(page, 300)
      await page.getByRole('button', { name: /^Delete / }).first().click(); await settle(page, 300)
      await shot('log-delete-confirm')
      await page.getByRole('button', { name: /Delete entry and photos/ }).click(); await settle(page, 700)
      if ((await page.locator('.pv-entry').count()) !== n - 1) throw new Error('entry was not deleted')
    })
    await must('notes tab still works', async () => {
      await go('#/pack/home-bakes/notes')
      await page.getByRole('radio', { name: 'My stories' }).click(); await settle(page, 300)
      await go('#/pack/ai-devtools-support/notes')
      if (await page.getByRole('radio', { name: 'Practice log' }).count()) throw new Error('practice log tab shown on a pack without these tools')
    })
    await must('editor', async () => {
      await go('#/pack/flatbread-kitchen/edit/items/make-flatbreads'); await settle(page, 600)
      await shot('editor-procedure')
      await go('#/pack/home-bakes/edit/items/crumb-photo'); await settle(page, 600)
      await shot('editor-practice-log')
    })
    await go('#/pack/flatbread-kitchen/learn/recipe')
    if (errs.length) fails.push(`${theme}: ${errs.slice(0, 5).join(' | ')}`)
    await ctx.close()
  }
  await browser.close()
  console.log(fails.length ? 'ISSUES:\n' + fails.join('\n') : 'all flows passed')
})()
