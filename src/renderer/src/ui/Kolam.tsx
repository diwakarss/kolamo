const STEP = 12
const AMP = 4.2
const MID = 7

/** A line that passes over one dot and under the next, the way a sikku kolam is drawn. */
function weave(n: number, up: boolean): string {
  let d = `M 0 ${MID}`
  for (let i = 0; i < n; i++) {
    const y = MID + ((i % 2 === 0) === up ? -AMP : AMP) * 1.33
    d += ` C ${i * STEP + 3} ${y} ${(i + 1) * STEP - 3} ${y} ${(i + 1) * STEP} ${MID}`
  }
  return d
}

/**
 * Progress as a kolam: one dot per lesson, with a line woven round the lessons that are read. When all are read a second
 * strand returns and closes the loop. `size` is the width of one dot cell; long rows shrink to fit.
 */
export function Kolam({ done, total, label, size = STEP, className }: { done: number; total: number; label: string; size?: number; className?: string }): JSX.Element | null {
  if (total <= 0) return null
  const n = Math.max(0, Math.min(total, done))
  const w = total * STEP
  return (
    <svg className={'ui-kolam' + (n === total ? ' is-closed' : '') + (className ? ` ${className}` : '')} viewBox={`-1 0 ${w + 2} 14`} style={{ width: total * size }} role="img" aria-label={label}>
      <title>{label}</title>
      {Array.from({ length: total }, (_, i) => <circle key={i} cx={i * STEP + STEP / 2} cy={MID} r={i < n ? 1.5 : 1.2} className={i < n ? 'is-done' : undefined} />)}
      {n > 0 && <path d={weave(n, true)} />}
      {n === total && <path d={weave(n, false)} />}
    </svg>
  )
}
