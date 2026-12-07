import pg from 'pg'

export function database(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is required')
  return new pg.Pool({
    connectionString, max: 12, connectionTimeoutMillis: 2000,
    statement_timeout: 5000, lock_timeout: 3000, idle_in_transaction_session_timeout: 6000
  })
}

export async function transaction(pool, work, mode = '') {
  for (let attempt = 0; ; attempt++) {
    const client = await pool.connect()
    let discard = false
    try {
      await client.query(`BEGIN ${mode}`)
      const result = await work(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        discard = true
        throw error
      }
      if (attempt >= 2 || !['40001', '40P01'].includes(error.code)) throw error
    } finally {
      client.release(discard)
    }
  }
}

export async function one(db, sql, values) {
  return (await db.query(sql, values)).rows[0]
}
