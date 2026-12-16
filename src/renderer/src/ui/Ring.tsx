import type { ReactNode } from 'react'

export interface RingProps {
  /** 0..1 */
  value: number
  size?: number
  stroke?: number
  /** CSS colour of the arc. Defaults to the current pack accent. */
  color?: string
  /** Centre content. Defaults to the rounded percentage; pass `false` for an empty centre. */
  children?: ReactNode
  label?: string
}

export function Ring({ value, size = 56, stroke = 5, color = 'var(--pack-accent)', children, label }: RingProps): JSX.Element {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="ui-ring" style={{ width: size, height: size }} role="img" aria-label={label ?? `${Math.round(v * 100)} percent`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 180ms var(--ease)' }}
        />
      </svg>
      <div className="ui-ring-center" style={{ fontSize: Math.max(10, size * 0.27) }}>
        {children === false ? null : (children ?? Math.round(v * 100))}
      </div>
    </div>
  )
}
