import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { one, transaction } from './database.js'
import { HttpError } from './input.js'

export const digest = value => createHash('sha256').update(value).digest('hex')
export const token = () => randomBytes(32).toString('hex')

export function requireSession(user) {
  if (!user) throw new HttpError(401, 'LOGIN_REQUIRED', '请先登录。')
  return user
}

export function requireAdmin(user) {
  if (user.role !== 'ADMIN') throw new HttpError(403, 'FORBIDDEN', '此操作仅限管理员。')
}

export function requireCanPublish(user) {
  if (user.status === 'BANNED') throw new HttpError(403, 'BANNED', '账号已封禁，暂时无法发布或回复。')
}

export function requireOwner(user, authorId) {
  if (user.id !== authorId) throw new HttpError(403, 'FORBIDDEN', '只有作者可以在这里删除内容。')
}

export async function authenticate(db, sessionToken) {
  if (!sessionToken) return null
  return await one(db, `SELECT u.id, u.username, u.role, u.status FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_digest = $1 AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()`,
  [digest(sessionToken)]) || null
}

export function actorTransaction(pool, sessionToken, { admin = false, targetUser }, work) {
  requireSession(sessionToken)
  return transaction(pool, async db => {
    const session = requireSession(await one(db, `SELECT id, user_id FROM sessions
      WHERE token_digest = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()
      FOR UPDATE`, [digest(sessionToken)]))
    if (admin) {
      requireAdmin(await one(db, 'SELECT role FROM users WHERE id = $1', [session.user_id]))
    }
    const targetId = targetUser && await targetUser(db)
    const ids = targetId ? [session.user_id, targetId] : [session.user_id]
    const { rows } = await db.query(`SELECT id, username, role, status FROM users
      WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE`, [ids])
    const actor = requireSession(await authenticate(db, sessionToken))
    if (admin) requireAdmin(actor)
    return work(db, actor, rows.find(user => user.id === targetId))
  })
}

export function sessionCookies(origin) {
  const secure = new URL(origin).protocol === 'https:'
  const prefix = secure ? '__Host-' : ''
  const options = { httpOnly: true, sameSite: 'lax', secure, path: '/' }
  const csrfName = prefix + 'bbs-csrf'
  const sessionName = prefix + 'bbs-session'
  function read(req, name) {
    const item = (req.headers.cookie || '').split(';').find(value => value.trimStart().startsWith(name + '='))
    const value = item?.slice(item.indexOf('=') + 1)
    return value && /^[a-f0-9]{64}$/.test(value) ? value : null
  }
  return {
    session: req => read(req, sessionName),
    writeSession: (res, value) => res.cookie(sessionName, value, { ...options, maxAge: 7200000 }),
    clearSession: res => res.clearCookie(sessionName, options),
    issueCsrf(req, res, rotate = false) {
      const existing = !rotate && read(req, csrfName)
      if (existing) return existing
      const value = token()
      res.cookie(csrfName, value, options)
      return value
    },
    verifyCsrf(req) {
      const fromCookie = read(req, csrfName)
      const fromHeader = req.get('x-csrf-token')
      let source = req.get('origin')
      if (!source) {
        try { source = new URL(req.get('referer')).origin } catch {}
      }
      if (source !== origin || !fromCookie || !/^[a-f0-9]{64}$/.test(fromHeader || '') ||
          !timingSafeEqual(Buffer.from(fromCookie), Buffer.from(fromHeader))) {
        throw new HttpError(403, 'CSRF', '页面校验已失效，请刷新页面后重试。')
      }
    }
  }
}
