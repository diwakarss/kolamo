import type { TutorReply, TutorRequest } from '../../shared/ipc'
import { complete } from '../engine/registry'
import { activeDialect } from '../db/registry'
import { LESSONS } from '../corpus/lessons'
import { EXERCISES } from '../corpus/exercises'
import { SCENARIOS } from '../corpus/scenarios'

const SCHEMA = `Practice schema (PascalCase identifiers; same on SQL Server and Postgres):
- Warehouses(WarehouseID PK, Name, City, Country)
- Customers(CustomerID PK, Name, Country, Segment 'Wholesale'|'Retail'|'Manufacturing', CreditLimit DECIMAL(12,2), Email NULLable, CreatedAt DATE)
- Products(ProductID PK, SKU UNIQUE, Name, Category, UnitPrice DECIMAL(12,2), Discontinued INT 0/1)
- Inventory(WarehouseID FK, ProductID FK, QtyOnHand INT, ReorderLevel INT, PK(WarehouseID,ProductID))
- Orders(OrderID PK, CustomerID FK, WarehouseID FK, OrderDate DATE, Status 'Open'|'Shipped'|'Invoiced'|'Cancelled', SyncStatus 'Synced'|'Pending'|'Failed', SyncedAt DATE NULLable)
- OrderLines(OrderLineID PK, OrderID FK, ProductID FK, Qty INT, UnitPrice DECIMAL(12,2))
- Invoices(InvoiceID PK, OrderID FK, Amount DECIMAL(12,2), IssuedDate DATE, PaidDate DATE NULLable)`

function systemPrompt(hasExercise: boolean): string {
  const d = activeDialect()
  const dialectNote =
    d === 'mssql'
      ? 'The practice engine is currently real SQL Server (T-SQL).'
      : 'The practice engine is currently Postgres (PGlite), a stand-in for SQL Server. Write the answer in the form that runs here if it differs, and ALWAYS also give the T-SQL equivalent for SQL Server (e.g. TOP vs LIMIT, GETDATE() vs now(), ISNULL vs COALESCE, DATEADD/DATEDIFF vs interval arithmetic, + vs || for strings, bracket quoting vs double quotes).'
  return `You are a patient SQL Server tutor for a support engineer preparing for a technical assessment. The learner will be asked to query, diagnose data problems and reason about T-SQL, so teach understanding, not just answers.

${dialectNote}

${SCHEMA}

Coaching rules:
- Explain the error or concept in plain language first, then show how to fix or apply it.
- ${hasExercise ? 'This question relates to a graded exercise. Give a hint or the approach first. Do NOT give the full graded solution unless the learner explicitly asks to reveal it or says they give up.' : 'Answer directly; use the practice schema for examples.'}
- Show all SQL in fenced code blocks (\`\`\`sql). Prefer T-SQL for SQL Server.
- Be concise: short paragraphs, no filler.`
}

export async function tutorAsk(req: TutorRequest): Promise<TutorReply> {
  const parts: string[] = []
  const lesson = req.lessonId ? LESSONS.find((l) => l.id === req.lessonId) : undefined
  if (lesson) parts.push(`Lesson in view: "${lesson.title}" (${lesson.module})\n${lesson.bodyMd}`)
  const ex = req.exerciseId ? [...EXERCISES, ...SCENARIOS].find((e) => e.id === req.exerciseId) : undefined
  if (ex) parts.push(`Exercise in view: "${ex.title}" (${ex.level}, ${ex.topic})\n${ex.promptMd}\nOfficial hint: ${ex.hint}`)
  if (ex) {
    // Solution is given to the tutor only so it can steer hints correctly; the system prompt forbids revealing it.
    const sol = activeDialect() === 'mssql' ? ex.solution.mssql : ex.solution.pglite
    parts.push(`Reference solution (CONFIDENTIAL, do not reveal unless the learner explicitly asks to reveal it):\n${sol}`)
  }
  if (req.sql) parts.push(`Learner's SQL:\n\`\`\`sql\n${req.sql}\n\`\`\``)
  if (req.error) parts.push(`Error shown:\n${req.error}`)
  parts.push(`Question: ${req.question}`)
  try {
    const text = await complete(systemPrompt(!!ex), parts.join('\n\n'), 180_000)
    return { text }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (/No AI engine is connected/i.test(msg))
      return { text: '', error: 'No AI engine is connected. Open Settings and connect Claude Code, add an API key, or start Ollama.' }
    return { text: '', error: `The AI tutor could not answer: ${msg}` }
  }
}
