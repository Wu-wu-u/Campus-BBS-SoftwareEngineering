import { readdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { database, transaction } from '../server/database.js'

async function grantRuntimeAccess(db, role) {
  const { rows: [target] } = await db.query(
    'SELECT quote_ident(rolname) AS name FROM pg_roles WHERE rolname = $1 AND NOT rolsuper AND rolname <> current_user',
    [role])
  if (!target) throw new Error('DATABASE_APP_ROLE must name an existing non-superuser runtime role')
  const { rows: [schema] } = await db.query('SELECT quote_ident(current_schema()) AS name')
  await db.query(`GRANT USAGE ON SCHEMA ${schema.name} TO ${target.name};
    GRANT SELECT ON users, sessions, boards, posts, replies, point_entries, operation_receipts, audit_logs TO ${target.name};
    GRANT INSERT (username, password_hash), UPDATE (status, balance) ON users TO ${target.name};
    GRANT INSERT, UPDATE (revoked_at) ON sessions TO ${target.name};
    GRANT INSERT, UPDATE (next_floor, deleted_at) ON posts TO ${target.name};
    GRANT INSERT, UPDATE (deleted_at) ON replies TO ${target.name};
    GRANT INSERT ON point_entries, operation_receipts, audit_logs TO ${target.name}`)
}

export async function migrate(pool, runtimeRole) {
  const directory = new URL('./migrations/', import.meta.url)
  const versions = (await readdir(directory)).filter(file => /^\d+_.+\.sql$/.test(file)).sort()
  return transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(75293811)')
    await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
    )`)
    const applied = new Set((await db.query('SELECT version FROM schema_migrations')).rows.map(row => row.version))
    for (const version of versions) {
      if (applied.has(version)) continue
      await db.query(await readFile(new URL(version, directory), 'utf8'))
      await db.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version])
    }
    if (runtimeRole) await grantRuntimeAccess(db, runtimeRole)
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const pool = database(process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL)
  try {
    await migrate(pool, process.env.DATABASE_APP_ROLE)
    console.log('数据库迁移完成')
  } finally {
    await pool.end()
  }
}
