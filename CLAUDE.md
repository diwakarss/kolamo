# Kolamo: project guide for Claude Code

## Purpose
Local-first desktop study app. Everything you learn is a **pack** (modules, lessons, a reference sheet, graded practice items). Packs are built in, imported, written by hand in the editor, or drafted by an AI engine in **Pack Studio**. The learner reads, practises, reviews on a spaced schedule and rehearses with mock interviews. The product spec is `docs/PRODUCT.md`; the pack file format is `docs/PACK-FORMAT.md`.

The repository is `kolamo`; the `package.json` name, the installer `appId` and the data folder are still `sql-server-guide` because the app began as a T-SQL trainer. That trainer is now the built-in `sql-server` pack (it keeps the PGlite / SQL Server sandbox and the 76 graded SQL items). The display name is `APP_NAME` in `src/shared/pack.ts`. The app was called Payirchi before; the `payirchi.*` localStorage keys keep that prefix on purpose, because changing them would lose where the learner left off and their drafts.

## Stack
Electron 33, electron-vite 2, React 18 + TypeScript (strict), CodeMirror 6, `mssql` 11, `@electric-sql/pglite` 0.2.x, mermaid (lazy), react-markdown, vitest 2. `"type": "module"`; the preload is emitted as CommonJS (`out/preload/index.cjs`).

## Layout
- `src/shared/pack.ts`: **the contract**: pack data model, `StudyApi` (channel `study:<method>`, job events on `study:job`), `APP_NAME`. `src/shared/sequence.ts`: sequence scoring shared by grader, mock and UI. `src/shared/icons.ts`: allowed pack icon names. `src/shared/ipc.ts`: the older SQL sandbox contract (`window.ssg`, channel `ssg:<method>`).
- `src/main/index.ts`: window, IPC registration, startup. `src/main/userData.ts`: pins the data folder (see "User data" below).
- `src/main/study/`: `packStore.ts` (read/write/import/export), `validate.ts`, `progress.ts` (SM-2 scheduling, daily stats, legacy import), `grading.ts`, `interview.ts`, `tutor.ts`, `notes.ts`, `settings.ts`, `legacySqlPack.ts` (builds the `sql-server` pack from the old corpus), `llm.ts` (the single seam for every AI call, timeouts, test injection), `fakeLlm.ts` (test only), `ipc.ts` (every `StudyApi` method, TypeScript-enforced), `paths.ts`, `events.ts`.
- `src/main/studio/`: Pack Studio: `prompts.ts`, `generator.ts`, `jobs.ts` (one job at a time, cancellable), `fetchSources.ts` (SSRF-guarded fetching), `json.ts`.
- `src/main/engine/`: AI adapters (`agentCli.ts` Claude Code CLI, `apiAnthropic.ts`, `ollama.ts`) and `registry.ts`. `src/main/db/`, `services/grader.ts`, `corpus/`: the SQL sandbox and legacy content.
- `src/shared/tabs.ts`: which tabs a pack has (`allTabs`, `packTabs`, `hasTab`, `cleanTabs`, `tabsFromOutline`); the tab bar, palette, editor, Studio and validation all use it, nothing else decides. `src/shared/instruments.ts`, `src/shared/numeric.ts`: instrument config/submission types, `INSTRUMENT_INFO`, the custom-instrument static scan and sealed-frame message validation, numeric's pure code. `src/main/instruments/` (registry, judge, custom grading, one file per native instrument) and `src/renderer/src/instruments/` (registry, one folder per instrument, `custom/SealedFrame.tsx`): **the instrument framework**; to add an instrument follow `docs/ADDING-AN-INSTRUMENT.md` (spec: `docs/INSTRUMENTS.md`). `src/main/study/practice.ts`: practice photos, practice log, per-item scratch state. `src/main/study/rubric.ts`: rubric grading shared by open answers and instruments. `src/renderer/public/sandbox-frame.html`: the sealed frame's bootstrap.
- `src/renderer/src/`: `App.tsx` (shell, shortcuts), `pages/` (`Library`, `Settings`, `pack/*` tabs, `pack/edit/*`, `pack/learn/*`, `pack/practise/*`, `studio/*`), `components/` (items runners, tutor panel, palette, jobs tray), `ui/` (the design kit, see `ui/README.md`), `lib/` (router, study data hooks, tutor context, commands), `mock/` (in-memory `StudyApi` for `npm run dev:web`).
- `resources/packs/`: built-in packs shipped via `extraResources`. `content-build/`: editable sources of `ai-devtools-support`, NOT shipped (`electron-builder.yml` `files` does not include it); `node scripts/merge-content.mjs` rebuilds the shipped pack from it and `test/study-core-merged-pack.test.ts` validates the result.
- `test/`: vitest (node). `scripts/`: `merge-content.mjs`, `smoke-electron.cjs` (the consolidated real-app tour), `screenshots-all.cjs` (every screen of the web preview; runs the per-area `screenshots-*.cjs`), `verify-sealed-frame.cjs`, `verify-code.cjs`, `smoke-code-electron.cjs`, `measure-canvas-scores.mjs`, `build-kolam-pack.mjs`. Security: `docs/SECURITY.md`; `src/main/permissions.ts` and `src/main/study/importRisk.ts`.

## Commands
```
npm install
npm run dev            # Electron + hot reload
npm run dev:web        # browser preview with the mock (?empty ?onboard ?noai)
npm run build:web      # static preview into out/web
npm run typecheck      # node + web projects, strict
npm test               # vitest run
npx electron-vite build
npm run build:win | build:mac
```
Headless real-app checks (not in `npm test`; need `npm i --no-save playwright-core`, `xvfb-run` on Linux): `npx electron-vite build && xvfb-run -a node scripts/smoke-electron.cjs <shots-dir>` runs the real Electron app with `STUDY_FAKE_LLM=1` and a throwaway `SSG_USERDATA`.

