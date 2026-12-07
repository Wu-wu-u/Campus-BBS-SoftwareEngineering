import { actorTransaction, requireCanPublish, requireOwner } from './access.js'
import { one } from './database.js'
import { HttpError } from './input.js'
import * as points from './points.js'
import * as receipts from './receipts.js'
import { rateLimit } from './rate-limit.js'

export function unavailable() {
  return new HttpError(404, 'NOT_FOUND', '内容不存在或已删除。')
}

export function changed() {
  return new HttpError(409, 'CONTENT_CHANGED', '帖子已删除，无法操作其中的回复。')
}

function result(row) {
  return { id: row.id, status: row.deleted_at ? 'DELETED' : 'ACTIVE' }
}

export function forum(pool) {
  const authorLimits = rateLimit({ max: 45, windowMs: 60000 })
  function publish(session, operation, key, payload, insert) {
    const hash = receipts.payloadDigest(payload)
    let charged = false
    return actorTransaction(pool, session, {}, async (db, actor) => {
      const existing = await receipts.lookup(db, actor.id, operation, key, hash)
      if (existing) return { status: 200, data: existing }
      requireCanPublish(actor)
      if (!charged) {
        authorLimits([actor.id])
        charged = true
      }
      const row = await insert(db, actor)
      await points.grant(db, { userId: actor.id, [operation === 'POST' ? 'postId' : 'replyId']: row.id })
      await receipts.record(db, actor.id, operation, key, hash, row.id)
      return { status: 201, data: { ...result(row), ...(row.floor && { floor: row.floor }) } }
    })
  }

  return {
    createPost(session, key, payload) {
      const { boardId, title, body, anonymous } = payload
      return publish(session, 'POST', key, payload, async (db, actor) => {
        if (!await one(db, 'SELECT id FROM boards WHERE id = $1', [boardId])) {
          throw new HttpError(404, 'BOARD_NOT_FOUND', '板块不存在。')
        }
        return one(db, `INSERT INTO posts (author_id, board_id, title, body, anonymous)
          VALUES ($1, $2, $3, $4, $5) RETURNING id`, [actor.id, boardId, title, body, anonymous])
      })
    },
    createReply(session, key, payload) {
      const { postId, body, quoteReplyId } = payload
      return publish(session, 'REPLY', key, payload, async (db, actor) => {
        const parent = await one(db, 'SELECT next_floor, deleted_at FROM posts WHERE id = $1 FOR UPDATE', [postId])
        if (!parent) throw unavailable()
        if (parent.deleted_at) throw changed()
        if (quoteReplyId && !await one(db, `SELECT id FROM replies
          WHERE id = $1 AND post_id = $2 AND deleted_at IS NULL FOR UPDATE`, [quoteReplyId, postId])) {
          throw new HttpError(409, 'QUOTE_UNAVAILABLE', '引用的回复已失效，请移除引用后重新提交。')
        }
        await db.query('UPDATE posts SET next_floor = next_floor + 1 WHERE id = $1', [postId])
        return one(db, `INSERT INTO replies (post_id, author_id, body, floor, quote_reply_id)
          VALUES ($1, $2, $3, $4, $5) RETURNING id, floor`,
        [postId, actor.id, body, parent.next_floor, quoteReplyId])
      })
    },
    deleteContent(session, kind, id, audit) {
      // The resource type is selected by the route. Both deletion paths share the same transaction.
      const table = kind === 'POST' ? 'posts' : 'replies'
      async function identify(db) {
        const row = await one(db, `SELECT author_id FROM ${table} WHERE id = $1`, [id])
        if (!row) throw unavailable()
        return row.author_id
      }
      return actorTransaction(pool, session, { admin: Boolean(audit), targetUser: identify },
        async (db, actor, author) => {
          if (!audit) requireOwner(actor, author.id)
          if (kind === 'REPLY') {
            const parent = await one(db, `SELECT p.deleted_at FROM posts p JOIN replies r ON r.post_id = p.id
              WHERE r.id = $1 FOR UPDATE OF p`, [id])
            if (parent.deleted_at) throw changed()
          }
          const row = await one(db, `SELECT id, deleted_at FROM ${table} WHERE id = $1 FOR UPDATE`, [id])
          if (row.deleted_at) return result(row)
          await db.query(`UPDATE ${table} SET deleted_at = clock_timestamp() WHERE id = $1`, [id])
          await points.reverse(db, { userId: author.id, [kind === 'POST' ? 'postId' : 'replyId']: id })
          if (audit) await audit(db, actor)
          return { id, status: 'DELETED' }
        })
    }
  }
}
