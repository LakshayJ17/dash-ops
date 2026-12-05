import { useId } from 'react'

export function Spark({ values, color, fill = false }) {
  const id = useId().replaceAll(':', '')
  const valid = values.filter((x) => x !== null)
  if (!valid.length) return null
  const min = Math.min(...valid),
    span = Math.max(...valid) - min || 1
  const points = values.map((v, i) =>
    v === null
      ? null
      : [
          2 + (i * 96) / Math.max(1, values.length - 1),
          24 - ((v - min) / span) * 20,
        ],
  )
  const lines = []
  let segment = []
  for (const p of points) {
    if (p) segment.push(p)
    else if (segment.length) {
      lines.push(segment)
      segment = []
    }
  }
  if (segment.length) lines.push(segment)
  return (
    <svg
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      className="spark"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".24" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {lines.map((seg, i) => (
        <g key={i}>
          {fill && (
            <polygon
              points={[...seg, [seg.at(-1)[0], 28], [seg[0][0], 28]].join(' ')}
              fill={'url(#' + id + ')'}
            />
          )}
          <polyline
            points={seg.join(' ')}
            fill="none"
            stroke={color}
            strokeWidth="2.1"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {seg.length === 1 && (
            <circle cx={seg[0][0]} cy={seg[0][1]} r="1.5" fill={color} />
          )}
        </g>
      ))}
    </svg>
  )
}
