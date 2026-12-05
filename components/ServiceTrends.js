import { useState } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  day,
  label,
  whole,
  money,
  pct,
  short,
  range,
  versusNormal,
} from './format'

const series = [
  {
    key: 'requests',
    title: 'Requests',
    method: 'average requests per day',
    format: whole,
    color: '#2f4a7a',
  },
  {
    key: 'errors',
    title: 'Failed requests',
    method: 'average failures per day',
    format: whole,
    color: '#b4442f',
  },
  {
    key: 'rate',
    title: 'Share of requests that failed',
    method: 'all failed requests divided by all requests',
    format: pct,
    color: '#b4442f',
  },
  {
    key: 'p95',
    title: 'Slowest 5% of requests',
    method: 'middle of the seven daily times',
    format: (v) => (v == null ? '—' : whole(v) + ' ms'),
    color: '#5b6f94',
  },
  {
    key: 'cost',
    title: 'Daily cost',
    method: 'average cost per day, including credits and adjustments',
    format: money,
    color: '#2d7a5f',
  },
]
function Tip({ active, payload, config, normal }) {
  if (!active || !payload?.length) return null
  const point = payload[0].payload
  return (
    <div className="tooltip">
      <b>{day(point.date)}</b>
      <div>
        Recorded <strong>{config.format(point[config.key])}</strong>
      </div>
      <div>
        Normal{' '}
        <strong>{normal === null ? 'No data' : config.format(normal)}</strong>
      </div>
    </div>
  )
}
export default function ServiceTrends({ data }) {
  const days = data.current.days
  const state = data.health.current.find((s) => s.service === data.service)
  const reference = state?.reference
  const last = days.at(-1)
  const [from, setFrom] = useState(data.from)
  const [to, setTo] = useState(data.to)
  return (
    <>
      <div className="viewControls">
        <form method="get" className="trendFilters">
          <input type="hidden" name="view" value="service" />
          <label>
            Service
            <select
              name="service"
              defaultValue={data.service}
              onChange={(e) => e.currentTarget.form.requestSubmit()}
            >
              {data.selectableServices.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            From{' '}
            <input
              type="date"
              name="from"
              value={from}
              min={data.min}
              max={to || data.max}
              required
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            To{' '}
            <input
              type="date"
              name="to"
              value={to}
              min={from || data.min}
              max={data.max}
              required
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <button type="submit" className="primary">
            Apply range
          </button>
        </form>
        <span>
          {days.length ? range(days[0].date, days.at(-1).date) : 'No history'} ·{' '}
          {days.length} calendar {days.length === 1 ? 'day' : 'days'}
        </span>
      </div>
      {data.service === '~unassigned' && (
        <p className="comparison">
          We could not confirm which service handled these requests.{' '}
          {data.current.reportedDays} reported{' '}
          {data.current.reportedDays === 1 ? 'day' : 'days'} in this period.
        </p>
      )}
      <div className="legend">
        <span>
          <i />
          Recorded each day
        </span>
        <span>
          <i />
          Normal
        </span>
      </div>
      <section className="card chartStack">
        {series.map((cfg) => {
          const normal = reference?.[cfg.key] ?? null
          const endValue = last[cfg.key]
          const delta = versusNormal(endValue, normal)
          return (
            <article key={cfg.key}>
              <div className="stackHeading">
                <div>
                  <h2>{cfg.title}</h2>
                  {cfg.key === 'p95' && (
                    <span>
                      95% of requests finished within this time. The slowest 5%
                      took at least this long.
                    </span>
                  )}
                </div>
                <span>
                  {day(last.date)}{' '}
                  <b>{endValue === null ? 'No data' : cfg.format(endValue)}</b>
                  {delta && (
                    <small className="chartChange">{delta}</small>
                  )}
                </span>
              </div>
              <p className="chartNote">
                {normal === null
                  ? 'Normal = too few confirmed readings'
                  : 'Normal = ' +
                    range(reference.from, reference.to) +
                    ' (' +
                    cfg.method +
                    ': ' +
                    cfg.format(normal) +
                    ')'}
                {' · Today = ' + day(data.max) + ' · Gap = no data'}
              </p>
              <div className="stackPlot">
                <ResponsiveContainer
                  width="100%"
                  height="100%"
                  initialDimension={{ width: 800, height: 112 }}
                >
                  <ComposedChart
                    data={days}
                    syncId="service-history"
                    margin={{ top: 7, right: 17, bottom: 0, left: 0 }}
                  >
                    <CartesianGrid
                      stroke="#e5e5ec"
                      strokeDasharray="3 4"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(d) => day(d)}
                      minTickGap={30}
                      tickMargin={6}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: '#696c7a' }}
                    />
                    <YAxis
                      width={58}
                      domain={[(v) => Math.min(0, v), 'auto']}
                      tickFormatter={(n) =>
                        cfg.key === 'rate'
                          ? Number(n.toFixed(2)) + '%'
                          : short(n)
                      }
                      tickCount={4}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10, fill: '#696c7a' }}
                    />
                    <Tooltip
                      content={<Tip config={cfg} normal={normal} />}
                      cursor={{ stroke: '#9693a1', strokeDasharray: '3 3' }}
                    />
                    <Area
                      dataKey={cfg.key}
                      type="linear"
                      stroke={cfg.color}
                      fill={cfg.color}
                      fillOpacity={0.08}
                      strokeWidth={2}
                      connectNulls={false}
                      dot={{ r: 1.6, fill: cfg.color }}
                      isAnimationActive={false}
                    />
                    {normal !== null && (
                      <ReferenceLine
                        y={normal}
                        ifOverflow="extendDomain"
                        stroke="#727c8f"
                        strokeWidth={1.8}
                        strokeDasharray="5 4"
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </article>
          )
        })}
      </section>
      <details className="card readings">
        <summary>Daily measurements</summary>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {series.map((c) => (
                  <th key={c.key}>{c.title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date}>
                  <td>{day(d.date)}</td>
                  {series.map((c) => (
                    <td key={c.key}>{c.format(d[c.key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
