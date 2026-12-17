import { useState } from 'react'
import { JoinDiagram, QueryOrderDiagram, SchemaDiagram, WindowDiagram } from '../../components/diagrams'

/**
 * The drawings and the talk-track a SQL pack shows in Reference, around the cheat sheet. They describe the practice
 * database every pack with the `sql` capability shares, so they live here and not in the pack.
 */
const TALK_TRACK: { head: string; detail: string }[] = [
  { head: 'Restate the question', detail: 'Say it back in your own words, including what one output row represents.' },
  { head: 'Name the tables and keys', detail: 'Say which tables you need and how they join: primary keys, foreign keys, and the grain of each table.' },
  { head: 'Say the join type and why', detail: 'INNER if unmatched rows are irrelevant, LEFT if you must keep every row on one side, anti-join for "never".' },
  { head: 'Filter, then aggregate', detail: 'WHERE trims rows first, GROUP BY collapses them, HAVING filters the groups.' },
  { head: 'Check NULLs and duplicates', detail: 'NULLs in joins, filters and aggregates; duplicate keys that fan out the row count.' },
  { head: 'Sanity-check row counts', detail: 'Compare counts before and after each join and against a quick independent total.' },
  { head: 'Explain how you would verify on production safely', detail: 'Read-only access, a limited window or TOP, run on a replica or off-peak, look at the plan, and never test a write without a transaction and a rollback.' }
]

function Schema(): JSX.Element {
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <>
      <SchemaDiagram onPickTable={setPicked} />
      {picked && (
        <p className="ref-note" role="status">
          To look at <b>{picked}</b>, run <code>SELECT TOP 5 * FROM {picked};</code> in SQL Server or <code>SELECT * FROM {picked} LIMIT 5;</code> in the PostgreSQL practice engine.
        </p>
      )}
      <p className="ref-note">
        The practice data is messy on purpose, like real systems. Look for customers who never ordered, orders whose sync stalled or failed, invoices that do not match their order lines, a possible duplicate customer, missing emails, an order with no lines, products nobody bought, stock below its reorder level, a price that differs between a line and its product, and an invoice paid before it was issued.
      </p>
    </>
  )
}

function TalkTrack(): JSX.Element {
  return <ol className="ref-talk">{TALK_TRACK.map((t) => <li key={t.head}><b>{t.head}.</b> {t.detail}</li>)}</ol>
}

/** `after`: shown below the cheat sheet. `words`: what the filter box can find it by, besides its name. */
export const SQL_SECTIONS: { name: string; words: string; after?: boolean; Body: () => JSX.Element }[] = [
  { name: 'Table schema', words: 'diagram drawing tables columns keys primary foreign relationships warehouses customers products inventory orders orderlines invoices', Body: Schema },
  { name: 'Joins', words: 'diagram drawing inner left full anti join', Body: () => <JoinDiagram kind="join-inner" /> },
  { name: 'How a query is processed', words: 'diagram drawing logical order from where group by having select order by', Body: () => <QueryOrderDiagram /> },
  { name: 'Window functions', words: 'diagram drawing over partition row_number rank lag lead running total', Body: () => <WindowDiagram /> },
  { name: 'Interview talk-track', words: TALK_TRACK.map((t) => `${t.head} ${t.detail}`).join(' '), after: true, Body: TalkTrack }
]
