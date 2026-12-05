import express from 'express'
import next from 'next'
import { dashboard, FilterError, loadSource } from './lib/usage.js'

const dev = !process.argv.includes('--production')
const port = Number(process.env.PORT || 3000)
const hostname = process.env.HOST || '127.0.0.1'
const nextApp = next({ dev, hostname, port, webpack: true })
await nextApp.prepare()
const app = express()
app.disable('x-powered-by')
app.get(['/api/usage', '/api/records'], async (req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    const source = await loadSource()
    if (req.path === '/api/records') {
      res.json({
        rows: source.rows,
        rawCount: source.rawCount,
        rowCount: source.rows.length,
      })
    } else {
      res.json(dashboard(source, req.query))
    }
  } catch (err) {
    const invalid = err instanceof FilterError
    if (!invalid) console.error('Usage source:', err.message)
    res
      .status(invalid ? 400 : 503)
      .json({
        error: invalid
          ? err.message
          : 'Usage data is unavailable. Check service-usage.json.',
      })
  }
})
app.use((req, res) => nextApp.getRequestHandler()(req, res))
app.listen(port, hostname, () =>
  console.log('Dashboard running at http://' + hostname + ':' + port),
)
