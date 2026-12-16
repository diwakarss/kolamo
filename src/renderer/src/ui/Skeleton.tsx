import type { CSSProperties } from 'react'

export interface SkeletonProps {
  width?: number | string
  height?: number | string
  radius?: number | string
  /** Render N stacked text lines (last one shorter). */
  lines?: number
  style?: CSSProperties
}

export function Skeleton({ width = '100%', height = 14, radius = 6, lines, style }: SkeletonProps): JSX.Element {
  if (lines && lines > 1) {
    return (
      <div className="ui-skel-stack" aria-hidden>
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className="ui-skel" style={{ width: i === lines - 1 ? '62%' : '100%', height, borderRadius: radius }} />
        ))}
      </div>
    )
  }
  return <div className="ui-skel" aria-hidden style={{ width, height, borderRadius: radius, ...style }} />
}
