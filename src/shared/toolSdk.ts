// The widget SDK for custom tools. The HOST injects this runtime (a base stylesheet and a small script) into every custom
// document before it runs, so a tool never has to hand-write the postMessage protocol and the SDK can never be fetched or
// left out. It runs INSIDE the sealed frame (sandbox="allow-scripts", no network, no storage, no parent access) and gains
// no capability: it only wraps `parent.postMessage` with the messages of docs/INSTRUMENTS.md. Documented in docs/CUSTOM-TOOLS.md.
//
// Pure strings and one pure function, so main, renderer and tests share it.
import type { FrameTheme } from './instruments'

/** The documented theme variables every tool can use. */
export const TOOL_THEME_VARS = ['--bg', '--panel', '--text', '--muted', '--border', '--accent', '--good', '--bad', '--radius', '--font', '--mono'] as const

export interface ToolSdkOptions {
  theme?: FrameTheme
  accent?: string
  /** The tool's grading mode; lets `tool.submit` reject a missing score for 'computed' tools while the author is testing. */
  grading?: 'computed' | 'judged' | 'self'
}

export const TOOL_BASE_CSS = `
:root{--bg:#ffffff;--panel:#f0f2f6;--panel-2:#e7eaf0;--text:#151a24;--muted:#5d6676;--border:#cdd2dc;--accent:#4f46e5;--on-accent:#ffffff;--accent-soft:rgba(79,70,229,.1);--good:#167a55;--bad:#c0392f;--warn:#a35f0a;--radius:8px;--font:Inter,'Segoe UI Variable','Segoe UI',-apple-system,BlinkMacSystemFont,system-ui,'Helvetica Neue',Arial,sans-serif;--mono:'JetBrains Mono',ui-monospace,'Cascadia Code','SF Mono',Consolas,Menlo,monospace;color-scheme:light}
:root[data-theme="dark"]{--bg:#161a23;--panel:#1d222d;--panel-2:#262c3a;--text:#eceef4;--muted:#9aa3b4;--border:#38405a;--accent:#8d93ff;--on-accent:#0b0d1c;--accent-soft:rgba(141,147,255,.16);--good:#3fcf9a;--bad:#ff7f76;--warn:#e8ac4e;color-scheme:dark}
:where(html){background:transparent}
:where(body){margin:0;padding:12px;font:15px/1.5 var(--font);color:var(--text);background:transparent}
:where(h1,h2,h3,h4){margin:0 0 .5em;line-height:1.25;font-weight:650}
:where(h1){font-size:20px}:where(h2){font-size:17px}:where(h3,h4){font-size:15px}
:where(p,ul,ol){margin:0 0 .75em}
:where(a){color:var(--accent)}
:where(code,kbd,pre,.mono){font-family:var(--mono);font-size:.92em}
:where(button){font:inherit;min-height:36px;padding:6px 14px;border-radius:var(--radius);border:1px solid var(--border);background:var(--panel);color:var(--text);cursor:pointer;touch-action:manipulation}
:where(button:hover:not(:disabled)){border-color:var(--accent)}
:where(button.primary,button[data-primary]){background:var(--accent);border-color:var(--accent);color:var(--on-accent);font-weight:600}
:where(button:disabled){opacity:.5;cursor:not-allowed}
:where(input,select,textarea){font:inherit;min-height:36px;max-width:100%;padding:6px 10px;border-radius:var(--radius);border:1px solid var(--border);background:var(--bg);color:var(--text)}
:where(input[type=range]){min-height:0;padding:0}
:where(label){font-size:13px;color:var(--muted)}
:where(a,button,input,select,textarea,summary,[tabindex]):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
:where(.card){background:var(--panel);border:1px solid var(--border);border-radius:calc(var(--radius) + 2px);padding:12px 14px}
:where(.row){display:flex;flex-wrap:wrap;gap:8px;align-items:center}
:where(.stack){display:flex;flex-direction:column;gap:10px}
:where(.muted){color:var(--muted)}:where(.good){color:var(--good)}:where(.bad){color:var(--bad)}
:where(.chip){display:inline-block;padding:2px 10px;border-radius:999px;background:var(--accent-soft);color:var(--text);font-size:13px}
:where(.sr-only){position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}}
`.trim()

