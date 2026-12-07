import { actorTransaction } from './access.js'
import { one } from './database.js'
import { unavailable } from './forum.js'
import { HttpError } from './input.js'

function audit(db, actor, action, { user = null, post = null, reply = null }, reason) {
  return db.query(`INSERT INTO audit_logs
    (actor_id, action, target_user_id, target_post_id, target_reply_id, reason)
    VALUES ($1, $2, $3, $4, $5, $6)`, [actor.id, action, user, post, reply, reason])
}

export function moderation(pool, forum) {
  return {
    setBan(session, id, banned, reason) {
      return actorTransaction(pool, session, { admin: true, targetUser: () => id }, async (db, actor, target) => {
        if (!target) throw new HttpError(404, 'USER_NOT_FOUND', '账号不存在。')
        if (target.role !== 'USER' || target.id === actor.id) {
          throw new HttpError(403, 'FORBIDDEN', '只能封禁或解禁普通账号。')
        }
        const status = banned ? 'BANNED' : 'ACTIVE'
        if (target.status !== status) {
          await db.query('UPDATE users SET status = $2 WHERE id = $1', [id, status])
          await audit(db, actor, banned ? 'BAN' : 'UNBAN', { user: id }, reason)
        }
        return { id, status }
      })
    },
    deleteAsAdmin(session, kind, id, reason) {
      return forum.deleteContent(session, kind, id, (db, actor) =>
        audit(db, actor, 'DELETE_' + kind, { [kind.toLowerCase()]: id }, reason))
    },
    traceAuthor(session, id, reason) {
      return actorTransaction(pool, session, { admin: true }, async (db, actor) => {
        const author = await one(db, `SELECT u.id, u.username FROM posts p
          JOIN users u ON u.id = p.author_id
          WHERE p.id = $1 AND p.anonymous AND p.deleted_at IS NULL FOR UPDATE OF p`, [id])
        if (!author) throw unavailable()
        await audit(db, actor, 'TRACE_AUTHOR', { post: id }, reason)
        return author
      })
    }
  }
}