## Conventions and rules that matter
- **Contract changes** touch all of: `src/shared/pack.ts`, `src/main/study/ipc.ts` (typed so a missing handler fails the build), `src/preload/index.ts`, `src/renderer/src/mock/study.ts`, `test/study-ipc.test.ts` (hand-written method list) and `docs/PRODUCT.md`/`docs/CONTRACTS.md`. `test/contract-parity.test.ts` fails if the mock, preload and real handlers disagree on the method set or on result shapes.
- **Every AI call goes through `getLlm()`** (`study/llm.ts`) with a timeout: 180 s for grading, interviews and tutor (`GRADE_TIMEOUT_MS`), 600 s for Pack Studio generation (`GENERATE_TIMEOUT_MS`). Tests inject a fake with `setLlmForTests`. Anything from a learner, a fetched page or pasted material is wrapped with `untrusted()` and treated as data.
- **Never record a grade that did not happen.** When AI grading fails, `answer()` returns an outcome with `error` set and does NOT record progress; the learner then self-scores and that is recorded.
- **Sequence answers**: `order[k]` is the original step index the learner placed at position `k`; `shownOrder` is informational. Documented on `AnswerPayload`; scoring in `src/shared/sequence.ts`.
- **Navigation**: hash router in `lib/router.ts`. `parseRoute` exposes `route.query`. `useNavigationGuard(when, message)` confirms before ANY in-app navigation or window close (the main process answers `will-prevent-unload` with a dialog; used by the pack editor for unsaved changes and by a live interview). Do not hand-roll click interception.
- **Where the learner left off** (`lib/place.ts`): links to a pack use `packPlace(id)`, tabs use `tabPlace(id, tab)`; `PackLayout` records the screen. New scrolling screens call `useScrollMemory`, new filters or view switches use `useStored`, unsent text uses `readDraft`/`writeDraft`. `scripts/verify-left-off.cjs` checks it in the real app.
- **Tutor**: `openTutor(prefill?)` / `closeTutor()` from `lib/tutorContext`; pages declare context with `useTutorContext`.
- **UI kit first**: use `PageHeader` for every page title, `Menu` for popovers, `Modal`/`Drawer`/`Tabs`/`EmptyState` etc. from `src/renderer/src/ui`. UI copy is sentence case, British spelling ("practise" as the verb, "practice" as the noun, "colour").
- **Layout that depends on available width** uses container queries (the tutor panel takes 372 px from the page), not only viewport media queries.
- Main-process modules avoid importing Electron at top level so they run in plain Node tests (`paths.ts`, `store.ts` and `packStore.ts` load it lazily).
- Built-in packs are read-only everywhere (`READONLY_MESSAGE`); lesson `verified` flags on them are a userData overlay.
- Dates in the SQL corpus are fixed (seed "today" is 2026-12-01) so results are deterministic.

## User data (do not move it)
`userData` is pinned to `<appData>/sql-server-guide` in `src/main/index.ts` via `src/main/userData.ts`, regardless of `package.json` name or `productName`. The learner's real progress (`progress.json`, `settings.json`, `pgdata/`) and the new data (`packs/`, `progress/`, `interviews/`, `private/`, `stats.json`) live there. `test/study-userdata.test.ts` guards this and the legacy progress import (`progress.ts` `migrateLegacy`: completed exercises and read lessons become sql-server pack progress the first time that pack's progress is loaded). A rename must migrate the folder first; see `HANDOVER.md`.

## Testing map
- `test/study-core-*.test.ts`: pack store, validation, progress, legacy adapter, merged AI pack. `test/study-ai-*.test.ts`: grading, interviews, tutor, generator, jobs, JSON extraction (these mock the store with in-memory fakes).
- `test/study-e2e.test.ts`: drives the REAL services through the same handlers `ipc.ts` registers; only the LLM, `fetch` and Electron dialogs are faked.
- `test/registries.test.ts` (every instrument wired on both sides, with a guide, mock and fake-engine support), `test/pack-compat.test.ts` (older exports import), `test/import-risk.test.ts`, `test/permissions.test.ts`, `test/instrument-*.test.ts`, `test/custom-tools.test.ts`.
- `test/contract-parity.test.ts`, `test/study-ipc.test.ts`, `test/study-userdata.test.ts`, `test/icons.test.ts`, `test/pack-format-doc.test.ts`.
- Legacy SQL: `test/content.test.ts`, `grader.test.ts`, `schema.test.ts`, `store.test.ts`, `pglite-persist.test.ts`; `mssql.live.test.ts` skips without `SSG_MSSQL_*`.

## How grading works
`answer(packId, itemId, payload)` in `study/grading.ts`: `instrument` items dispatch to the registered instrument's `grade()` (native) or to `instruments/custom.ts` (`custom:*`); a `GradeCore.error` means no score was produced, so the outcome is not recorded and the UI offers a self-check. recall (self grade), mcq (partial credit for multi-answer), sequence (longest in-order run), explain/diagnose (rubric verdicts by the AI, or the learner's `selfScore`), sql (legacy `services/grader.ts`: single SELECT/WITH only, result sets compared with numeric tolerance 0.005, order only when `orderMatters`). Pass mark is 0.7. Progress is recorded in `progress.ts` (`recordOutcome`).

## What was and was not verified
See `HANDOVER.md` section "What was verified here and what was not", and the dated Windows update at its top. Local SQL Server credentials for `npm run test:mssql` live in `.env.local` (gitignored).
