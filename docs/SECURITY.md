# Security: what can go wrong and what stops it

Kolamo is a local app for one person. It reads packs (files) that other people or an AI wrote, and it runs two kinds of programs that come with them: **custom tools** (small web pages inside a pack) and **code exercises** (Python or JavaScript the learner types and runs). This page says, in plain language, what a malicious pack or a badly behaved AI-written tool could and could not do, how that was checked, and what to know before importing a pack from someone you do not know.

Last re-checked after the phase 4 integration (the real Electron app under Xvfb, the web preview in a real Chrome). The checks are scripts you can re-run, listed at the end.

## In one paragraph

Packs are data. The app never runs anything from a pack in its main process or with access to your files. A custom tool runs in a sealed frame: a web page with no network, no storage, no way to read the app or its data, and no way to open windows or ask for your camera or location. A code exercise runs in a background worker that has no network and no access to the app's bridge. The worst a pack can do is waste your time or processor (a tool that loops forever can slow the window), show you misleading content (a lesson that is wrong, a link that goes somewhere you did not expect), or give a wrong score to the one person it can cheat, you. It cannot read your notes, photos, progress, API keys, or files, and it cannot send anything anywhere.

## What the app protects

- Your **progress, notes, stories, practice log and photos** (they live in the app's data folder, outside every pack, and are never exported).
- Your **AI credentials**: an Anthropic API key (encrypted with the operating system's key store through Electron `safeStorage`) your Claude Code subscription login and your ChatGPT login for the Codex CLI (the app only runs the `claude` or `codex` program you installed; it never reads their login files, and sign-in happens in the CLI itself).
- Your **files and computer**: the app reads a file only when you pick it in an import dialog and writes one only when you pick a place in an export dialog.
- Your **network**: the only requests the app makes itself are to the AI engine you connected and, when you ask Pack Studio to read a web page, to that page.

## What is untrusted

| Input | Why it is untrusted |
|---|---|
| An imported pack file | Anyone can write one. Its text, links, tools and test code are the author's. |
| Text an AI engine writes (lessons, items, tools) | Models can be wrong, and a web page or note you paste to Pack Studio can try to steer them (prompt injection). |
| A web page Pack Studio fetches | It is data for the model, never instructions. Private and local addresses are refused. |
| A custom tool's own code | A program you did not write and cannot read at a glance. |
| What you type as an answer, a photo, a note | Sent to the AI engine wrapped as data, with the instruction to ignore anything in it that looks like a command. |

## The layers

**1. The app window.** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The page talks to the main process only through the typed bridge (`window.study`, `window.ssg`) that the preload script exposes; every method is listed in one place and checked by tests. The app's Content-Security-Policy is `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;` and was **not changed by phase 4** (it still has no `connect-src`, so the page can only fetch from itself). Web links open in your browser, never in the app window, and `openExternal` refuses anything that is not `http://` or `https://` (tested with `javascript:`, `file:`, `data:`, `ftp:`, UNC paths and others). Browser permissions are denied except notifications (timer alerts), copying text and fullscreen, and only for the top-level page, so a tool's frame cannot ask for the camera, microphone, location, USB or the clipboard.

**2. Packs are validated.** An import is parsed, size-limited, normalised and checked (ids, references, item shapes, each tool's configuration) before anything is written. Unknown fields are dropped. Lessons are Markdown rendered without raw HTML; diagrams are drawn with mermaid at its strictest setting. `sql` items from a pack are never executed.

**3. Custom tools run in a sealed frame.** The frame is an `<iframe sandbox="allow-scripts">`: scripts only, no same-origin, forms, popups, downloads or top navigation, so the tool has an opaque origin and cannot reach `window.study`, the app's DOM, cookies, local storage or IndexedDB. The document inside has its own policy, `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:`, so it cannot load or send anything over the network (fetch, XHR, WebSocket, images, fonts and `import()` all fail). It talks to the app by one channel, `postMessage`, and the app accepts only a short list of exact message shapes and ignores everything else, including messages that do not come from that frame. A static scan at save and import time rejects the obvious tricks (network calls, `eval`, `<script src>`, `<link>`, frames, `parent.`/`top.` access) as an early warning; **the scan is not the boundary, the sandbox and the policy are.** The tool's saved state is capped at 50 KB and its report at 20,000 characters.

**4. Code exercises run in a worker.** Python runs in Pyodide (a Python built for the browser, shipped inside the app, about 13 MB, no network needed) in a Web Worker; JavaScript runs in a fresh Worker per test. A worker has no DOM and no `window.study`. The JavaScript worker also replaces `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`, nested workers, `indexedDB` and `postMessage` with stubs before the learner's code runs. A runaway program is stopped after the time limit (5 seconds by default) by terminating the worker. Results carry a random per-run token, so code that pretends to be the test harness is ignored. **The learner's code and a tool never run in the main process.** The main process only receives a list of "test name, passed or not" and recomputes the score from the item's own test list.

**5. The main process never runs pack content.** There is no `eval`, `vm` or dynamic code in it. It starts exactly one kind of child process: the AI program you configured (`claude` or `codex`, with arguments the app builds, never with text from a pack in the command line).

## What a malicious pack could and could not do

| It could | It could not |
|---|---|
| Contain wrong or misleading lessons, wrong answers, links to bad sites (opened in your browser only when you click) | Open a link silently, or any link that is not `http(s)` |
| Include a tool that looks like a quiz and awards a score it likes | Read your other packs, notes, photos, progress or settings |
| Include a tool or exercise that loops forever or allocates memory, slowing the window | Run anything outside the sandbox, or keep running after you leave the item |
| Include code exercises whose **test code runs in your worker** and may print or compute things | Reach the network, your files or the app from that worker |
| Try to talk the AI engine into revealing or scoring something (text inside a pack that gets sent to the engine when you grade an answer) | Make the engine act: the engine is only asked to return scores and text, with no tools |
| Fill the library with a very large pack | Write outside the app's data folder (pack ids are slugs; paths are built, never taken from the file) |

A badly behaved **AI-written tool** is the same case: the tool is checked when it is written (static scan, then a live check that loads it in a hidden sealed frame and rejects a tool that errors, never reports ready or has no controls), then it runs in the same sealed frame as any other. You can open a tool at any time (**Tools**, then the tool's badge) to read its source, report a problem so the AI rewrites it, go back to the previous version, or remove it. AI-written tools are labelled **AI-built** and say whether the live check passed.

## Before you import a pack from someone you do not know

The app asks. When a pack contains custom tools or code exercises, the import dialog says: *"This pack contains N custom tools and M code exercises"*, explains that tools and code run in a sandbox and that **a pack's code exercises run the test code written by the pack's author**, and offers **Import it** or **Cancel** (Cancel is the default). Cancel writes nothing.

In short:

- Import packs from people or places you trust, the way you would open a document from them.
- A pack with only lessons, cards and questions has nothing in it that runs.
- If you do import one with tools: open the tool's badge and read what it says it does; remove tools you do not want. Nothing runs until you open an item that uses it.
- Do not paste secrets (keys, passwords) into any tool or answer box. They are not a place for secrets, and an answer box is sent to your AI engine when you ask for grading.

## Known limits

- A tool or exercise can use a lot of processor time. Code exercises are stopped after their time limit; a custom tool in a frame has no limit but it only runs while its item is open, and the window stayed responsive in the test (see below). Leaving the item stops it.
- Photos for the practice log are sent to your AI engine when you choose "Ask the AI to assess" and the engine can see images. They are shrunk to 1600 pixels and stripped of camera data (EXIF) first.
- The sealed frame depends on Chromium's sandbox behaving as documented. It has been verified in Electron 33 and a current Chrome. Keep Electron updated.
- Pack Studio fetches pages with the same address filter in every redirect, but a page you ask it to read is still text a model will see: treat AI output built from a hostile page like AI output built from any source.
- The installer is not signed, so Windows SmartScreen warns on first run.
- Nothing here protects against someone who already controls your computer.

## How this was checked

| Check | Where | Result |
|---|---|---|
| A hostile document cannot reach `parent.study`, the parent DOM, `window.top`, storage, cookies, IndexedDB, `eval`, `window.open`, `fetch`, XHR, WebSocket, images, `import()`; forged and malformed messages are ignored; the SDK changes none of this | `scripts/verify-sealed-frame.cjs` (real Chrome, web preview) | all pass |
| The same probes, plus Node globals (`require`, `process`), notification and location permission requests, inside the real Electron app under the real app policy | `scripts/smoke-electron.cjs` step "a hostile document is contained in the real app" | all blocked |
| A tool that loops forever does not freeze the app window | `scripts/smoke-electron.cjs` | window answers while the tool spins |
| No http(s), ws(s) or ftp request leaves the app during the whole tour (Python run, tools, Studio with the fake engine) | `scripts/smoke-electron.cjs` blocks and records them at the session level | none recorded |
| JavaScript and Python workers: network and bridge unreachable, infinite loops killed, state restored | `scripts/verify-code.cjs`, `scripts/smoke-code-electron.cjs` | all pass |
| Pack import: bad ids, oversized pieces, unsafe tools, old formats | `test/study-*.test.ts`, `test/instruments-*.test.ts`, `test/custom-tools.test.ts`, `test/pack-compat.test.ts` | pass |
| `openExternal` only for http(s); permissions; import warning | `test/study-e2e.test.ts`, `test/permissions.test.ts`, `test/import-risk.test.ts` | pass |
| The app's Content-Security-Policy and window settings are the same as before phase 4 | `git diff` of `src/renderer/index.html` and the `BrowserWindow` options | unchanged |

To re-run: `npm run build:web`, serve `out/web` (`python3 -m http.server 5301 --directory out/web`), `node scripts/verify-sealed-frame.cjs`; `npx electron-vite build`, `xvfb-run -a node scripts/smoke-electron.cjs`. Both need `npm i --no-save playwright-core`.

## Reporting a problem

This is a personal project. If you find a way out of the sandbox, the most useful report is the smallest pack file that shows it.

## The ChatGPT engine (Codex CLI)

What is sent: the same text any engine gets (the grading or generation prompt, with learner and fetched text wrapped as data), piped to `codex exec` on stdin, never on the command line. The CLI sends it to OpenAI under your ChatGPT account.

How it is contained: every call runs `codex exec --json --ephemeral -s read-only -c approval_policy="never" -c web_search="disabled" --disable shell_tool --ignore-user-config --ignore-rules` in a fresh empty temporary folder that is deleted afterwards. The model gets no shell, no web search and a read-only sandbox, and nothing is saved as a session. The app never reads `~/.codex/auth.json` and never stores or logs ChatGPT credentials. `test/engine-codex.test.ts` pins these arguments. Limit: the CLI itself is OpenAI's program; if a future version changes what these flags do, the sandbox is the second layer (an unknown flag makes the CLI refuse to run rather than run unprotected).
