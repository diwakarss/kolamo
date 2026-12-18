# Kolamo

A local-first desktop study app. Everything you want to learn is a **pack**: lessons to read, a reference sheet, and practice items that are graded. A pack can also carry its own **tools**: a drawing board for dot-grid patterns, a code editor that runs Python and JavaScript offline, a recipe with a scaler and timers, a photo practice log, a number box with tolerance, or a small tool an AI wrote for that pack alone. You can write packs by hand, import one someone shared, or describe what you want to learn and let **Pack Studio** draft one with an AI engine (tools included). Then you learn, practise, review on a spaced schedule and rehearse with mock interviews.

Kolamo takes its name from the kolam, the dot-and-line pattern drawn at South Indian doorsteps: the logo and the progress lines are built from the same dots. The app was called Payirchi before. The name lives in one constant (`APP_NAME` in `src/shared/pack.ts`).

The on-disk data folder is still called `sql-server-guide`: the app began as a T-SQL trainer and that trainer is now the built-in **SQL Server for support engineers** pack. See "Your data" below before renaming anything.

![The Library: continue the last lesson, then one line per pack](docs/screenshots/library.png)

| | |
|---|---|
| ![A lesson with an interactive join diagram](docs/screenshots/learn.png) **Learn**: lessons with diagrams you can try | ![A checked SQL answer](docs/screenshots/practise.png) **Practise**: answers checked, with the reason |
| ![Tracing a pattern on a dot grid](docs/screenshots/drawing.png) **Tools**: here, drawing on a grid | ![A pack overview](docs/screenshots/overview.png) **Overview**: one dot per lesson, a line woven round the ones you have read |

There is a [light theme](docs/screenshots/reference-light.png) too.

## What it does

The app reopens every pack and tab where you left it: the lesson and line, the filters, a half-finished set, an answer you had not submitted.

- **Library**: the lesson to continue, your packs, what is due for review, today's study time and streak.
- **Learn**: lessons with key points, Markdown, mermaid diagrams and per-lesson sources. AI-written lessons are marked *Unverified* until you tick "I've checked this".
- **Practise**: flash cards (self-graded), multiple choice (auto), put-the-steps-in-order (auto), explain and diagnose (graded against a rubric by your AI engine, or by you without one), SQL (run against a real database and compared with the expected rows), and **tools** (below).
- **Review**: spaced repetition (an SM-2 style schedule) over everything you have answered.
- **Interview**: a mock interviewer (recruiter, technical, hiring manager) asks explain and diagnose questions one at a time with a soft timer, may ask a follow-up, then writes a report with gaps and items to drill.
- **Reference**: a searchable, printable cheat sheet per pack.
- **Tabs per pack**: a pack only shows the tabs it has something for, and can add pages of its own (recipes, a timeline, a checklist).
- **Notes and stories**: private notes and STAR-style stories per pack. They never leave your computer and are never included in an export.
- **SQL sandbox** (SQL packs only): CodeMirror editor, result grid, saved queries, an embedded PostgreSQL (PGlite) so nothing needs installing, and optionally your own SQL Server.
- **Tutor**: ask about the lesson or item you have open. It will not hand you graded answers.
- **Pack editor**: edit details, modules, lessons, items and the reference sheet of any pack you own. Built-in packs are read-only; duplicate one to get an editable copy.
- **Import and export** a pack as one `.studypack.json` file ([format](docs/PACK-FORMAT.md)).

## Tools

A pack lists the tools it uses; the learner meets them as practice items and inside lessons.

| Tool | What you do | Checked by |
|---|---|---|
| Number box | Work out a quantity | tolerance, with the working shown |
| Drawing on a grid | Trace, reproduce or complete a pattern on a dot grid; watch strokes played back in a lesson | how much of the pattern you drew and how much of your drawing is on it (the lower of the two is the score; the pass mark is 90% joining dots, 80% with midpoints, 75% free pen) |
| Code exercise | Write Python or JavaScript, run it against tests, offline | the tests; it passes only when every test passes |
| Step-by-step procedure | Scale a recipe, tick steps, run timers that survive closing the app | completion, plus your own self-check |
| Practice log | Photograph what you made and note it; see a timeline | your own assessment, or the AI engine looking at the photo |
| Custom tool | Anything a pack's author or an AI wrote for that pack (a fretboard, a clock face, a sorting task) | the tool itself, or the AI engine, or you |

