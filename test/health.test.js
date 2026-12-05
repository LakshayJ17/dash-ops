import test from 'node:test'
import assert from 'node:assert/strict'
import { assess, withBaselines } from '../lib/health.js'

function sample(edit = () => ({})) {
  return Array.from({ length: 21 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 9, i + 1))
    const weekend = [0, 6].includes(date.getUTCDay())
    const requests = weekend ? 1000 : 10000
    const row = {
      date: date.toISOString().slice(0, 10),
      requests,
      errors: requests / 100,
      complete: true,
      p95: 100,
      cost: 10,
      ...edit(i),
    }
    return { ...row, rate: (row.errors / row.requests) * 100 }
  })
}
test('weekend traffic dips and one bad day do not trigger sustained alerts', () => {
  for (const days of [
    sample(),
    sample((i) => (i === 20 ? { errors: 500, p95: 1200 } : {})),
  ]) {
    assert.equal(assess('any-service', withBaselines(days)).status, 'stable')
  }
})
test('four qualifying days trigger both checks and preserve the first breach date', () => {
  const history = withBaselines(
    sample((i) => (i >= 17 ? { requests: 10000, errors: 400, p95: 200 } : {})),
  )
  const result = assess('any-service', history)
  assert.deepEqual(
    result.reasons.map((r) => [r.key, r.count]),
    [
      ['rate', 4],
      ['p95', 4],
    ],
  )
  assert.equal(result.start, '2026-10-18')
  assert.equal(assess('any-service', history.slice(0, -1)).status, 'stable')
})

test('a large relative error increase below the absolute threshold stays unflagged', () => {
  const days = sample((i) => ({ requests: 100000, errors: i >= 17 ? 100 : 10 }))
  const state = assess('worker', withBaselines(days))
  assert.equal(state.status, 'stable')
})

test('missing readings make evidence uncertain when they could change the flag', () => {
  const days = sample((i) => (i >= 14 ? { p95: null } : {}))
  assert.equal(assess('worker', withBaselines(days)).status, 'insufficient')
})

test('incident severity is anchored to the week before onset while detection continues to roll', () => {
  const history = withBaselines(
    sample((i) => (i >= 16 ? { p95: 250 + (i - 16) * 100 } : {})),
  )
  const incident = assess('worker', history)
  assert.equal(incident.reference.from, '2026-10-10')
  assert.equal(incident.reference.to, '2026-10-16')
  assert.equal(incident.reference.p95, 100)
  assert.deepEqual(Object.keys(incident.reference).sort(), [
    'cost',
    'errors',
    'from',
    'p95',
    'rate',
    'requests',
    'to',
  ])
  assert.equal(incident.reasons[0].baseline, 250)
  assert.equal(incident.reasons[0].observed, 650)
})

test('p95 baseline is the median of daily p95 readings across the prior week', () => {
  const readings = [10, 11, 12, 13, 14, 15, 900]
  const days = sample((i) => ({ p95: readings[i] ?? 40 }))
  assert.equal(withBaselines(days)[7].baseline.p95, 13)
})

test('a missing day in the normal week does not pause detection', () => {
  const missing = (i) => (i === 14 ? { complete: false, p95: null } : {})
  const history = withBaselines(
    sample((i) =>
      i >= 17 ? { requests: 10000, errors: 400, p95: 200 } : missing(i),
    ),
  )
  assert.equal(assess('any-service', history).status, 'flagged')
  const threeMissing = (i) => ([13, 14, 15].includes(i) ? { complete: false } : {})
  const blind = withBaselines(
    sample((i) =>
      i >= 17 ? { requests: 10000, errors: 400, p95: 200 } : threeMissing(i),
    ),
  )
  assert.notEqual(assess('any-service', blind).status, 'flagged')
})
