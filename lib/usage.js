import { readFile } from 'node:fs/promises'

import { assess, RULE, withBaselines } from './health.js'

const DAY = 86400000
const iso = (day) => new Date(day).toISOString().slice(0, 10)
const shift = (date, days) => iso(Date.parse(date) + days * DAY)
const validDate = (date) =>
  typeof date === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  iso(Date.parse(date)) === date
export const UNASSIGNED = '~unassigned'
export class FilterError extends Error {}

const isCount = (n) => Number.isSafeInteger(n) && n >= 0

// Explains why a row cannot be used, or returns null when it is fine.
function invalidReason(row) {
  if (!row || typeof row !== 'object') return 'it is not a record'
  if (!validDate(row.date)) return 'the date is not a valid YYYY-MM-DD date'
  for (const field of ['service', 'region'])
    if (typeof row[field] !== 'string' || !row[field].trim())
      return 'the ' + field + ' is missing'
  for (const field of ['requests', 'errors'])
    if (!isCount(row[field]))
      return field + ' is not a whole number of zero or more'
  if (row.errors > row.requests) return 'errors are higher than requests'
  if (!Number.isFinite(row.cost_usd)) return 'cost_usd is not a number'
  if (
    !(row.p95_ms === null || (Number.isFinite(row.p95_ms) && row.p95_ms >= 0))
  )
    return 'p95_ms is not a number of zero or more'
  return null
}

