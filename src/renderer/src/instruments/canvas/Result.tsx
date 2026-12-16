import { useMemo, useState } from 'react'
import type { Stroke } from '../../../../shared/instruments'
import { SYMMETRY_LABELS, TOLERANCE_UNITS, matchRuns, validateCanvasConfig, type CanvasDetail } from '../../../../shared/canvas'
import { GenericResult } from '../../components/items/InstrumentResult'
import { PointList, ScoreRing } from '../../components/items/shared'
import { MarkdownView, SegmentedControl } from '../../ui'
import type { ResultProps } from '../registry'
import { BoardSvg, boardStyle, fitView, type Layer } from './Board'

const pct = (n: number): string => `${Math.round(n * 100)}%`

/** Your drawing against the pattern: side by side, or overlaid with matched, missing and extra parts in colour. */
export function CanvasResult({ item, outcome }: ResultProps): JSX.Element {
  const d = outcome.detail as CanvasDetail | undefined
  const cfg = useMemo(() => validateCanvasConfig(item.config, item.id).ok, [item.config, item.id])
  const [mode, setMode] = useState<'overlay' | 'side'>('overlay')
  const compared = !!d && !!cfg && d.task !== 'free' && !!cfg.reference?.length
  const learner: Stroke[] = useMemo(() => (cfg ? [...(cfg.task === 'complete' ? cfg.given ?? [] : []), ...(d?.strokes ?? [])] : []), [cfg, d])
  const overlay = useMemo<Layer[]>(() => {
    if (!compared || !cfg || !cfg.reference) return []
    // The same matching that produced the percentages: the pattern's covered parts are green, its missing parts red, and
    // the parts of your drawing that are not on the pattern amber.
    const runs = matchRuns(cfg.grid, cfg.reference, learner, { tolerance: d?.tolerance ?? TOLERANCE_UNITS[cfg.snap], shift: d?.shift ?? [0, 0] })
    return [
      { key: 'miss', kind: 'miss', polys: runs.pattern.filter((r) => !r.hit).map((r) => r.points), width: 0.12 },
      { key: 'match', kind: 'match', polys: runs.pattern.filter((r) => r.hit).map((r) => r.points), width: 0.12 },
      { key: 'extra', kind: 'extra', polys: runs.drawn.filter((r) => !r.hit).map((r) => r.points), width: 0.1 },
      { key: 'trace', kind: 'trace', polys: runs.drawn.map((r) => r.points), width: 0.03 }
    ]
  }, [compared, cfg, learner, d])
  if (!d || !cfg) return <GenericResult item={item} outcome={outcome} />
  const view = fitView(cfg.grid)
  const bs = boardStyle(view, 46)
  const figStyle = { maxWidth: bs.maxWidth }
  const boxStyle = { aspectRatio: bs.aspectRatio }
  const summary = compared ? `Score ${pct(d.score)}, the lower of the two measures below · pass mark ${pct(d.passScore)}` : undefined
  const before = (
    <div className="in-cv-result">
      {compared && (
        <div className="in-cv-result-bar">
          <SegmentedControl size="sm" ariaLabel="How to compare" value={mode} onChange={setMode} options={[{ value: 'overlay', label: 'Overlay' }, { value: 'side', label: 'Side by side' }]} />
          {mode === 'overlay' && (
            <ul className="in-cv-legend" aria-label="Colour key">
              <li><i className="is-match" /> Pattern you drew</li>
              <li><i className="is-miss" /> Pattern still missing</li>
              <li><i className="is-extra" /> Not on the pattern</li>
            </ul>
          )}
        </div>
      )}
      {compared && mode === 'overlay' && (
        <figure className="in-cv-fig" style={figStyle}>
          <div style={boxStyle}><BoardSvg grid={cfg.grid} layers={overlay} symmetry={cfg.symmetry} label="Your drawing compared with the pattern: matched, missing and extra parts are coloured" /></div>
        </figure>
      )}
      {compared && mode === 'side' && (
        <div className="in-cv-pair">
          <figure className="in-cv-fig" style={figStyle}>
            <div style={boxStyle}><BoardSvg grid={cfg.grid} layers={[{ key: 'you', kind: 'ink', strokes: learner }]} symmetry={cfg.symmetry} label="Your drawing" /></div>
            <figcaption>Yours</figcaption>
          </figure>
          <figure className="in-cv-fig" style={figStyle}>
            <div style={boxStyle}><BoardSvg grid={cfg.grid} layers={[{ key: 'ref', kind: 'ink', strokes: cfg.reference ?? [] }]} symmetry={cfg.symmetry} label="The pattern" /></div>
            <figcaption>The pattern</figcaption>
          </figure>
        </div>
      )}
      {!compared && (
        <figure className="in-cv-fig" style={figStyle}>
          <div style={boxStyle}><BoardSvg grid={cfg.grid} layers={[{ key: 'you', kind: 'ink', strokes: learner }]} symmetry={cfg.symmetry} label="Your drawing" /></div>
          <figcaption>Yours</figcaption>
        </figure>
      )}
      {compared && (
        <ul className="in-cv-stats" aria-label="Measurements">
          <li><b>{pct(d.recall)}</b><span>of the pattern drawn</span></li>
          <li><b>{pct(d.precision)}</b><span>of your drawing is on the pattern</span></li>
          {d.symmetry && <li><b>{pct(d.symmetry.score)}</b><span>symmetric ({SYMMETRY_LABELS[d.symmetry.kind].toLowerCase()})</span></li>}
        </ul>
      )}
      {compared && (d.shift[0] !== 0 || d.shift[1] !== 0) && <div className="t-xs t-muted">Your drawing was moved by {Math.abs(d.shift[0]).toFixed(2)} and {Math.abs(d.shift[1]).toFixed(2)} grid units before scoring, so a small offset is not counted against you.</div>}
    </div>
  )
  // The framework's generic header says "pass mark is 70%"; canvas tasks have their own pass mark, so the header is drawn here.
  const by = outcome.gradedBy === 'self' ? 'Self-assessed' : outcome.gradedBy === 'ai' ? 'Graded by AI' : 'Auto-graded'
  const points = outcome.points ?? []
  const model = item.modelAnswerMd?.trim()
  return (
    <div className="ir-result in-result" role="status" aria-label="Result">
      <div className={`ir-result-head is-${outcome.pass ? 'ok' : 'danger'}`}>
        <ScoreRing score={outcome.score} size={76} stroke={6} />
        <div className="u-grow">
          <div className="ir-result-title">{outcome.pass ? 'Passed' : 'Not yet'} <span className="ir-result-by">{by}</span></div>
          <div className="t-small t-muted">{summary ?? (points.length ? `${points.filter((p) => p.verdict === 'covered').length} of ${points.length} points covered` : '')}</div>
        </div>
      </div>
      {before}
      {outcome.feedbackMd && <div className="ir-feedback"><MarkdownView source={outcome.feedbackMd} /></div>}
      {points.length > 0 && (
        <section aria-label="Rubric verdicts">
          <div className="ir-sec-head"><h3>Rubric</h3></div>
          <PointList points={points} />
        </section>
      )}
      {model && !outcome.feedbackMd.includes(model.slice(0, 40)) && (
        <details className="ir-details">
          <summary>Model answer</summary>
          <div className="ir-details-body"><MarkdownView source={model} /></div>
        </details>
      )}
    </div>
  )
}
