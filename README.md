# Payirchi

A local-first desktop study app. Everything you want to learn is a **pack**: lessons to read, a reference sheet, and practice items that are graded. You can write packs by hand, import one someone shared, or describe what you want to learn and let **Pack Studio** draft one with an AI engine. Then you learn, practise, review on a spaced schedule and rehearse with mock interviews.

"Payirchi" is Tamil for practice or training. The name lives in one constant (`APP_NAME` in `src/shared/pack.ts`).

The repository and the on-disk data folder are still called `sql-server-guide`: the app began as a T-SQL trainer and that trainer is now the built-in **SQL Server for support engineers** pack. See "Your data" below before renaming anything.

## What it does

- **Library**: your packs, today's streak and study time, what is due for review.
- **Learn**: lessons with key points, Markdown, mermaid diagrams and per-lesson sources. AI-written lessons are marked *Unverified* until you tick "I've checked this".
- **Practise**: six item types. Flash cards (self-graded), multiple choice (auto), put-the-steps-in-order (auto), explain and diagnose (graded against a rubric by your AI engine, or by you without one), and SQL (run against a real database and compared with the expected rows).
- **Review**: spaced repetition (an SM-2 style schedule) over everything you have answered.
- **Interview**: a mock interviewer (recruiter, technical, hiring manager) asks explain and diagnose questions one at a time with a soft timer, may ask a follow-up, then writes a report with gaps and items to drill.
- **Reference**: a searchable, printable cheat sheet per pack.
- **Notes and stories**: private notes and STAR-style stories per pack. They never leave your computer and are never included in an export.
- **SQL sandbox** (SQL packs only): CodeMirror editor, result grid, saved queries, an embedded PostgreSQL (PGlite) so nothing needs installing, and optionally your own SQL Server.
- **Tutor**: ask about the lesson or item you have open. It will not hand you graded answers.
- **Pack editor**: edit details, modules, lessons, items and the reference sheet of any pack you own. Built-in packs are read-only; duplicate one to get an editable copy.
- **Import and export** a pack as one `.studypack.json` file ([format](docs/PACK-FORMAT.md)).

Two packs ship with the app: *SQL Server for support engineers* (50 lessons, 76 graded SQL items, a T-SQL versus PostgreSQL cheat sheet) and *Supporting AI and developer tools* (9 modules, 36 lessons, 206 items).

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
- **Anthropic API key**: stored encrypted with the operating system's keychain (Electron `safeStorage`).
- **Ollama**: a local model on `127.0.0.1:11434`; nothing leaves the machine.

Privacy: progress, notes, stories, interview history and packs are plain JSON files in the app's data folder on your computer. The app makes no network requests of its own except (a) to the AI engine you chose, with the text it needs to grade or generate, and (b) to fetch web pages you list in Pack Studio or ask it to re-check. There is no account, telemetry or sync. "Open data folder" in Settings reveals the files.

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

Headless checks used during development (not part of `npm test`): `scripts/smoke-electron.cjs` drives the real Electron app under `xvfb-run` with a scripted fake AI engine (`STUDY_FAKE_LLM=1`, test-only), and `scripts/screenshots.cjs` captures every screen of the browser preview in light and dark. Both need `npm i --no-save playwright-core`.

## Repository map

- `src/shared/pack.ts`: the pack data model and `StudyApi`, the contract between main and renderer (channel `study:<method>`). `src/shared/ipc.ts` is the older SQL sandbox contract (`window.ssg`).
- `src/main/study/`: pack store, validation, progress and scheduling, grading, interviews, tutor, IPC. `src/main/studio/`: Pack Studio (prompts, generator, jobs, page fetching). `src/main/engine/`: AI adapters. `src/main/db/`: PGlite and SQL Server.
- `src/renderer/src/`: `pages/` (Library, Settings, `pack/*` tabs, `studio/*`), `components/`, `ui/` (the small design kit), `lib/`, `mock/`.
- `resources/packs/`: built-in pack files shipped with the app. `content-build/` is the editable source of the AI pack and is **not** shipped; `node scripts/merge-content.mjs` rebuilds `resources/packs/ai-devtools-support/` from it.
- `docs/`: `PRODUCT.md` (spec), `INTERNAL.md` and `CONTRACTS.md` (module contracts), `PACK-FORMAT.md`. `CLAUDE.md`: guide for working in the code. `HANDOVER.md`: how to run, build and what is unverified.

## Licence

MIT, see [`LICENSE`](LICENSE).
