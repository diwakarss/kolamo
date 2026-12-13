# SQL Server Guide: project guide for Claude Code

## Purpose
Local-first desktop trainer for intermediate-to-expert T-SQL, aimed at a support engineer preparing for a technical
assessment. Practise against a realistic ERP-style dataset, either on a real SQL Server (via `mssql`) or on an embedded
Postgres (PGlite) stand-in that needs no install. Contents: 50 lessons in 10 modules, 60 graded exercises, 16 support
scenarios, a T-SQL vs Postgres cheat sheet, SVG diagrams and an AI tutor. Sibling of `takshashila-pgp-guide`
(same stack and patterns; do not copy its branding).

## Stack
Electron 33, electron-vite 2, React 18 + TypeScript (strict), CodeMirror 6 (`@uiw/react-codemirror`, `@codemirror/lang-sql`),
`mssql` 11 (tedious; optional native `msnodesqlv8` for Windows auth), `@electric-sql/pglite` 0.2.x, vitest 2.
Package is `"type": "module"`; the preload is emitted as CommonJS (`out/preload/index.cjs`) because sandboxed preloads must be CJS.

## Layout
- `src/shared/ipc.ts`: the main/renderer contract (types + `SsgApi`). Channel name is `ssg:<method>`.
- `src/main/index.ts`: window, IPC registration, startup (PGlite persisted in `userData/pgdata`).
- `src/main/db/`: `schema.ts` (DDL + seed rendered per dialect), `pglite.ts`, `mssql.ts`, `registry.ts` (active engine, `runQuery`, value normalisation).
- `src/main/corpus/`: `lessons.ts`, `exercises.ts`, `scenarios.ts`, `cheatsheet.ts` (all content is code, typed against ipc.ts).
- `src/main/services/`: `grader.ts`, `tutor.ts`, `store.ts` (JSON files in userData: settings, saved queries, progress).
- `src/main/engine/`: AI adapters (`agentCli.ts`, `apiAnthropic.ts`, `ollama.ts`), `registry.ts`, `resolve.ts`, `proc.ts`.
- `src/preload/index.ts`: builds `window.ssg`; `src/preload/index.d.ts` is the single `Window.ssg` declaration.
- `src/renderer/src/`: `App.tsx`, `tabs/` (Learn, Playground, Exercises, Scenarios, Reference, Settings), `components/`, `components/diagrams/`, `lib/`.
- `test/`: vitest (node env). `scripts/`, `build/`, `docs/CONTRACTS.md`, `HANDOVER.md`.

## Commands
```
npm install                # ELECTRON_SKIP_BINARY_DOWNLOAD=1 is fine for non-GUI work
npm run dev                # electron-vite dev (needs the Electron binary)
npm run typecheck          # tsc for node + web projects (strict, noUnused*)
npm test                   # vitest run (live SQL Server tests auto-skip)
npm run test:mssql         # live SQL Server check, needs SSG_MSSQL_* env vars (see HANDOVER.md)
npx electron-vite build    # production bundles into out/
npm run build:win | build:mac   # installers into dist-installers/
```

## Conventions
- TypeScript strict, no `any` shortcuts to silence driver typings; prefer fixing types.
- SQL identifiers are unquoted PascalCase everywhere (Postgres folds to lowercase; the grader compares column names case-insensitively).
- Every exercise/scenario has `solution.pglite` and `solution.mssql`; every lesson example has a portable `sql` and, when SQL Server differs, `tsql`.
- Dates: seed "today" is 2026-12-01 (hard-coded in content, not `GETDATE()`), so results are deterministic.
- Main-process modules do not import Electron at top level where avoidable (store.ts loads it lazily) so they stay testable in plain Node.
- No git operations from agents unless the user asks; commits are made by the human.

## Frozen-contract rule
`src/shared/ipc.ts` and `docs/CONTRACTS.md` are the contract between main, preload and renderer. Do not change them casually.
If you must extend `SsgApi`, change all four places in one commit: `ipc.ts`, the `register(...)` call in `src/main/index.ts`,
the `call(...)` entry in `src/preload/index.ts`, and the renderer caller. (`resetProgress` was added this way.) TypeScript
will fail the build if the preload or the handler map is missing a method.

## How grading works
`grade(exerciseId, sql)` in `src/main/services/grader.ts`: rejects anything that is not a single SELECT/WITH (no DML/DDL/INTO/EXEC,
no GO), runs the user's SQL and the canonical `solution[activeDialect]` on the active engine, then `compareResults`: same column
count (names not compared, only reported), same row count, rows matched as a multiset with numeric tolerance 0.005, order checked
only when `orderMatters`. `QueryResult` values are normalised in `registry.ts` (dates to ISO strings, bigint/decimal to numbers).

## How the AI engines work
`engine/registry.ts` lists three adapters. The user's chosen one (settings `activeAi`) is used and never silently replaced by a paid one;
if none is chosen the first available is used.
1. `agent-cli:claude`: spawns the `claude` CLI in print mode (`claude -p`), prompt on stdin, neutral cwd. Uses the user's Claude subscription. Binary resolved via Settings override, `SSG_CLAUDE_BIN`, PATH, then well-known dirs (GUI apps do not inherit shell PATH).
2. `api:anthropic`: `fetch` to the Messages API with a key stored encrypted via Electron `safeStorage` (falls back to `plain:` when no keyring). Model constant is `ANTHROPIC_MODEL` in `engine/apiAnthropic.ts`.
3. `local:ollama`: `http://127.0.0.1:11434`, model chosen from RAM unless `localModel` is set.
`services/tutor.ts` builds the system prompt (schema, dialect note, "do not reveal graded solutions") and attaches lesson/exercise/SQL/error context.

## What was and was not verified
Verified (Linux sandbox, no Electron binary, no SQL Server): `npm install`, `npm run typecheck`, `npm test` (PGlite content tests:
every lesson example, every exercise/scenario pglite solution runs; scenarios non-empty; schema anomalies hold; persistence reopen),
`npx electron-vite build`, static scan of all T-SQL strings for Postgres-only syntax.
NOT verified: launching the Electron app (UI never rendered), any real SQL Server execution (all `solution.mssql` and `tsql` examples are
unexecuted T-SQL), `msnodesqlv8`/Windows auth, the AI engines against real services, packaging with electron-builder, the Windows installer.
See `HANDOVER.md` for the ordered list and how to close each gap.

Update 2026-12-13 (Windows 11, SQL Server 2022 Express): now also verified are launching the app and all tabs on both engines,
the live SQL Server check (`npm run test:mssql`, 230 of 230), the Claude Code tutor engine, and `npm run build:win` plus a
start of the packaged build. Still not verified: running the installer itself, `msnodesqlv8`/Windows auth, the API-key and
Ollama engines, the macOS build. Local SQL Server credentials for the live test live in `.env.local` (gitignored).