export function prepare(raw) {
  if (!Array.isArray(raw) || !raw.length)
    throw new Error('The usage source contains no records.')
  const keys = [
    'date',
    'service',
    'region',
    'requests',
    'errors',
    'p95_ms',
    'cost_usd',
  ]
  const rows = [],
    notes = [],
    seen = new Set()
  let remaining = raw.length
  for (const [index, row] of raw.entries()) {
    const reason = invalidReason(row)
    if (reason) {
      // Leave the row out but keep the dashboard running, and say why.
      notes.push({
        kind: 'Invalid row',
        date: validDate(row?.date) ? row.date : '',
        service:
          typeof row?.service === 'string' && row.service.trim()
            ? row.service.trim()
            : 'Unknown service',
        impact: {
          label: 'Records in the file → records counted',
          before: remaining,
          after: remaining - 1,
        },
        detail: 'Row ' + (index + 1) + ' was left out: ' + reason + '.',
      })
      remaining--
      continue
    }
    const signature = JSON.stringify(keys.map((k) => row[k]))
    if (seen.has(signature)) {
      notes.push({
        kind: 'Duplicate',
        date: row.date,
        service: row.service,
        impact: {
          label: 'Records in the file → records counted',
          before: remaining,
          after: remaining - 1,
        },
        detail:
          'Identical record counted once. The repeated copy contained ' +
          row.requests.toLocaleString('en-US') +
          ' requests, ' +
          row.errors +
          ' errors and $' +
          row.cost_usd.toFixed(2) +
          '.',
      })
      remaining--
      continue
    }
    seen.add(signature)
    rows.push({
      ...row,
      service: row.service.trim(),
      region: row.region.trim(),
    })
  }
  if (!rows.length)
    throw new Error('The usage source contains no valid records.')
  const counts = new Map()
  for (const r of rows) counts.set(r.service, (counts.get(r.service) || 0) + 1)
  const names = new Map()
  for (const [label] of [...counts].sort((a, b) => b[1] - a[1])) {
    if (!names.has(label.toLowerCase())) names.set(label.toLowerCase(), label)
  }
  const slots = new Set(
    rows.map((r) => JSON.stringify([r.date, r.region, r.service])),
  )
  const signedTotal = totals(rows).cost
  for (const r of rows) {
    const canonical = names.get(r.service.toLowerCase())
    if (
      canonical !== r.service &&
      slots.has(JSON.stringify([r.date, r.region, canonical]))
    ) {
      const assigned = rows
        .filter((x) => x.service.toLowerCase() === canonical.toLowerCase())
        .reduce((sum, x) => sum + x.requests, 0)
      notes.push({
        impact: {
          label:
            'Requests if labels were merged → requests after isolating this row',
          before: assigned,
          after: assigned - r.requests,
        },
        kind: 'Attribution',
        date: r.date,
        service: r.service,
        detail:
          'Conflicts with an existing ' +
          canonical +
          ' record in ' +
          r.region +
          '. We counted these requests under Unassigned until the service name is confirmed.',
      })
      r.service = UNASSIGNED
    } else {
      r.service = canonical
    }
    if (r.p95_ms === null)
      notes.push({
        impact: {
          label: 'Requests on this row → requests retained',
          before: r.requests,
          after: r.requests,
        },
        kind: 'Missing latency',
        date: r.date,
        service: r.service,
        detail:
          'The response time for the slowest 5% is missing. We left a gap and kept the requests, failures and cost.',
      })
    if (r.cost_usd < 0)
      notes.push({
        impact: {
          label: 'Fleet cost excluding this entry → including it',
          unit: 'USD',
          before: Number((signedTotal - r.cost_usd).toFixed(2)),
          after: signedTotal,
        },
        kind: 'Signed cost',
        date: r.date,
        service: r.service,
        detail:
          'Recorded −$' +
          Math.abs(r.cost_usd).toFixed(2) +
          ' in net cost. The file does not explain this amount.',
      })
  }
  const dates = rows.map((r) => r.date).sort()
  const services = [...new Set(rows.map((r) => r.service))]
    .filter((s) => s !== UNASSIGNED)
    .sort()
  const regions = [...new Set(rows.map((r) => r.region))].sort()
  const expected = Object.fromEntries(
    services.map((s) => [
      s,
      [...new Set(rows.filter((r) => r.service === s).map((r) => r.region))],
    ]),
  )
  const min = dates[0],
    max = dates.at(-1)
  for (const service of services) {
    for (const region of expected[service]) {
      const reported = new Set(
        rows
          .filter((r) => r.service === service && r.region === region)
          .map((r) => r.date),
      )
      for (let date = min; date <= max; date = shift(date, 1)) {
        if (!reported.has(date))
          notes.push({
            impact: {
              label: 'Expected days → confirmed days in this region',
              before: (Date.parse(max) - Date.parse(min)) / DAY + 1,
              after: reported.size,
            },
            kind: 'Coverage gap',
            service,
            date,
            detail:
              'No confirmed record in ' +
              region +
              '. The chart leaves a gap. Weekly changes skip the matching day in both weeks.',
          })
      }
    }
  }
  return {
    rows,
    min,
    max,
    services,
    regions,
    expected,
    notes: notes.sort((a, b) => a.date.localeCompare(b.date)),
    rawCount: raw.length,
  }
}

export async function loadSource() {
  return prepare(JSON.parse(await readFile('service-usage.json', 'utf8')))
}

function totals(rows) {
  if (!rows.length)
    return { requests: null, errors: null, rate: null, cost: null }
  let requests = 0,
    errors = 0,
    cents = 0
  for (const r of rows) {
    requests += r.requests
    errors += r.errors
    cents += Math.round(r.cost_usd * 100)
  }
  return {
    requests,
    errors,
    rate: requests ? (errors / requests) * 100 : null,
    cost: cents / 100,
  }
}

function period(source, start, end, service) {
  const rows = source.rows.filter(
    (r) =>
      r.date >= start && r.date <= end && (!service || r.service === service),
  )
  const days = [],
    byDate = Map.groupBy(rows, (r) => r.date)
  const expected = Object.entries(source.expected).filter(
    ([name]) => !service || name === service,
  )
  for (let date = start; date <= end; date = shift(date, 1)) {
    const records = byDate.get(date) || []
    const complete =
      expected.length > 0 &&
      expected.every(([name, regions]) =>
        regions.every((region) =>
          records.some((r) => r.service === name && r.region === region),
        ),
      )
    days.push({
      date,
      ...totals(records),
      complete,
      p95: service && records.length === 1 ? records[0].p95_ms : null,
    })
  }
  return {
    ...totals(rows),
    days,
    complete: days.every((d) => d.complete),
    reportedDays: byDate.size,
  }
}

