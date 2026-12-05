import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { change, day, num, pct, money, range, versusNormal } from './format'
import { Spark } from './Charts'

const TREND_DAYS = 21

const detailsLink = (service) =>
  '/?view=service&service=' + encodeURIComponent(service)
const statusText = {
  flagged: 'Getting worse',
  stable: 'Steady',
  insufficient: 'Too few readings',
}

function Evidence({ reason, reference, history }) {
  const slow = reason.key === 'p95'
  const normal = reference[reason.key]
  const value = (v) => (slow ? num(Math.round(v)) + ' ms' : pct(v))
  return (
    <div className="evidence">
      <div className="evidenceLabel">
        {slow
          ? 'Time at the start of the slowest 5% of requests'
          : 'Share of requests that failed'}
      </div>
      <strong>{value(reason.observed)}</strong>
      {normal !== null && (
        <span className="evidenceDelta">
          {versusNormal(reason.observed, normal) ||
            change(
              reason.observed - normal,
              slow ? ' ms' : ' percentage points',
              slow ? 0 : 2,
            )}
        </span>
      )}
      <p>
        Measured {day(reason.date)}.{' '}
        {normal === null
          ? 'Too few readings to show normal.'
          : 'Normal was ' +
            value(normal) +
            ' (' +
            range(reference.from, reference.to) +
            ').'}{' '}
      </p>
      <small>Above the daily limit on {reason.count} of the last 7 days.</small>
      <div className="evidenceTrend">
        <Spark
          values={history.slice(-TREND_DAYS).map((d) => d[reason.key])}
          color="#b4442f"
          fill
        />
        <span>Last {TREND_DAYS} days</span>
      </div>
    </div>
  )
}
function StatusBoard({ data }) {
  const rank = { flagged: 0, insufficient: 1, stable: 2 }
  const services = [...data.health.current].sort(
    (a, b) =>
      rank[a.status] - rank[b.status] || a.service.localeCompare(b.service),
  )
  return (
    <section className="card board">
      <div className="boardHead">
        <h2>Service status</h2>
        <span>
          {day(data.max, true)} · {services.length} services
        </span>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Service</th>
              <th>Past 7 days</th>
              <th>Failed share, last 14 days</th>
              <th>Failed requests today</th>
              <th>Slowest 5% start at</th>
            </tr>
          </thead>
          <tbody>
            {services.map((s) => {
              const today = data.histories[s.service].at(-1)
              return (
                <tr key={s.service}>
                  <td>
                    <a href={detailsLink(s.service)}>
                      {s.service} <ArrowRight size={12} />
                    </a>
                  </td>
                  <td>
                    <span className={'stateTag ' + s.status}>
                      {statusText[s.status]}
                    </span>
                  </td>
                  <td className="boardSpark">
                    <Spark
                      values={data.histories[s.service]
                        .slice(-14)
                        .map((d) => d.rate)}
                      color={s.status === 'flagged' ? '#b4442f' : '#9aa1ad'}
                    />
                  </td>
                  <td>{pct(today.rate)}</td>
                  <td>
                    {today.p95 === null ? 'No data' : num(today.p95) + ' ms'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
function ComparisonNote({ data }) {
  const { comparison } = data
  return (
    <p className="comparison">
      Weekly totals include every reported day. Changes in cost and failures use{' '}
      {comparison.count} matching {comparison.count === 1 ? 'day' : 'days'} in
      each week.
      {comparison.skipped.map((pair) => {
        const missing = [
          pair.priorGap && pair.prior,
          pair.currentGap && pair.current,
        ].filter(Boolean)
        const names = [
          ...new Set(
            data.notes
              .filter(
                (n) => n.kind === 'Coverage gap' && missing.includes(n.date),
              )
              .map((n) => n.service),
          ),
        ]
        return (
          <span key={pair.current}>
            {' '}
            {missing.map((d) => day(d)).join(' and ')} had missing data
            {names.length ? ' for ' + names.join(', ') : ''}. Both{' '}
            {day(pair.prior)} and {day(pair.current)} are left out of the
            change.
          </span>
        )
      })}
    </p>
  )
}
export default function Overview({ data }) {
  const { health, current, comparison } = data
  const flagged = health.current.filter((s) => s.status === 'flagged')
  const stable = health.current.filter((s) => s.status === 'stable').length
  const unknown = health.current.length - stable - flagged.length
  const priorFlags = health.prior.filter((s) => s.status === 'flagged').length
  const before = comparison.prior,
    after = comparison.current
  const noDays = 'No matching days to compare'
  const failureChange =
    before.rate !== null && after.rate !== null
      ? change(after.rate - before.rate, ' percentage points', 2)
      : comparison.count
        ? 'No requests to compare'
        : noDays
  const costChange =
    before.cost && after.cost !== null
      ? change(
          ((after.cost - before.cost) / Math.abs(before.cost)) * 100,
          '%',
          2,
        )
      : comparison.count
        ? 'Previous cost was zero'
        : noDays
  const cards = [
    {
      title: 'Services getting worse',
      value: flagged.length + ' / ' + health.current.length,
      delta:
        data.prior.days[0].date >= data.min
          ? change(flagged.length - priorFlags, '', 0) + ' vs. last week'
          : 'No earlier week',
      cls: 'requests',
    },
    {
      title: 'Requests that failed',
      value: pct(current.rate),
      delta: failureChange,
      cls: 'rate',
    },
    {
      title: 'Total cost',
      value: money(current.cost),
      delta: costChange,
      cls: 'cost',
    },
  ]
  const main = flagged[0]
  const symptoms = main?.reasons.map((r) =>
    r.key === 'rate' ? 'failing more often' : 'taking longer to respond',
  )
  const total = health.current.length
  const headline =
    flagged.length === 1 ? (
      <>
        1 of {total} services needs attention:{' '}
        <em>{main.service}</em> is {symptoms.join(' and ')} since{' '}
        {day(main.start)}.
      </>
    ) : flagged.length ? (
      <>
        {flagged.length} of {total} services need attention:{' '}
        <em>{flagged.map((s) => s.service).join(', ')}</em>.
      </>
    ) : (
      <>
        All {total} services are steady. No lasting rise in failures or
        response time.
      </>
    )
  return (
    <>
      <p className={'eyebrow ' + (flagged.length ? 'alert' : 'ok')}>
        {flagged.length ? 'Needs attention' : 'All clear'}
      </p>
      <p className="todayHeadline">{headline}</p>
      <section className="incidentPanel">
        <div className="incidentHead">
          <h2>What’s going wrong</h2>
          <span className="incidentCount">{flagged.length} flagged</span>
        </div>
        {flagged.map((s) => (
          <article className="incident" key={s.service}>
            <div className="incidentTitle">
              <div>
                <h3>{s.service}</h3>
                <p>Started {day(s.start, true)}</p>
              </div>
              <a href={detailsLink(s.service)}>
                Service detail <ArrowRight size={14} />
              </a>
            </div>
            <div className="evidenceList">
              {s.reasons.map((r) => (
                <Evidence
                  key={r.key}
                  reason={r}
                  reference={s.reference}
                  history={data.histories[s.service]}
                />
              ))}
            </div>
          </article>
        ))}
        {!flagged.length && (
          <p>No service crossed a limit often enough this week.</p>
        )}
        <details className="ruleNote">
          <summary>When does a service get flagged?</summary>
          <p>
            We compare each day with the seven days before it. Failures must
            rise by at least{' '}
            {Math.round((health.rule.rateMultiplier - 1) * 100)}% and{' '}
            {health.rule.ratePoints} percentage points, or the time at the start
            of the slowest 5% must rise by{' '}
            {Math.round((health.rule.latencyMultiplier - 1) * 100)}%. Either has
            to happen on {health.rule.requiredDays} of the last{' '}
            {health.rule.windowDays} days.
          </p>
        </details>
      </section>
      <div className="stableLine">
        <CheckCircle2 size={16} />
        <strong>What’s going right</strong>
        <span>
          {stable} services had no lasting rise in failures or response time.
          {unknown > 0 && ' Too few readings to judge ' + unknown + ' more.'}
        </span>
      </div>
      <div className="boardHead">
        <h2>This week</h2>
        <span>
          {range(data.from, data.to)} vs.{' '}
          {range(data.prior.days[0].date, data.prior.days.at(-1).date)}
        </span>
      </div>
      <div className="metrics">
        {cards.map((c) => (
          <article className={'card metric ' + c.cls} key={c.title}>
            <div className="metricTitle">{c.title}</div>
            <div className="metricBody">
              <strong>{c.value}</strong>
            </div>
            <p className="metricFoot">{c.delta}</p>
          </article>
        ))}
      </div>
      <ComparisonNote data={data} />
      <StatusBoard data={data} />
    </>
  )
}