/** The runtime. ES5 on purpose (no build step, runs anywhere). `__BOOT__` is replaced with a JSON object. */
export const TOOL_SDK_JS = `
(function () {
  'use strict';
  var BOOT = __BOOT__;
  var root = document.documentElement;
  var MAX_STATE = 51200, MAX_SUBMISSION = 204800, MAX_SUMMARY = 20000;
  var readied = false, initMsg = null, testing = false, lastHeight = -1, pendingResize = false, errorCount = 0;
  var handlers = [];
  function post(m) { try { parent.postMessage(m, '*'); } catch (e) {} }
  function bytes(v) {
    var s = JSON.stringify(v);
    if (s === undefined) return -1;
    return typeof TextEncoder === 'function' ? new TextEncoder().encode(s).length : s.length;
  }
  function report(msg) {
    errorCount++;
    if (errorCount > 10) return;
    post({ t: 'error', message: String(msg).slice(0, 300) });
  }
  function applyTheme(mode, accent) {
    mode = mode === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', mode);
    tool.theme.mode = mode;
    if (typeof accent === 'string' && /^(#[0-9a-f]{3,8}|rgba?\\([^)]*\\)|hsla?\\([^)]*\\))$/i.test(accent.trim())) {
      accent = accent.trim();
      root.style.setProperty('--accent', accent);
      tool.theme.accent = accent;
      var m = /^#([0-9a-f]{6})/i.exec(accent);
      if (m) {
        var n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        var lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        root.style.setProperty('--on-accent', lum > 0.6 ? '#0b0d1c' : '#ffffff');
        root.style.setProperty('--accent-soft', 'rgba(' + r + ',' + g + ',' + b + ',' + (mode === 'dark' ? '.16' : '.1') + ')');
      }
    }
  }
  function bodyHeight() {
    var b = document.body;
    if (!b) return 0;
    var cs = getComputedStyle(b);
    return Math.ceil(b.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0));
  }
  function sendResize() {
    pendingResize = false;
    var h = bodyHeight();
    if (h === lastHeight) return;
    lastHeight = h;
    if (h > 0) post({ t: 'resize', height: h });
  }
  function scheduleResize() {
    if (pendingResize) return;
    pendingResize = true;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sendResize); else setTimeout(sendResize, 16);
  }
  var tool = {
    version: 1,
    config: null,
    saved: null,
    theme: { mode: BOOT.theme === 'dark' ? 'dark' : 'light', accent: BOOT.accent || '' },
    onInit: function (fn) {
      if (typeof fn !== 'function') throw new TypeError('tool.onInit needs a function');
      handlers.push(fn);
      if (initMsg) { try { fn(initMsg); } catch (e) { report(e && e.message ? e.message : e); } }
    },
    ready: function () {
      if (readied) return;
      readied = true;
      post({ t: 'ready' });
      scheduleResize();
    },
    saveState: function (state) {
      var n = bytes(state);
      if (n < 0) throw new TypeError('tool.saveState needs plain JSON data');
      if (n > MAX_STATE) throw new RangeError('tool.saveState: the state is ' + Math.round(n / 1024) + ' KB; the limit is 50 KB');
      if (testing) return;
      post({ t: 'state', state: state });
    },
    submit: function (r) {
      if (!r || typeof r !== 'object') throw new TypeError('tool.submit needs an object { submission, score, summary }');
      if (typeof r.summary !== 'string') throw new TypeError('tool.submit needs summary: a plain-text description of what the learner did');
      var score = r.score;
      if (score !== undefined && score !== null) {
        if (typeof score !== 'number' || !isFinite(score) || score < 0 || score > 1) throw new RangeError('tool.submit: score must be a number from 0 to 1');
      } else {
        score = undefined;
        if (BOOT.grading === 'computed') throw new TypeError('tool.submit: this tool is graded by computing, so it must give a score from 0 to 1');
      }
      var sub = r.submission === undefined ? null : r.submission;
      var n = bytes(sub);
      if (n < 0) throw new TypeError('tool.submit: submission must be plain JSON data');
      if (n > MAX_SUBMISSION) throw new RangeError('tool.submit: the submission is too large (limit 200 KB)');
      var msg = { t: 'submit', submission: sub, summary: r.summary.slice(0, MAX_SUMMARY) };
      if (score !== undefined) msg.score = score;
      if (testing) return msg;
      post(msg);
      return msg;
    },
    resize: function () { scheduleResize(); }
  };
  window.tool = tool;
  applyTheme(BOOT.theme, BOOT.accent);

  window.addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'init') {
      initMsg = { config: m.config === undefined ? null : m.config, theme: m.theme, accent: m.accent, saved: m.saved === undefined ? null : m.saved };
      tool.config = initMsg.config;
      tool.saved = initMsg.saved;
      applyTheme(m.theme, m.accent);
      for (var i = 0; i < handlers.length; i++) { try { handlers[i](initMsg); } catch (err) { report(err && err.message ? err.message : err); } }
      scheduleResize();
    } else if (m.t === 'theme') {
      applyTheme(m.theme, m.accent);
    } else if (m.t === 'probe') {
      var b = document.body;
      post({
        t: 'probe-result',
        height: bodyHeight(),
        text: b ? (b.innerText || '').trim().length : 0,
        controls: document.querySelectorAll('button,input,select,textarea,a[href],[tabindex],canvas,svg,[role=button]').length,
        errors: errorCount
      });
    } else if (m.t === 'selftest') {
      var done = function (ok, message, absent) { post({ t: 'selftest-result', ok: ok, absent: !!absent, message: String(message || '').slice(0, 300) }); testing = false; };
      if (typeof tool.selfTest !== 'function') return done(true, '', true);
      testing = true;
      var out;
      try { out = Promise.resolve(tool.selfTest()); } catch (err) { return done(false, 'selfTest threw: ' + (err && err.message ? err.message : err)); }
      out.then(function (r) { done(!!(r && r.ok === true), r && r.message ? r.message : (r && r.ok === true ? '' : 'selfTest did not return { ok: true }')); },
               function (err) { done(false, 'selfTest threw: ' + (err && err.message ? err.message : err)); });
    }
  });
  window.addEventListener('error', function (e) { report((e.message || 'Error') + (e.lineno ? ' (line ' + e.lineno + ')' : '')); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; report('Unhandled promise rejection: ' + (r && r.message ? r.message : r)); });
  function start() {
    if (typeof ResizeObserver === 'function' && document.body) { new ResizeObserver(scheduleResize).observe(document.body); }
    setTimeout(function () { if (!readied) tool.ready(); }, 0);
  }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
`.trim()

