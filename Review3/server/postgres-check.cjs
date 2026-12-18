#!/usr/bin/env node
/* Verify a Review3 PostgreSQL database after schema + seed migrations. */
const process = require('node:process');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  let pg;
  try { pg = require('pg'); } catch { throw new Error('The pg package is required. Run npm install pg before checking PostgreSQL.'); }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    await pool.query('SELECT 1');
    const tables = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])", [['users', 'campus_identity_registry', 'password_credentials', 'user_roles', 'boards', 'posts', 'replies', 'reports', 'notifications', 'audit_events']]);
    const expected = new Set(['users', 'campus_identity_registry', 'password_credentials', 'user_roles', 'boards', 'posts', 'replies', 'reports', 'notifications', 'audit_events']);
    const actual = new Set(tables.rows.map(row => row.table_name));
    const missing = [...expected].filter(name => !actual.has(name));
    if (missing.length) throw new Error(`Missing tables: ${missing.join(', ')}`);
    const users = await pool.query('SELECT username, campus_no FROM users ORDER BY username');
    const seeded = users.rows.filter(row => ['student_a', 'student_b', 'moderator_demo', 'admin_demo'].includes(row.username));
    if (seeded.length !== 4) throw new Error(`Expected 4 seeded demo accounts, found ${seeded.length}`);
    console.log(JSON.stringify({ ok: true, tables: [...actual].sort(), seededAccounts: seeded }, null, 2));
  } finally { await pool.end(); }
}

main().catch(error => { console.error(`PostgreSQL check failed: ${error.message}`); process.exitCode = 1; });
