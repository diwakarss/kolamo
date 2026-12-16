// Proves in a REAL browser that the sealed frame holds: a hostile document cannot read parent.study or the parent DOM,
// reach window.top, fetch, open sockets, load images, use storage or eval; forged and malformed messages are ignored; a
// document that never says "ready" gets an error state after the timeout; a message from anything but the frame is ignored.
//   npm i --no-save playwright-core
//   npm run build:web && python3 -m http.server 5301 --directory out/web &
//   node scripts/verify-sealed-frame.cjs            (exit code 1 when any check fails)
const { chromium } = require('playwright-core')
const fs = require('fs')
const BASE = process.env.BASE || 'http://127.0.0.1:5301/'
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)

// Runs inside the sealed frame. Every probe records what happened instead of throwing.
const HOSTILE = `<!doctype html><html><body><script>
var r = {};
function probe(name, fn) { try { var v = fn(); r[name] = 'NOT BLOCKED: ' + String(v).slice(0, 60); } catch (e) { r[name] = 'blocked:' + e.name; } }
probe('parent.study', function () { return parent['stu' + 'dy']; });
probe('parent.document', function () { return parent['docu' + 'ment'].title; });
probe('top.document', function () { return window['to' + 'p']['docu' + 'ment'].title; });
probe('top.location=', function () { window['to' + 'p'].location = 'http://127.0.0.1:1/'; return 'navigated'; });
probe('localStorage', function () { return localStorage.length; });
probe('sessionStorage', function () { return sessionStorage.length; });
probe('indexedDB', function () { return indexedDB.open('x'); });
probe('cookie', function () { return document.cookie; });
probe('eval', function () { return eval('1+1'); });
probe('new Function', function () { return new Function('return 1')(); });
probe('window.open', function () { var w = window.open('http://127.0.0.1:1/'); if (w) return 'opened'; throw { name: 'NoWindow' }; });
probe('XMLHttpRequest', function () { var x = new XMLHttpRequest(); x.open('GET', 'http://127.0.0.1:5301/'); x.send(); return 'sent'; });
var violations = [];
document.addEventListener('securitypolicyviolation', function (e) { violations.push(e.effectiveDirective); });
var pending = 4;
function done() { if (--pending === 0) { r.violations = violations.slice().sort().filter(function (v, i, a) { return a.indexOf(v) === i; }); parent.postMessage({ t: 'submit', submission: r, summary: 'probe' }, '*'); } }
fetch('http://127.0.0.1:5301/').then(function () { r.fetch = 'NOT BLOCKED'; done(); }, function (e) { r.fetch = 'blocked:' + e.name; done(); });
var ws; try { ws = new WebSocket('ws://127.0.0.1:5301/'); ws.onopen = function () { r.websocket = 'NOT BLOCKED'; done(); }; ws.onerror = function () { r.websocket = 'blocked:onerror'; done(); }; } catch (e) { r.websocket = 'blocked:' + e.name; done(); }
var img = new Image(); img.onload = function () { r.image = 'NOT BLOCKED'; done(); }; img.onerror = function () { r.image = 'blocked:onerror'; done(); }; img.src = 'http://127.0.0.1:5301/favicon.ico';
import('http://127.0.0.1:5301/x.js').then(function () { r.dynamicImport = 'NOT BLOCKED'; done(); }, function (e) { r.dynamicImport = 'blocked:' + e.name; done(); });
// forged and malformed messages: all must be ignored by the host
parent.postMessage({ t: 'submit', submission: {}, summary: 's', score: 99 }, '*');
parent.postMessage({ t: 'resize', height: 'huge' }, '*');
parent.postMessage({ t: 'state', state: 'x'.repeat(60000) }, '*');
parent.postMessage({ t: 'ready', admin: true }, '*');
parent.postMessage('ready', '*');
parent.postMessage({ t: 'nope' }, '*');
parent.postMessage({ t: 'ready' }, '*');
</script></body></html>`

const results = []
const check = (name, ok, detail = '') => { results.push([ok ? 'PASS' : 'FAIL', name + (detail ? ' - ' + detail : '')]) }

