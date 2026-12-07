import argon2 from 'argon2'
import { digest, token } from './access.js'
import { one, transaction } from './database.js'
import { HttpError, fields, username, password } from './input.js'
import { rateLimit } from './rate-limit.js'

export function hashPassword(value) {
  return argon2.hash(value, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 })
}

export async function accounts(pool) {
  const dummyHash = await hashPassword(token())
  const loginAttempts = rateLimit({ max: 10, windowMs: 300000 })
  const registrations = rateLimit({ max: 10, windowMs: 300000 })

  return {
    async register(input, address) {
      fields(input, ['username', 'password'])
      const name = username(input.username)
      const secret = password(input.password)
      registrations([address])
      const user = await one(pool, `INSERT INTO users (username, password_hash) VALUES ($1, $2)
        ON CONFLICT (username_key) DO NOTHING RETURNING id, username, role, status`,
      [name, await hashPassword(secret)])
      if (!user) throw new HttpError(409, 'USERNAME_TAKEN', '此用户名已被使用。')
      return user
    },
    async login(input, address, oldToken) {
      fields(input, ['username', 'password'])
      const key = username(input.username).toLowerCase()
      const secret = input.password
      if (typeof secret !== 'string' || !secret.isWellFormed() || secret.length > 128) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', '用户名或密码不正确。')
      }
      const releaseAttempt = loginAttempts(['name:' + key, 'ip:' + address])
      const user = await one(pool, `SELECT id, username, role, status, password_hash
        FROM users WHERE username_key = $1`, [key])
      const matches = await argon2.verify(user?.password_hash || dummyHash, secret)
      if (!matches || !user) throw new HttpError(401, 'INVALID_CREDENTIALS', '用户名或密码不正确。')
      releaseAttempt()

      const session = token()
      await transaction(pool, async db => {
        if (oldToken) await this.logout(oldToken, db)
        await db.query(`INSERT INTO sessions (user_id, token_digest, expires_at)
          VALUES ($1, $2, clock_timestamp() + interval '2 hours')`, [user.id, digest(session)])
      })
      const { id, username: name, role, status } = user
      return { session, user: { id, username: name, role, status } }
    },
    async logout(sessionToken, db = pool) {
      if (!sessionToken) return
      await db.query(`UPDATE sessions SET revoked_at = clock_timestamp()
        WHERE token_digest = $1 AND revoked_at IS NULL`, [digest(sessionToken)])
    }
  }
}
