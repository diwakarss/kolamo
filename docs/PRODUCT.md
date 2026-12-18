# Kolamo: product specification

The name **Kolamo** comes from the kolam, a dot-and-line pattern (earlier working name: Payirchi). One constant, `APP_NAME` in `src/shared/pack.ts`, renames it.

## What it is

A local-first desktop study app. Everything you want to learn is a **pack**: lessons, a reference sheet, and practice items that are graded. You create a pack inside the app by describing what you want to learn (or pasting a job posting, a syllabus or your notes); the app's AI engine drafts an outline, you edit it, and it writes the pack. Packs can be extended, edited by hand, exported and shared.

It grew out of SQL Server Guide. That content is now the first built-in pack, and its query sandbox is a capability a pack can ask for.

## Who it is for and the promise

Someone preparing for a specific event (an interview, an assessment, a new job) or learning a technology properly. The promise: **in a week of daily use you can explain the subject aloud, diagnose its typical problems, and you know which parts you are still weak on.**

## Principles (these decide design questions)

1. **Doing over reading.** Every lesson leads to practice. The home screen opens on what to do next, not on a list of content.
2. **Honest about what it knows.** AI-written lessons are marked unverified until checked. Every lesson shows its sources. A lesson with no source says so.
3. **Works without AI.** Built-in packs, manual authoring, flash cards, multiple choice, sequences and self-graded open answers all work offline with no engine. AI adds grading, tutoring, mock interviews and pack generation.
4. **The learner's material is private.** Personal notes and stories live outside the pack and are never exported.
5. **The app is the authoring tool.** No terminal, no code, no separate builder. Creating, extending and correcting a pack are in-app actions.
6. **Calm, dense, keyboard-friendly.** A tool you sit in for an hour. No gamification beyond a streak and a readiness figure.

## Information architecture

```
Library (home)
 ├─ Continue: the last lesson or item, "Review N due"; packs as rows; minutes today, streak, 30 days
 ├─ Pack cards (accent colour, icon, readiness ring, due count)
 ├─ New pack  → Pack Studio wizard
 └─ Import

Pack (the tab bar is per pack: a tab shows only when the pack has something for it, `manifest.tabs` can reorder, rename or hide tabs, see src/shared/tabs.ts)
 ├─ Overview   readiness by module, what to do next, sources health, recent activity, pack actions
 ├─ Learn      module list → lesson reader (key points, sources, verified toggle, "practise this lesson")
 ├─ Practise   item board: filter by module / type / status / difficulty; open an item to answer it
 ├─ Review     spaced-review session over due items (and unseen items when nothing is due)
 ├─ Interview  mock interview: configure → one question at a time, soft timer → report and history
 ├─ Reference  searchable cheat sheet
 ├─ Pages      the pack's own pages (recipes, a timeline, a checklist), one tab each, route #/pack/<id>/page/<pageId>
 ├─ Notes      private notes + "my stories" (situation / action / result)
 ├─ Sandbox    only when the pack has the "sql" capability (existing Playground)
 └─ Edit       pack editor: manifest, modules, lessons, items, cheat sheet (not for built-in packs)

Pack Studio (create / extend)
 1. Brief      topic, goal, pasted material, URLs, current level, depth, deadline, emphasis
 2. Outline    AI draft → editable tree (rename, reorder, add, delete, item counts)
 3. Generate   background job, per-module progress, cancellable, survives navigation
 4. Review     validation issues, unverified count, open the pack

Settings      AI engines, theme, daily goal, data folder, legacy DB connection, about
Tutor panel   collapsible right panel on every pack screen, aware of the open lesson or item
Jobs tray     bottom-left indicator for running Studio jobs, click for details
```

## Item types

