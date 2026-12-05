import { day, label, money, num, change as describeChange } from './format'

function Impact({ value }) {
  const { before, after, unit } = value
  const change =
    before === 0 ? null : ((after - before) / Math.abs(before)) * 100
  const format = unit === 'USD' ? money : num
  return (
    <div className="impact">
      <span>{value.label}</span>
      <b>
        {format(before)} → {format(after)}
      </b>
      <small>
        {change === null ? 'Started at zero' : describeChange(change, '%', 2)}
      </small>
    </div>
  )
}
export default function Quality({ data }) {
  return (
    <>
      <div className="qualityStats">
        {[
          ['Rows in the file', data.rawCount],
          ['Rows counted once', data.rowCount],
          ['Data notes', data.notes.length],
        ].map(([k, v]) => (
          <article className="card" key={k}>
            <span>{k}</span>
            <strong>{v}</strong>
          </article>
        ))}
      </div>
      <section className="card qualityList">
        <h2>What we found</h2>
        <p>Each change is measured from the first number shown.</p>
        {data.notes.map((n, i) => (
          <article key={i}>
            <div>
              <span className="issueTag">
                {{
                  Attribution: 'Unclear service name',
                  'Missing latency': 'Missing response time',
                  'Coverage gap': 'Missing daily report',
                  Duplicate: 'Repeated row',
                  'Signed cost': 'Negative cost',
                  'Invalid row': 'Row left out',
                }[n.kind] || n.kind}
              </span>
              <h3>
                {label(n.service)}
                {n.date && <small> · {day(n.date, true)}</small>}
              </h3>
              <p>{n.detail}</p>
              <Impact value={n.impact} />
            </div>
          </article>
        ))}
        {!data.notes.length && <p>No issues found in this snapshot.</p>}
      </section>
    </>
  )
}
