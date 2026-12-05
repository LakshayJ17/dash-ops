export const label = (s) => (s === '~unassigned' ? 'Unassigned' : s)
export const num = (n) => (n == null ? '—' : n.toLocaleString('en-US'))
export const whole = (n) => (n == null ? '—' : num(Math.round(n)))
export const money = (n) =>
  n == null
    ? '—'
    : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
export const pct = (n) => (n == null ? '—' : n.toFixed(2) + '%')
export const short = (n) =>
  n == null
    ? '—'
    : Intl.NumberFormat('en-US', {
        notation: 'compact',
        maximumFractionDigits: 2,
      }).format(n)
export const day = (d, year = false) =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  })
export function range(a, b) {
  if (a === b) return day(a)
  return (
    day(a) +
    ' – ' +
    (a.slice(0, 7) === b.slice(0, 7) ? Number(b.slice(-2)) : day(b))
  )
}

// Large moves read better as a multiple ("6.2× normal"), small ones as a percentage.
export function versusNormal(value, normal) {
  if (value == null || normal == null || normal <= 0) return null
  const ratio = value / normal
  if (ratio >= 2) return '▲ ' + ratio.toFixed(1) + '× normal'
  if (ratio <= 0.5) return '▼ ' + (1 / ratio).toFixed(1) + '× below normal'
  const percent = (ratio - 1) * 100
  if (Math.abs(percent) < 0.5) return 'In line with normal'
  return (
    (percent > 0 ? '▲ ' : '▼ ') + Math.abs(percent).toFixed(0) + '% vs. normal'
  )
}

export function change(value, unit = '', digits = 1) {
  const magnitude = Math.abs(value).toFixed(digits)
  if (Number(magnitude) === 0) return 'No change'
  return (value > 0 ? '▲ ' : '▼ ') + magnitude + unit
}
