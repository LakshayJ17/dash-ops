import test from 'node:test'
import assert from 'node:assert/strict'
import {
  dashboard,
  FilterError,
  loadSource,
  prepare,
  serviceTrendFilters,
  UNASSIGNED,
} from '../lib/usage.js'

const row = (fields = {}) => ({
  date: '2026-01-01',
  service: 'worker',
  region: 'north',
  requests: 100,
  errors: 2,
  p95_ms: 34,
  cost_usd: 5,
  ...fields,
})

test('an exact repeat is counted once and input objects are untouched', () => {
  const raw = [row(), row()]
  const before = structuredClone(raw)
  const result = dashboard(prepare(raw))
  assert.equal(result.rowCount, 1)
  assert.equal(result.current.requests, 100)
  assert.deepEqual(raw, before)
})

test('a conflicting case variant remains in fleet totals with unresolved ownership', () => {
  const data = prepare([
    row(),
    row({ date: '2026-01-02' }),
    row({ service: 'Worker', requests: 400 }),
  ])
  const all = dashboard(data)
  const disputed = dashboard(data, { service: UNASSIGNED })
  assert.ok(disputed.selectableServices.includes(UNASSIGNED))
  assert.deepEqual(
    disputed.histories[UNASSIGNED].map((d) => d.requests),
    [400, null],
  )
  assert.equal(disputed.histories[UNASSIGNED][0].p95, 34)
  assert.ok(!disputed.health.current.some((s) => s.service === UNASSIGNED))
  assert.equal(all.current.requests, 600)
  assert.equal(all.table.find((r) => r.service === UNASSIGNED).requests, 400)
  assert.equal(all.table.find((r) => r.service === 'worker').requests, 200)
  assert.equal(
    data.notes.find((n) => n.kind === 'Attribution').impact.after,
    200,
  )
})

test('a null p95 and an absent day stay gaps, while a signed cost is retained', () => {
  const source = prepare([
    row({ p95_ms: null, cost_usd: -1.75 }),
    row({ date: '2026-01-03' }),
  ])
  const { current } = dashboard(source, { service: 'worker' })
  assert.equal(current.days[0].p95, null)
  assert.equal(current.days[0].requests, 100)
  assert.equal(current.days[0].cost, -1.75)
  assert.equal(current.cost, 3.25)
  assert.equal(current.days[1].requests, null)
  assert.equal(current.days[1].p95, null)
  assert.equal(current.complete, false)
})

test('fleet error rate weights by requests and handles zero traffic', () => {
  const result = dashboard(
    prepare([
      row({ requests: 10, errors: 5 }),
      row({ service: 'queue', requests: 990, errors: 5 }),
    ]),
  )
  assert.equal(result.current.rate, 1)
  assert.equal(
    dashboard(prepare([row({ requests: 0, errors: 0 })])).current.rate,
    null,
  )
})

test('invalid filters and unusable source data report errors', () => {
  const source = prepare([row()])
  assert.throws(() => dashboard(source, { from: '2026-02-31' }), FilterError)
  assert.throws(() => dashboard(source, { service: 'absent' }), FilterError)
  assert.throws(() => prepare([]), /no records/)
})

test('the source snapshot reconciles and flags the sustained Search trend', async () => {
  const source = await loadSource()
  const report = dashboard(source),
    all = dashboard(source, { from: source.min, to: source.max })
  assert.deepEqual(
    [all.rawCount, all.rowCount, all.services.length],
    [241, 240, 8],
  )
  assert.deepEqual(
    [all.current.requests, all.current.errors, all.current.cost],
    [44817354, 168255, 16730],
  )
  assert.equal(
    all.table.reduce((sum, r) => sum + r.requests, 0),
    all.current.requests,
  )
  assert.equal(all.table.find((r) => r.service === UNASSIGNED).requests, 588035)
  const incomplete = all.current.days.filter((d) => !d.complete)
  assert.deepEqual(
    incomplete.map((d) => d.date),
    ['2026-10-19'],
  )
  assert.equal(report.prior.complete, false)
  assert.equal(report.comparable, true)
  assert.equal(report.comparison.count, 6)
  assert.deepEqual(report.comparison.skipped, [
    {
      current: '2026-10-26',
      prior: '2026-10-19',
      currentGap: false,
      priorGap: true,
    },
  ])
  for (const period of ['current', 'prior']) {
    const kept = report[period].days.filter(
      (d) => d.date !== report.comparison.skipped[0][period],
    )
    const sum = (k) => kept.reduce((acc, d) => acc + d[k], 0)
    assert.equal(
      report.comparison[period].rate,
      (sum('errors') / sum('requests')) * 100,
    )
    assert.equal(report.comparison[period].cost, Number(sum('cost').toFixed(2)))
  }
  assert.equal(
    all.histories['web-gateway'].find((d) => d.date === '2026-10-19').rate,
    null,
  )
  const flags = report.health.current.filter((s) => s.status === 'flagged')
  assert.deepEqual(
    flags.map((s) => s.service),
    ['search'],
  )
  assert.equal(flags[0].start, '2026-10-21')
  assert.deepEqual(
    flags[0].reasons.map((r) => [r.key, r.count]),
    [
      ['rate', 6],
      ['p95', 7],
    ],
  )
  assert.equal(report.current.rate, (62655 / 10454127) * 100)
})

test('trend dates crop the display and preserve history for the baseline', () => {
  const rows = Array.from({ length: 31 }, (_, i) =>
    row({ date: '2026-01-' + String(i + 1).padStart(2, '0') }),
  )
  const source = prepare(rows)
  assert.equal(serviceTrendFilters(source, {}).from, '2026-01-02')
  const filters = serviceTrendFilters(source, {
    service: 'worker',
    from: '2026-01-11',
    to: '2026-01-12',
  })
  const result = dashboard(source, filters)
  assert.deepEqual(
    result.current.days.map((d) => d.date),
    ['2026-01-11', '2026-01-12'],
  )
  assert.equal(result.current.days[0].baseline.requests, 100)
  assert.equal(result.current.days[0].baseline.p95, 34)
  assert.throws(
    () => dashboard(source, { ...filters, from: '2026-01-15' }),
    FilterError,
  )
})

test('a bad row is left out and listed in the notes instead of stopping the page', () => {
  const source = prepare([
    row(),
    row({ date: '2026-01-02', errors: 500 }),
    row({ date: '2026-01-03', cost_usd: null }),
    row({ date: 'not a date', requests: '100' }),
  ])
  assert.equal(source.rows.length, 1)
  const skipped = source.notes.filter((n) => n.kind === 'Invalid row')
  assert.equal(skipped.length, 3)
  assert.match(skipped.find((n) => n.date === '2026-01-02').detail, /Row 2.*errors are higher/)
  assert.equal(skipped.find((n) => n.date === '').service, 'worker')
  assert.throws(() => prepare([row({ errors: 500 })]), /no valid records/)
})