/**
 * Puts the base stylesheet and the SDK at the start of the document's head, before any of the author's own code, so the
 * author's CSS can override the base and the SDK's error reporting sees every error. Works for full documents, fragments
 * and documents without a head. Pure.
 */
export function injectToolSdk(html: string, opts: ToolSdkOptions = {}): string {
  const boot = JSON.stringify({ theme: opts.theme === 'dark' ? 'dark' : 'light', accent: opts.accent ?? '', grading: opts.grading ?? '' }).replace(/</g, '\\u003c')
  const block = `<meta charset="utf-8"><style id="tool-sdk-css">${TOOL_BASE_CSS}</style><script id="tool-sdk">${TOOL_SDK_JS.replace('__BOOT__', () => boot)}</script>`
  const text = String(html ?? '')
  const head = /<head(?:\s[^>]*)?>/i.exec(text)
  if (head) return text.slice(0, head.index + head[0].length) + block + text.slice(head.index + head[0].length)
  const htmlTag = /<html(?:\s[^>]*)?>/i.exec(text)
  if (htmlTag) return text.slice(0, htmlTag.index + htmlTag[0].length) + `<head>${block}</head>` + text.slice(htmlTag.index + htmlTag[0].length)
  const doctype = /^\s*<!doctype[^>]*>/i.exec(text)
  const at = doctype ? doctype[0].length : 0
  return text.slice(0, at) + `<head>${block}</head>` + text.slice(at)
}
