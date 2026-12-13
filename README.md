# SQL Server Guide

A local-first, AI-tutored **T-SQL / SQL Server trainer**: a desktop study tool for practising intermediate-to-expert SQL
against a realistic ERP dataset, with a real query editor, graded exercises, support-engineer scenarios and visual explainers.

Sibling project to `takshashila-pgp-guide` (same Electron + electron-vite + React + TypeScript stack).

> Screenshots: _placeholder, add after the first local run_ (`docs/screenshots/`).

## Quick start

Requires Node.js LTS (20 or 22).

```
npm install
npm run dev
```

The app starts on an embedded Postgres engine (PGlite), so nothing else needs installing. To practise real T-SQL, open
**Settings** and connect a SQL Server (Express or LocalDB); the app creates the `SqlGuide` database and seeds it.
Full Windows setup, the live T-SQL verification command and installer steps are in [`HANDOVER.md`](HANDOVER.md).

## Features

- **Learn**: 50 lessons in 10 modules (foundations, joins, aggregation, CTEs, window functions, safe data changes,
  SQL Server specifics, performance, a support-engineer playbook) with runnable examples and T-SQL variants.
- **Playground**: CodeMirror editor, result grid, CSV copy, saved queries, switch between PGlite and real SQL Server.
- **Exercises**: 60 graded exercises (result-set comparison, hints, explanations).
- **Scenarios**: 16 support tickets that target deliberately planted data anomalies (orphans, duplicates, failed syncs, invoice mismatches).
- **Reference**: T-SQL vs Postgres cheat sheet and diagrams (schema, joins, logical query order, window frames).
- **AI tutor**: Claude Code CLI (your subscription), an Anthropic API key, or local Ollama.
- Light/dark theme, local progress tracking, everything stored on your machine.

## Development

```
npm run typecheck    # strict TypeScript, node + web projects
npm test             # vitest: schema, grader, store, content checks (live SQL Server tests skip without env vars)
npx electron-vite build
```

Project conventions and architecture: [`CLAUDE.md`](CLAUDE.md).

## Licence

MIT, see the existing [`LICENSE`](LICENSE) file.