| Type | Learner does | Graded by |
|---|---|---|
| recall | Reveals the answer, rates again / hard / good / easy | self |
| mcq | Picks one or more choices | auto |
| sequence | Orders shuffled steps | auto |
| explain | Writes (or dictates) an answer to an open question | AI against a rubric; self-check against the rubric when no AI |
| diagnose | Reads a log, error, ticket, code or config and says what is wrong and what to ask for | AI against expected findings; self-check when no AI |
| sql | Writes a query, run against the sandbox | auto (result comparison) |
| instrument | Works with a tool the pack declares (a number box, code, a drawing grid, a procedure, a practice log, or a pack's own custom tool) | by the tool: computed, compared, or judged; see [INSTRUMENTS.md](INSTRUMENTS.md) |

Scores are 0..1. Pass is 0.7 or more. Every answer updates spaced-review scheduling (SM-2 style: ease from 2.5, floor 1.3; first intervals 1 and 3 days; a fail resets the interval and returns the item the same day).

Self-check for explain / diagnose without AI: show the model answer and the rubric as tick boxes; the score is the weighted share ticked.

## Readiness

`readiness = 0.3 × (lessons read ÷ lessons) + 0.7 × mastery`, where mastery is the mean best score over all items (unseen = 0). Shown per pack and per module. It is deliberately hard to move by reading alone.

## Mock interview

Configure persona (recruiter, technical, hiring manager), modules, question count, minutes per question, follow-ups on or off, weight toward weak areas. Questions come from explain and diagnose items. After each answer the engine grades it and, if follow-ups are on and the answer left a rubric point uncovered, asks one follow-up before moving on. The report gives an overall score, scores by module, strengths, gaps, and a list of items to drill. Sessions are saved. Without an AI engine the interview still runs, with self-check after each question and a report built from self-scores.

## Pack Studio generation pipeline (main process)

1. **Fetch sources.** For each URL in the brief: HTTP GET with a 15 s timeout and 2 MB cap, strip HTML to text, keep title and up to 20,000 characters. Failures are reported, not fatal.
2. **Outline.** One engine call with the brief and source excerpts → `PackOutline` JSON. Depth sets a guide for size, not a quota: quick ≈ 3 modules / 8 lessons / 40 items; standard ≈ 6 / 24 / 150; deep ≈ 10 / 45 / 300. The outline may carry `tabs`: the sections to write (`learn`, `practise`, `interview`, `reference`, in order, with optional names) and up to 6 pages of the pack's own (`{ "id": "page", "label", "summary" }`, which becomes `page:<slug>`). Review and Notes are never planned. With `tabs` present only those sections and pages are written and a pack may have no lessons, no practice or no reference sheet; without `tabs` the pipeline is the old one.
3. **Generate.** After the learner approves the outline, create the pack on disk immediately (manifest + empty modules) so it appears in the library as "generating". Then per module: one call for its lessons, one call for its items, one for its cheat-sheet entries. Each call returns JSON; parse leniently (strip code fences, find the outermost JSON); validate against the contract; on failure make one repair call with the validation errors; on second failure record the step as failed and continue with the next module.
4. **Ground and mark.** Lessons carry `sources` drawn only from the fetched URLs and from URLs the model is told it may cite (the brief's URLs). The prompt forbids inventing URLs. All generated lessons start `verified: false`. With outline tabs, the steps follow the plan (a lessons step only for modules that plan lessons, an items step only for modules that plan items, a reference step only when `reference` is listed) and each page is one more step, `Page: <title>`, after the modules; a failed page is a failed step and the job carries on. `manifest.tabs` is written from the outline (`tabsFromOutline`): a section the outline left out is stored as hidden.
5. **Validate.** Run the pack validator; show issues on the Review step.

Jobs run one at a time from a queue, publish progress on `study:job`, can be cancelled between calls, and their state survives a renderer reload (held in main; finished jobs are kept for the session).

Prompts live in `src/main/studio/prompts.ts`. They must: state the learner's level and goal; require concrete, checkable content; require rubrics that name specific points; forbid filler and invented facts or URLs; ask for realistic artifacts in diagnose items; and for `personal: true` explain items when the brief is interview prep ("tell me about a time ...").

## AI engines

Four engines, chosen in Settings; none is needed for the parts that work without AI. All AI calls go through `getLlm()` with the same timeouts.

| Engine | id | Needs |
|---|---|---|
| Claude Code CLI | `agent-cli:claude` | a Claude subscription, `claude` installed and signed in |
| ChatGPT subscription (Codex CLI) | `agent-cli:codex` | `npm install -g @openai/codex`, then `codex login` with *Sign in with ChatGPT* |
| Anthropic API | `api:anthropic` | an API key (encrypted with `safeStorage`) |
| Ollama | `local:ollama` | a local model on `127.0.0.1:11434` |

The Codex engine reports three states in Settings: *not installed* (with the install command), *installed but not signed in* (with `codex login`) and *ready*. Each call runs `codex exec` read-only with its shell tool off in an empty temporary folder (see `docs/SECURITY.md`). A sign-in that has expired mid-use is reported as such when a call fails, because `codex login status` can still say "logged in". It cannot read photos yet, so the practice log asks the learner to assess by hand. The adapter also accepts an abort signal and a per-event callback; the registry does not pass them today.

## Storage (Electron `userData`)

```
packs/<packId>/pack.json        manifest
packs/<packId>/lessons.json     PackLesson[]
packs/<packId>/items.json       PackItem[]
packs/<packId>/cheatsheet.json  CheatEntry[]
packs/<packId>/pages.json       PackPage[]          (only when the pack has pages)
progress/<packId>.json          PackProgress
interviews/<packId>.json        InterviewSession[]
private/<packId>.json           PrivateNotes        (never exported)
stats.json                      DailyStats[] + dailyGoalMinutes
settings.json                   existing settings + AppSettings
```

Built-in packs ship in the app bundle (`resources/packs/<id>/` as the same four JSON files, or adapted from the legacy SQL corpus in code) and are read-only; "Duplicate" makes an editable copy. Writes are atomic (temp file + rename). Export is one `.studypack.json` file containing a `Pack`.

## Built-in packs

1. **sql-server** — adapted at load time from the existing corpus (`src/main/corpus/*`): lessons → `PackLesson` (with `sqlExamples`, `legacyDiagram`), exercises and scenarios → `SqlItem`, cheat sheet → `CheatEntry`. Capability `sql`. Nothing in the corpus files is rewritten.
2. **ai-devtools-support** — "Supporting AI and developer tools": support lifecycle; AI-assisted support workflows; RAG; inference and serving; LLM APIs; how software is built (compile, link, libraries, build systems); reading Python and C++ failures; profilers and performance; Intel's developer and AI software at overview level. Sourced from official documentation, every lesson with working source URLs.

## Design language

- Desktop, minimum 1100 × 700. Left rail navigation (64 px icons + labels on hover or expanded 220 px), content column max 860 px for reading, full width for boards.
- Typography: Inter everywhere, with the lesson body at 16 px / 1.65; JetBrains Mono for code only. System font fallbacks; no network font loading (bundle or fall back).
- Colour: neutral greys, one app accent (indigo), and each pack's own accent used only for its card, ring and headings. Light and dark themes via CSS variables on `:root[data-theme]`. Contrast AA.
- Components (in `src/renderer/src/ui/`): Button, IconButton, Card, Badge, Ring (progress), Bar, Tabs, SegmentedControl, Field/Input/Textarea/Select, Checkbox, Modal, Drawer, Toast, EmptyState, Skeleton, Tooltip, Kbd, Tag, Stepper, Tree (outline editor), CodeBlock, MarkdownView (with mermaid), SourceList.
- States: every screen has loading (skeleton), empty (what to do next), and error (what happened, how to recover) states. AI-dependent actions show an inline "Connect an AI engine" prompt instead of failing.
- Keyboard: `g l` library, `g r` review, `1-4` grade a recall card, `space` reveal, `ctrl+enter` submit an answer, `ctrl+k` command palette (packs, lessons, items, actions), `ctrl+/` toggle tutor.
- Motion: 120-180 ms ease-out on panels and progress only.

## Non-goals for this version

Accounts, sync, a pack marketplace, mobile, in-app code execution for languages other than SQL, voice input (leave a hook: the answer box accepts dictated text from the OS).

## Definition of done

`npm run typecheck` clean; `npm test` green including new suites (pack store, validator, SM-2 scheduling, grading with a fake engine, interview flow, studio pipeline with a fake engine, legacy adapter); `electron-vite build` succeeds; a browser preview mode (`npm run dev:web`, mock `window.study` / `window.ssg`) renders every screen for design review; README and HANDOVER updated.
