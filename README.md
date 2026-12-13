# SQL Server Guide

A local-first, AI-tutored **T-SQL / SQL Server trainer**: a desktop study tool for practising intermediate-to-expert SQL
against a realistic ERP dataset, with a real query editor, graded exercises, support-engineer scenarios and visual explainers.

Sibling project to `takshashila-pgp-guide` (same Electron + electron-vite + React + TypeScript stack).

| Learn: lessons with runnable examples and diagrams | Playground: editor and result grid |
|---|---|
| ![Learn tab showing the LEFT JOIN lesson and its diagram](docs/screenshots/learn.png) | ![Playground tab with a query result](docs/screenshots/playground.png) |
| **Scenarios: support tickets to resolve with a query** | **Reference: schema diagram and cheat sheet** |
| ![Scenarios tab with a ticket open](docs/screenshots/scenarios.png) | ![Reference tab showing the practice schema](docs/screenshots/reference.png) |

## Quick start

Requires Node.js LTS (20 or 22).

```
npm install
npm run dev
```

The app starts on an embedded Postgres engine (PGlite), so nothing else needs installing. To practise real T-SQL, open
**Settings** and connect a SQL Server (Express or LocalDB); the app creates the `SqlGuide` database and seeds it.
Full Windows setup, the live T-SQL verification command and installer steps are in [`HANDOVER.md`](HANDOVER.md).

## Connecting SQL Server (Windows)

The default route is a SQL login over TCP, which needs no native driver:

1. Install SQL Server 2022 Express: `winget install Microsoft.SQLServer.2022.Express`.
2. Enable mixed-mode authentication and TCP/IP on a fixed port (1433), then restart the `SQL Server (SQLEXPRESS)` service.
3. Create a SQL login with the `dbcreator` server role (so the app can create its database) and
   `VIEW SERVER STATE` (used by the blocking and isolation lessons).
4. In the app: **Settings > Connect to SQL Server**, server `localhost`, port `1433`, database `SqlGuide`, **SQL login**,
   then the user and password. The password is never stored, so it is entered on each launch.

With a fixed port use plain `localhost`; `localhost\SQLEXPRESS` only resolves when the SQL Server Browser service is running.
Windows authentication and LocalDB need the optional `msnodesqlv8` driver and are untested (see `HANDOVER.md` section 3c).

## Verifying the T-SQL content

`npm run test:mssql` runs every exercise and scenario solution and every lesson example on a real SQL Server and compares
the results with the embedded engine. It reads `SSG_MSSQL_SERVER`, `SSG_MSSQL_PORT`, `SSG_MSSQL_USER` and
`SSG_MSSQL_PASSWORD` from the environment and resets a separate `SqlGuideVerify` database. Keep those values in a local
`.env.local` (gitignored) and load them into the shell first:

```powershell
Get-Content .env.local | ForEach-Object { $k,$v = $_ -split '=',2; Set-Item "env:$k" $v }; npm run test:mssql
```

## Windows installer

```
npm run build:win    # dist-installers\SQL-Server-Guide-<version>-win-x64.exe
```

The installer is unsigned, so Windows SmartScreen asks for confirmation (More info > Run anyway), and it uses the default
Electron icon until `build/icon.ico` is added.

## Status

Checked on Windows 11 with SQL Server 2022 Express: the app launches and all six tabs work on both engines, the unit tests
pass (510), the live SQL Server check passes (230 of 230), the Claude Code tutor engine answers, and the packaged build
starts and connects. Not yet checked: running the installer end to end, Windows authentication / LocalDB, the API-key and
Ollama tutor engines, and the macOS build.

## Features

- **Learn**: 50 lessons in 10 modules (foundations, joins, aggregation, CTEs, window functions, safe data changes,
  SQL Server specifics, performance, a support-engineer playbook) with runnable examples and T-SQL variants.
- **Playground**: CodeMirror editor, result grid, CSV copy, saved queries, switch between PGlite and real SQL Server.
- **Exercises**: 60 graded exercises (result-set comparison, hints, explanations).
- **Scenarios**: 16 support tickets that target deliberately planted data anomalies (orphans, duplicates, failed syncs, invoice mismatches).
- **Reference**: T-SQL vs Postgres cheat sheet and diagrams (schema, joins, logical query order, window frames).
- **AI tutor**: Claude Code CLI (your subscription), an Anthropic API key, or local Ollama.
- Light/dark theme, local progress tracking, everything stored on your machine.
- Collapse the main sidebar to give lessons and exercises the full window width.

## Development

```
npm run typecheck    # strict TypeScript, node + web projects
npm test             # vitest: schema, grader, store, content checks (live SQL Server tests skip without env vars)
npx electron-vite build
```

Project conventions and architecture: [`CLAUDE.md`](CLAUDE.md).

## Licence

MIT, see the existing [`LICENSE`](LICENSE) file.
