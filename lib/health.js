// Rates are percentages, so a difference of 0.25 is a quarter of a percentage point.
export const RULE = Object.freeze({
  baselineDays: 7,
  minBaselineDays: 5,
  windowDays: 7,
  requiredDays: 4,
  rateMultiplier: 1.5,
  ratePoints: 0.25,
  latencyMultiplier: 1.25,
})

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
function baseline(days) {
  const result = {
    requests: null,
    errors: null,
    rate: null,
    p95: null,
    cost: null,
  }
  // Up to two missing or incomplete days are skipped rather than voiding the week.
  const usable = days.filter((d) => d.complete)
  if (days.length !== RULE.baselineDays || usable.length < RULE.minBaselineDays)
    return result
  for (const key of ['requests', 'errors', 'cost'])
    result[key] = mean(usable.map((d) => d[key]))
  result.rate = result.requests ? (result.errors / result.requests) * 100 : null
  const values = usable
    .map((d) => d.p95)
    .filter((v) => v !== null)
    .sort((a, b) => a - b)
  if (values.length >= RULE.minBaselineDays) {
    const mid = Math.floor(values.length / 2)
    result.p95 =
      values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
  }
  return result
}

export function withBaselines(days) {
  return days.map((day, i) => {
    const ref = baseline(days.slice(Math.max(0, i - RULE.baselineDays), i))
    const rateKnown = day.complete && day.rate !== null && ref.rate !== null
    const latencyKnown = day.complete && day.p95 !== null && ref.p95 !== null
    return {
      ...day,
      baseline: ref,
      breaches: {
        rate: rateKnown
          ? day.rate >= ref.rate * RULE.rateMultiplier &&
            day.rate - ref.rate >= RULE.ratePoints - 1e-10
          : null,
        p95: latencyKnown
          ? day.p95 > ref.p95 && day.p95 >= ref.p95 * RULE.latencyMultiplier
          : null,
      },
    }
  })
}

function evidence(history, key) {
  const last = history.slice(-RULE.windowDays)
  const hits = last.filter((d) => d.breaches[key] === true)
  const known = last.filter((d) => d.breaches[key] !== null).length
  if (hits.length < RULE.requiredDays)
    return {
      uncertain: hits.length + RULE.windowDays - known >= RULE.requiredDays,
    }
  // Trace the current alert back across overlapping qualifying windows.
  let firstWindowEnd = history.length
  while (firstWindowEnd > 1) {
    const earlier = history.slice(
      Math.max(0, firstWindowEnd - 1 - RULE.windowDays),
      firstWindowEnd - 1,
    )
    if (
      earlier.filter((d) => d.breaches[key] === true).length < RULE.requiredDays
    )
      break
    firstWindowEnd--
  }
  const onset = history
    .slice(Math.max(0, firstWindowEnd - RULE.windowDays), firstWindowEnd)
    .find((d) => d.breaches[key])
  const latest = hits.at(-1)
  return {
    key,
    start: onset.date,
    count: hits.length,
    observed: latest[key],
    baseline: latest.baseline[key],
    date: latest.date,
  }
}

export function assess(service, history) {
  const metrics = ['rate', 'p95'].map((key) => evidence(history, key))
  const reasons = metrics.filter((r) => r.key)
  const start = reasons.length ? reasons.map((r) => r.start).sort()[0] : null
  let reference = null
  const i = start
    ? history.findIndex((day) => day.date === start)
    : history.length - 1
  if (i >= RULE.baselineDays) {
    reference = {
      from: history[i - RULE.baselineDays].date,
      to: history[i - 1].date,
      ...history[i].baseline,
    }
  }
  return {
    service,
    status: reasons.length
      ? 'flagged'
      : metrics.some((r) => r.uncertain)
        ? 'insufficient'
        : 'stable',
    start,
    reference,
    reasons,
  }
}