**AI-built tools are sealed.** A custom tool is one small web page that runs in a sealed frame: no network, no files, no access to the app or your other packs. Pack Studio writes it, checks it (a safety scan, then it loads the tool in a hidden frame and exercises it), repairs it once if it fails, and falls back to ordinary questions if it cannot. You can always open a tool's badge to read its source, report a problem so the AI rewrites it, go back to the previous version, or remove it. See [`docs/SECURITY.md`](docs/SECURITY.md) and [`docs/CUSTOM-TOOLS.md`](docs/CUSTOM-TOOLS.md).

## Built-in packs

| Pack | Size | Shows |
|---|---|---|
| *SQL Server for support engineers* | 50 lessons, 76 graded SQL items, a T-SQL versus PostgreSQL cheat sheet | the SQL sandbox |
| *Supporting AI and developer tools* | 9 modules, 36 lessons, 206 items | explain and diagnose questions, mock interviews, number items |
| *Kolam: first patterns* | 8 lessons, 30 items | drawing on a grid, stroke playback, a practice log |
| *Python: first steps* | 9 lessons, 27 items | code exercises, runnable examples in lessons |
| *Bread basics* | 9 lessons, 31 items | number items, a procedure with timers, a photo practice log |

The last three are small starters, not courses, and say so. Their lessons are marked unverified until you check them.

## How packs work

A pack is a folder (`pack.json`, `lessons.json`, `items.json`, `cheatsheet.json`) under the app's data folder, or a single exported file. Lessons belong to modules; items belong to modules and optionally point at the lesson that teaches them. Progress is stored separately per pack, so deleting or re-importing a pack never touches your notes, and exporting never leaks them. The full format, with examples and the validation rules, is in [`docs/PACK-FORMAT.md`](docs/PACK-FORMAT.md).

## How Pack Studio works, and what it costs

1. **Brief**: topic, goal (interview, skill, exam, general), what you already know, depth (quick, standard, deep), optional pasted material (a job posting, a syllabus, your notes) and a few web pages. The app fetches the pages itself and shows which could be read.
2. **Outline**: one AI call drafts modules, lessons and how many items of each type to write. You edit it freely before anything is written.
3. **Generate**: the app writes the pack module by module, in the background. Lessons are written 4 per call, items 15 per call, plus one call per module for the reference sheet. Every fragment is validated; a bad reply gets one repair attempt, and a module that still fails is skipped and reported rather than sinking the pack.
4. **Review**: you see what was created, what was dropped, and which lessons are unverified.

**Time.** Each AI call takes roughly 40 to 90 seconds through the Claude Code CLI. The number of calls is `1 + sum over modules of (ceil(lessons/4) + ceil(items/15) + 1)`. The outline step shows that estimate for your outline before you press the button. As a guide, a quick pack (about 3 modules, 8 lessons, 40 items) is around 10 calls, so 7 to 15 minutes; a standard pack (6 modules, 24 lessons, 150 items) around 25 calls, 17 to 38 minutes; a deep one (10 modules, 45 lessons, 300 items) around 51 calls, 34 to 77 minutes. The jobs tray shows live progress, you can keep using the app meanwhile, and you can cancel (work already written is kept). With an API key or a local model the per-call time differs; the structure does not.

**Honesty.** Generated lessons are not checked by anyone. Sources are limited to pages the app actually fetched or links already in the pack, each is checked for reachability, and every AI-written lesson starts *Unverified*. Read the cited page before you rely on a fact.

You can also extend an existing pack (new module, more items of one type, rewrite one lesson, re-check source links) from **Extend with AI**.

## AI engines and privacy

Everything except grading open answers, the tutor, interviews and Pack Studio works with no AI engine. To use those, connect one in **Settings**:

- **Claude Code CLI** (your Claude subscription): install Claude Code and sign in once; the app runs `claude -p`.
- **ChatGPT subscription (Codex CLI)**: install OpenAI's Codex CLI (`npm install -g @openai/codex`), run `codex login` and choose *Sign in with ChatGPT*. The app runs `codex exec` read-only in an empty temporary folder with its shell tool switched off, so the model cannot read or change your files or run commands. Settings shows *not installed*, *not signed in* or *ready*.
- **Anthropic API key**: stored encrypted with the operating system's keychain (Electron `safeStorage`).
- **Ollama**: a local model on `127.0.0.1:11434`; nothing leaves the machine.

