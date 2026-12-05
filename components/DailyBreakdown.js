import { useState } from 'react'
import { Search } from 'lucide-react'
import { day, label, money, num } from './format'

function Ranking({ rows, field, title, format, date, today }) {
  const sorted = [...rows].sort(
    (a, b) => (b[field] ?? -Infinity) - (a[field] ?? -Infinity),
  )
  const values = sorted.map((r) => r[field]).filter((v) => v !== null)
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values),
    span = max - min || 1
  const zero = (-min / span) * 100
  return (
    <article className={'card ranking ' + field}>
      <h2>{title}</h2>
      <p className="chartNote">
        Day shown = {day(date)} · Today = {day(today)} · Missing = no report.
        {field === 'cost'
          ? ' Costs are in US dollars. Negative amounts extend left of zero.'
          : ' Bars count failed requests, largest first.'}
      </p>
      {sorted.map((r) => {
        const value = r[field]
        return (
          <div className="rankRow" key={r.service}>
            <span>{label(r.service)}</span>
            <div className="barTrack" aria-hidden="true">
              <i className="zero" style={{ left: zero + '%' }} />
              {value !== null && (
                <i
                  className={'bar ' + (value < 0 ? 'negative' : '')}
                  style={{
                    left:
                      (value < 0 ? ((value - min) / span) * 100 : zero) + '%',
                    width: (Math.abs(value) / span) * 100 + '%',
                  }}
                />
              )}
            </div>
            <strong>{value === null ? 'Missing' : format(value)}</strong>
          </div>
        )
      })}
      {!sorted.length && <p>No services match this search.</p>}
    </article>
  )
}
export default function DailyBreakdown({ data }) {
  const [search, setSearch] = useState('')
  const rows = data.table.filter((r) =>
    label(r.service).toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <>
      <div className="viewControls">
        <form method="get">
          <input type="hidden" name="view" value="day" />
          <label>
            Date{' '}
            <input
              type="date"
              name="date"
              min={data.min}
              max={data.max}
              required
              defaultValue={data.to}
            />
          </label>
          <button className="primary">Apply date</button>
        </form>
        <label className="dailySearch">
          <Search size={14} />
          <input
            type="search"
            placeholder="Search services"
            aria-label="Search services"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <h2 className="dayTitle">{day(data.to, true)}</h2>
      {!data.current.complete && (
        <p className="comparison">
          Missing reports from{' '}
          {data.table
            .filter((r) => data.services.includes(r.service) && !r.complete)
            .map((r) => r.service)
            .join(', ')}
          . Totals include all reported rows.
        </p>
      )}
      <div className="rankGrid">
        <Ranking
          rows={rows}
          field="errors"
          title="Failed requests by service"
          date={data.to}
          today={data.max}
          format={num}
        />
        <Ranking
          rows={rows}
          field="cost"
          title="Cost by service"
          date={data.to}
          today={data.max}
          format={money}
        />
      </div>
    </>
  )
}