export function serviceTrendFilters(source, query) {
  const to = query.to ?? source.max
  if (!validDate(to)) throw new FilterError('Choose a valid end date.')
  const defaultFrom = shift(to, -29)
  return {
    service: query.service || source.services[0],
    from: query.from ?? (defaultFrom < source.min ? source.min : defaultFrom),
    to,
  }
}

export function dashboard(source, query = {}) {
  const { min, max, services, regions, notes } = source
  const from = query.from ?? (shift(max, -6) < min ? min : shift(max, -6))
  const to = query.to ?? max
  const service = query.service || ''
  if (!validDate(from) || !validDate(to) || from > to || from < min || to > max)
    throw new FilterError('Choose a date range within the source dates.')
  const hasUnassigned = source.rows.some((r) => r.service === UNASSIGNED)
  if (
    service &&
    !(services.includes(service) || (hasUnassigned && service === UNASSIGNED))
  )
    throw new FilterError('Unknown service.')
  const length = (Date.parse(to) - Date.parse(from)) / DAY + 1
  function compare(s, start = from, end = to, n = length) {
    const current = period(source, start, end, s)
    const prior = period(source, shift(start, -n), shift(start, -1), s)
    const currentDates = new Set(),
      priorDates = new Set(),
      skipped = []
    current.days.forEach((day, i) => {
      const previous = prior.days[i]
      if (day.complete && previous.complete) {
        currentDates.add(day.date)
        priorDates.add(previous.date)
      } else {
        skipped.push({
          current: day.date,
          prior: previous.date,
          currentGap: !day.complete,
          priorGap: !previous.complete,
        })
      }
    })
    const matchingTotals = (dates) =>
      totals(
        source.rows.filter(
          (row) => dates.has(row.date) && (!s || row.service === s),
        ),
      )
    const comparison = {
      count: currentDates.size,
      current: matchingTotals(currentDates),
      prior: matchingTotals(priorDates),
      skipped,
    }
    return { current, prior, comparable: currentDates.size > 0, comparison }
  }
  const selected = compare(service)
  const selectableServices = hasUnassigned
    ? [...services, UNASSIGNED]
    : services
  const roster = service ? [service] : selectableServices
  const table = roster
    .map((s) => {
      const { current, comparison } = compare(s)
      return {
        service: s,
        regions: source.expected[s] || [
          ...new Set(
            source.rows.filter((r) => r.service === s).map((r) => r.region),
          ),
        ],
        ...current,
        rateChange:
          comparison.prior.rate !== null && comparison.current.rate !== null
            ? comparison.current.rate - comparison.prior.rate
            : null,
      }
    })
    .filter((r) => r.service !== UNASSIGNED || r.reportedDays)
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1))
  const histories = Object.fromEntries(
    selectableServices.map((s) => [
      s,
      withBaselines(period(source, min, max, s).days),
    ]),
  )
  // Compute baselines before cropping so the first visible day can use earlier observations.
  if (service) {
    selected.current.days = histories[service].filter(
      (d) => d.date >= from && d.date <= to,
    )
  }
  const states = (end) =>
    services.map((s) =>
      assess(
        s,
        histories[s].filter((d) => d.date <= end),
      ),
    )
  const health = {
    current: states(max),
    prior: states(shift(max, -RULE.windowDays)),
    rule: RULE,
  }
  return {
    min,
    max,
    services,
    regions,
    hasUnassigned,
    selectableServices,
    from,
    to,
    service,
    ...selected,
    table,
    health,
    histories,
    notes,
    rawCount: source.rawCount,
    rowCount: source.rows.length,
  }
}