Privacy: progress, notes, stories, interview history, practice photos, the practice log and packs are files in the app's data folder on your computer (photos and the log are kept apart from packs and are never exported). The app makes no network requests of its own except (a) to the AI engine you chose, with the text it needs to grade or generate, and (b) to fetch web pages you list in Pack Studio or ask it to re-check. There is no account, telemetry or sync. "Open data folder" in Settings reveals the files.

## Your data

Data lives in `%APPDATA%\sql-server-guide` on Windows (`~/Library/Application Support/sql-server-guide` on macOS, `~/.config/sql-server-guide` on Linux). The folder name is pinned in code (`src/main/userData.ts`) so that renaming the product can never silently orphan an existing learner's progress. Details and the migration a future rename would need are in [`HANDOVER.md`](HANDOVER.md).

## Run and build

Requires Node.js LTS (20 or 22).

```
npm install
npm run dev          # Electron with hot reload
npm run dev:web      # the renderer in a normal browser, backed by an in-memory mock (no Electron, no AI)
npm run build:web    # static build of that browser preview into out/web
npm run typecheck    # strict TypeScript, node and web projects
npm test             # vitest (live SQL Server tests skip without env vars)
npx electron-vite build
npm run build:win    # NSIS installer into dist-installers/   (build:mac for an arm64 dmg)
```

`dev:web` serves the same screens as the app using `src/renderer/src/mock`. Query flags: `?empty` (no packs), `?onboard` (first run), `?noai` (no AI engine).

Headless checks used during development (not part of `npm test`; they need `npm i --no-save playwright-core`):

- `scripts/smoke-electron.cjs`: drives the real Electron app under `xvfb-run` through the whole product (every built-in pack, every tool, Pack Studio with a generated tool, import and export, a mock interview, performance figures) with a scripted fake AI engine (`STUDY_FAKE_LLM=1`, test-only), with the network blocked and every attempt recorded.
- `scripts/smoke-code-electron.cjs`, `scripts/verify-code.cjs`, `scripts/verify-sealed-frame.cjs`: the code workers and the sealed frame, in the app and in a real browser.
- `scripts/screenshots-readme.cjs`: the pictures above, from the real app with a throwaway profile.
- `scripts/verify-left-off.cjs`: every screen comes back as it was left, also after a restart.
- `scripts/screenshots-all.cjs`: every screen and state of the browser preview, light and dark.
- `node scripts/measure-canvas-scores.mjs`: re-measures drawing scores with simulated hands.

## Repository map

- `src/shared/pack.ts`: the pack data model and `StudyApi`, the contract between main and renderer (channel `study:<method>`). `src/shared/ipc.ts` is the older SQL sandbox contract (`window.ssg`).
- `src/main/study/`: pack store, validation, progress and scheduling, grading, interviews, tutor, IPC. `src/main/studio/`: Pack Studio (prompts, generator, jobs, page fetching). `src/main/engine/`: AI adapters. `src/main/db/`: PGlite and SQL Server.
- `src/renderer/src/`: `pages/` (Library, Settings, `pack/*` tabs, `studio/*`), `components/`, `ui/` (the small design kit), `lib/`, `mock/`.
- `resources/packs/`: built-in pack files shipped with the app. `content-build/` is the editable source of the AI pack and is **not** shipped; `node scripts/merge-content.mjs` rebuilds `resources/packs/ai-devtools-support/` from it.
- `src/main/instruments/`, `src/renderer/src/instruments/`, `src/shared/instruments.ts`: the tools framework (one folder per tool); `src/main/studio/customInstrument.ts` writes custom tools.
- `docs/`: `PRODUCT.md` (spec), `PACK-FORMAT.md`, `INSTRUMENTS.md` and `ADDING-AN-INSTRUMENT.md` (tools), `CUSTOM-TOOLS.md` (the widget SDK), `SECURITY.md` (what a pack or tool can and cannot do), `INTERNAL.md` and `CONTRACTS.md` (module contracts). `CLAUDE.md`: guide for working in the code. `HANDOVER.md`: how to run, build and what is unverified. `CHANGELOG.md`: phases 1 to 4.

## Licence

MIT, see [`LICENSE`](LICENSE).
