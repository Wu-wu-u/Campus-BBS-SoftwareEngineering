import { database } from './database.js'
import { createApp } from './app.js'

const port = Number(process.env.PORT || 3000)
const bind = process.env.BIND_ADDRESS || '127.0.0.1'
const origin = new URL(process.env.APP_ORIGIN || `http://localhost:${port}`).origin
const pool = database()
pool.on('error', error => console.error('PostgreSQL connection lost', error.code || error.name))

try {
  await pool.query('SELECT id FROM boards LIMIT 1')
  const app = await createApp(pool, {
    origin, cursorSecret: process.env.CURSOR_SECRET,
    trustProxy: process.env.TRUST_PROXY
  })
  const server = app.listen(port, bind, () => console.log(`校园 BBS listening on ${bind}:${port}`))
  server.requestTimeout = 15000
  server.headersTimeout = 10000
  server.keepAliveTimeout = 5000
  server.on('error', async error => {
    console.error('HTTP listener failed', error.code || error.name)
    await pool.end()
    process.exitCode = 1
  })
  const stop = () => server.close(() => pool.end())
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
} catch (error) {
  console.error('Startup failed. Check PostgreSQL and run npm run db:migrate.', error.code || error.name)
  await pool.end()
  process.exitCode = 1
}