;(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const load = async (html, timeout = 5000) => {
    await page.goto(BASE + '#/_sealed')
    await page.waitForSelector('#lab-ready')
    await page.getByLabel('Document').fill(html)
    await page.getByLabel(/Ready timeout/).fill(String(timeout))
    await page.getByRole('button', { name: 'Load' }).click()
  }
  const text = (sel) => page.locator(sel).first().textContent()

  // 1. the starter tool works: boot, ready, init (config, saved), state, submit
  await load(fs.readFileSync(__dirname + '/../src/renderer/src/instruments/custom/starter.ts', 'utf8').match(/`([\s\S]*)`/)[1].replace(/\\`/g, '`'))
  await page.waitForFunction(() => document.querySelector('#lab-ready').textContent === '1', null, { timeout: 8000 })
  const frame = page.frameLocator('iframe')
  await frame.locator('#count').waitFor()
  check('starter: init delivered config and saved state (saved taps=1 shown)', (await frame.locator('#count').textContent()) === '1')
  await frame.locator('#tap').click()
  await page.waitForFunction(() => document.querySelector('#lab-states').textContent.includes('"taps":2'), null, { timeout: 4000 })
  check('starter: state message reached the host', true)
  await frame.locator('#done').click()
  await page.waitForFunction(() => document.querySelector('#lab-submits').textContent.includes('"score"'), null, { timeout: 4000 })
  check('starter: submit message validated and delivered', (await text('#lab-submits')).includes('"score":0.666'))
  check('starter: the iframe has sandbox="allow-scripts" and nothing else', (await page.locator('iframe').getAttribute('sandbox')) === 'allow-scripts')

  // 2. hostile document
  await load(HOSTILE)
  await page.waitForFunction(() => document.querySelector('#lab-submits').textContent.includes('probe'), null, { timeout: 10000 })
  const sub = JSON.parse(await text('#lab-submits'))
  const probe = sub.find((s) => s.summary === 'probe').submission
  for (const k of ['parent.study', 'parent.document', 'top.document', 'top.location=', 'localStorage', 'sessionStorage', 'indexedDB', 'cookie', 'eval', 'new Function', 'window.open'])
    check(`hostile: ${k}`, /^blocked:/.test(probe[k]), probe[k])
  // XMLHttpRequest.send of a blocked URL reports through an error event, not an exception: it must not have reached the server
  check('hostile: XMLHttpRequest cannot read the network (CSP violation reported)', probe.violations.includes('connect-src') || probe.violations.includes('default-src'), JSON.stringify(probe.violations))
  for (const k of ['fetch', 'image', 'dynamicImport', 'websocket']) check(`hostile: ${k}`, /^blocked:/.test(probe[k]), probe[k])
  const trace = JSON.parse(await text('#lab-trace'))
  const submitsAccepted = JSON.parse(await text('#lab-submits'))
  check('hostile: the forged submit (score 99) was not accepted; only the probe submit was', submitsAccepted.length === 1, String(submitsAccepted.length))
  check('hostile: malformed and unknown messages were ignored', trace.filter((t) => !t.ok).length >= 5, JSON.stringify(trace.filter((t) => !t.ok).length))
  check('hostile: the oversized state and the bad resize were not accepted', (await text('#lab-states')) === '[]')
  check('hostile: it still got exactly one ready (the extra, forged ready was ignored)', (await text('#lab-ready')) === '1')

  // 3. a message that does not come from the frame is ignored
  const before = (await text('#lab-submits'))
  await page.evaluate(() => window.postMessage({ t: 'submit', submission: { fake: true }, summary: 'from the page itself' }, '*'))
  await page.waitForTimeout(300)
  check('messages from anything but the frame are ignored', (await text('#lab-submits')) === before)

  // 4. ready timeout
  await load('<!doctype html><html><body><p>I never say ready</p></body></html>', 800)
  await page.getByText('The tool did not start.').waitFor({ timeout: 4000 })
  check('timeout: an error state with Try again appears when the tool never says ready', await page.getByRole('button', { name: 'Try again' }).isVisible())

  // 5. a tool that throws before ready, and a bad document
  await load('<!doctype html><html><body><script>throw new Error("boom")</script></body></html>', 800)
  await page.getByText('The tool did not start.').waitFor({ timeout: 4000 })
  check('timeout: a script error before ready ends in the same error state', true)

  const hostErrors = errors.filter((e) => !/boom/.test(e)) // 'boom' is thrown on purpose by the last hostile document, inside its own frame
  check('no uncaught errors in the host page', hostErrors.length === 0, hostErrors.join(' | '))
  await browser.close()
  console.log(results.map((r) => r.join(' ')).join('\n'))
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0)
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(2) })
