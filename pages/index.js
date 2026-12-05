import Head from 'next/head'
import { CalendarDays, Database, FileJson2 } from 'lucide-react'
import Overview from '../components/Overview'
import Quality from '../components/Quality'
import DailyBreakdown from '../components/DailyBreakdown'
import ServiceTrends from '../components/ServiceTrends'
import { day } from '../components/format'
import {
  dashboard,
  FilterError,
  loadSource,
  serviceTrendFilters,
} from '../lib/usage'

const views = {
  overview: {
    name: 'Today',
    title: 'Today',
  },
  service: {
    name: 'Service detail',
    title: 'Service detail',
  },
  day: { name: 'By day', title: 'By day' },
  quality: { name: 'Data notes', title: 'Data notes' },
}
function Sidebar({ view, data }) {
  return (
    <aside className="sidebar">
      <nav aria-label="Main navigation">
        {Object.entries(views).map(([key, v]) => (
          <a
            key={key}
            href={key === 'overview' ? '/' : '/?view=' + key}
            className={'nav ' + (view === key ? 'active' : '')}
            aria-current={view === key ? 'page' : undefined}
          >
            <span>{v.name}</span>
            {key === 'quality' && <small>{data.notes.length}</small>}
          </a>
        ))}
      </nav>
      <div className="source">
        <div>
          <b>Latest data</b>
          <span>{day(data.max, true)}</span>
        </div>
      </div>
    </aside>
  )
}
export default function Home({ data, view, error }) {
  if (!data)
    return (
      <main className="failure">
        <Database />
        <h1>Usage data unavailable</h1>
        <p>{error}</p>
        <a href="/">Open Today</a>
      </main>
    )
  const info = views[view]
  const descriptions = {
    overview: 'Reliability and spend for the latest seven days.',
    quality: 'What was missing or repeated, and how it affects the numbers.',
    service: 'See how one service compares with its normal week.',
    day: 'Compare failed requests and cost on one day.',
  }
  return (
    <>
      <Head>
        <title>{info.name} · Service operations</title>
        <link rel="icon" href="/favicon.svg" />
      </Head>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Sidebar view={view} data={data} />
      <div className="workspace">
        <main id="main">
          <div className="pageHead">
            <div>
              <h1>{info.title}</h1>
              {view !== 'overview' && <p>{descriptions[view]}</p>}
            </div>
            <span className="snapshot">
              <CalendarDays size={15} />
              Today = {day(data.max, true)}
            </span>
          </div>
          {view === 'overview' && <Overview data={data} />}
          {view === 'quality' && <Quality data={data} />}
          {view === 'service' && <ServiceTrends data={data} />}
          {view === 'day' && <DailyBreakdown data={data} />}
          <footer>
            <span>
              <FileJson2 size={14} />
              service-usage.json
            </span>
            <span>
              {data.services.length} services · {data.regions.length} regions
            </span>
          </footer>
        </main>
      </div>
    </>
  )
}
export async function getServerSideProps({ query, res }) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const source = await loadSource()
    const view = Object.hasOwn(views, query.view) ? query.view : 'overview'
    const filters =
      view === 'service'
        ? serviceTrendFilters(source, query)
        : view === 'day'
          ? { from: query.date || source.max, to: query.date || source.max }
          : {}
    return { props: { data: dashboard(source, filters), view } }
  } catch (err) {
    res.statusCode = err instanceof FilterError ? 400 : 503
    return {
      props: {
        data: null,
        error:
          err instanceof FilterError
            ? err.message
            : 'Check the usage source and reload this page.',
      },
    }
  }
}
