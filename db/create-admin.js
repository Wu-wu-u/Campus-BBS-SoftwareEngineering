import { database, one } from '../server/database.js'
import { hashPassword } from '../server/accounts.js'
import { username, password } from '../server/input.js'

const pool = database(process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL)
try {
  const name = username(process.argv[2])
  const secret = password((await Array.fromAsync(process.stdin.setEncoding('utf8'))).join('').replace(/\r?\n$/, ''))
  const user = await one(pool, `INSERT INTO users (username, password_hash, role)
    VALUES ($1, $2, 'ADMIN') ON CONFLICT (username_key) DO NOTHING RETURNING id`,
  [name, await hashPassword(secret)])
  if (!user) throw new Error('用户名已存在，管理员账号未创建。')
  console.log(`管理员已创建（编号 ${user.id}）。`)
} finally {
  await pool.end()
}
