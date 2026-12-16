export interface BarProps {
  /** 0..1 */
  value: number
  /** CSS colour; defaults to the current pack accent. */
  color?: string
  height?: number
  label?: string
  /** Pulsing stripes for indeterminate / running work. */
  active?: boolean
}

export function Bar({ value, color = 'var(--pack-accent)', height = 6, label, active }: BarProps): JSX.Element {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
  return (
    <div className="ui-bar" style={{ height }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <div className={'ui-bar-fill' + (active ? ' is-active' : '')} style={{ width: `${v * 100}%`, background: color }} />
    </div>
  )
}
