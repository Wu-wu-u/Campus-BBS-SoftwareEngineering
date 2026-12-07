import { createHmac, timingSafeEqual } from 'node:crypto'
import { one, transaction } from './database.js'
import { unavailable } from './forum.js'
import { HttpError, id, invalid } from './input.js'

const postFields = `p.id, p.board_id AS "boardId", p.title, p.body, p.anonymous,
  p.created_at AS "createdAt", CASE WHEN p.anonymous THEN '匿名同学' ELSE u.username END AS "displayAuthor"`

function positiveLimit(value) {
  if (value === undefined) return 20
  if (typeof value !== 'string' || !/^(?:[1-9]|[1-4][0-9]|50)$/.test(value)) {
    invalid('每页条数须为 1–50。')
  }
  return Number(value)
}

export function queries(pool, cursorSecret) {
  const sign = value => createHmac('sha256', cursorSecret).update(value).digest('base64url')
  function encode(scope, values) {
    const data = Buffer.from(JSON.stringify([scope, ...values])).toString('base64url')
    return data + '.' + sign(data)
  }
  function page(input, scope) {
    const limit = positiveLimit(input.limit)
    let values = null
    if (input.cursor !== undefined) {
      if (typeof input.cursor !== 'string' || !/^[A-Za-z0-9_-]{1,256}\.[A-Za-z0-9_-]{43}$/.test(input.cursor)) {
        invalid('分页位置无效，请返回第一页。')
      }
      const [data, signature] = input.cursor.split('.')
      if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(data)))) {
        invalid('分页位置无效，请返回第一页。')
      }
      const [tokenScope, ...rowValues] = JSON.parse(Buffer.from(data, 'base64url').toString())
      if (scope !== tokenScope) invalid('分页位置与当前列表不匹配。')
      values = rowValues
    }
    function finish(rows, position = row => [row.createdAt, row.id]) {
      const items = rows.slice(0, limit)
      if (rows.length <= limit) return { items, nextCursor: null }
      return { items, nextCursor: encode(scope, position(items.at(-1))) }
    }
    return { limit: limit + 1, values, finish }
  }
  const snapshot = 'ISOLATION LEVEL REPEATABLE READ READ ONLY'

  return {
    async boards() {
      return (await pool.query('SELECT id, name, description FROM boards ORDER BY id')).rows
    },
    async posts(input) {
      const board = input.boardId === undefined ? null : id(input.boardId)
      const p = page(input, 'posts:' + (board || 'all'))
      const { rows } = await pool.query(`SELECT ${postFields} FROM posts p JOIN users u ON u.id = p.author_id
        WHERE p.deleted_at IS NULL AND ($1::bigint IS NULL OR p.board_id = $1)
          AND ($2::timestamptz IS NULL OR (p.created_at, p.id) < ($2, $3::bigint))
        ORDER BY p.created_at DESC, p.id DESC LIMIT $4`, [board, ...(p.values || [null, null]), p.limit])
      return p.finish(rows)
    },
    async post(postId) {
      const row = await one(pool, `SELECT ${postFields} FROM posts p JOIN users u ON u.id = p.author_id
        WHERE p.id = $1 AND p.deleted_at IS NULL`, [postId])
      if (!row) throw unavailable()
      return row
    },
    replyPosition(postId, floor) {
      return encode('replies:' + postId, [floor - 1])
    },
    async replies(postId, input) {
      const p = page(input, 'replies:' + postId)
      return transaction(pool, async db => {
        if (!await one(db, 'SELECT id FROM posts WHERE id = $1 AND deleted_at IS NULL', [postId])) throw unavailable()
        const { rows } = await db.query(`SELECT r.id, r.post_id AS "postId", r.floor, r.body,
          r.created_at AS "createdAt", u.username AS "displayAuthor",
          CASE WHEN q.id IS NULL THEN NULL
            WHEN q.deleted_at IS NOT NULL THEN jsonb_build_object('status', 'DELETED')
            ELSE jsonb_build_object('status', 'ACTIVE', 'id', q.id::text, 'floor', q.floor,
              'body', q.body, 'displayAuthor', qu.username) END AS quote
          FROM replies r JOIN users u ON u.id = r.author_id
          LEFT JOIN replies q ON q.id = r.quote_reply_id
          LEFT JOIN users qu ON qu.id = q.author_id AND q.deleted_at IS NULL
          WHERE r.post_id = $1 AND r.deleted_at IS NULL AND r.floor > $2
          ORDER BY r.floor LIMIT $3`, [postId, p.values?.[0] || 0, p.limit])
        return p.finish(rows, row => [row.floor])
      }, snapshot)
    },
    async hot() {
      return (await pool.query(`WITH ranked AS (
        SELECT p.id, count(r.id)::integer AS reply_count FROM posts p
        LEFT JOIN replies r ON r.post_id = p.id AND r.deleted_at IS NULL
        WHERE p.deleted_at IS NULL AND p.created_at BETWEEN statement_timestamp() - interval '168 hours'
          AND statement_timestamp()
        GROUP BY p.id ORDER BY reply_count DESC, p.created_at DESC, p.id DESC LIMIT 10
      ) SELECT ${postFields}, ranked.reply_count AS "replyCount"
      FROM ranked JOIN posts p ON p.id = ranked.id JOIN users u ON u.id = p.author_id
      ORDER BY ranked.reply_count DESC, p.created_at DESC, p.id DESC`)).rows
    },
    async mine(userId, input) {
      const p = page(input, 'mine:' + userId)
      const { rows } = await pool.query(`SELECT p.id, p.board_id AS "boardId", p.title, p.anonymous,
          p.created_at AS "createdAt", CASE WHEN p.deleted_at IS NULL THEN 'ACTIVE' ELSE 'DELETED' END AS status
        FROM posts p WHERE p.author_id = $1 AND
          ($2::timestamptz IS NULL OR (p.created_at, p.id) < ($2, $3::bigint))
        ORDER BY p.created_at DESC, p.id DESC LIMIT $4`, [userId, ...(p.values || [null, null]), p.limit])
      return p.finish(rows)
    },
    async points(userId, input) {
      const p = page(input, 'points:' + userId)
      return transaction(pool, async db => {
        const user = await one(db, 'SELECT balance FROM users WHERE id = $1', [userId])
        const { rows } = await db.query(`SELECT id, delta, CASE WHEN post_id IS NULL THEN 'REPLY' ELSE 'POST' END AS source,
            reversal_of IS NOT NULL AS reversal, created_at AS "createdAt"
          FROM point_entries WHERE user_id = $1 AND
            ($2::timestamptz IS NULL OR (created_at, id) < ($2, $3::bigint))
          ORDER BY created_at DESC, id DESC LIMIT $4`, [userId, ...(p.values || [null, null]), p.limit])
        const { items: entries, nextCursor } = p.finish(rows)
        return { balance: user.balance, entries, nextCursor }
      }, snapshot)
    },
    async findUser(name) {
      const row = await one(pool, 'SELECT id, username, role, status FROM users WHERE username_key = $1', [name.toLowerCase()])
      if (!row) throw new HttpError(404, 'USER_NOT_FOUND', '账号不存在。')
      return row
    },
    async audits(input) {
      const p = page(input, 'audits')
      const { rows } = await pool.query(`SELECT a.id, u.username AS actor, a.action, a.reason,
          COALESCE(a.target_user_id, a.target_post_id, a.target_reply_id) AS "targetId",
          CASE WHEN a.target_user_id IS NOT NULL THEN 'USER'
            WHEN a.target_post_id IS NOT NULL THEN 'POST' ELSE 'REPLY' END AS "targetType",
          a.created_at AS "createdAt"
        FROM audit_logs a JOIN users u ON u.id = a.actor_id
        WHERE ($1::timestamptz IS NULL OR (a.created_at, a.id) < ($1, $2::bigint))
        ORDER BY a.created_at DESC, a.id DESC LIMIT $3`, [...(p.values || [null, null]), p.limit])
      return p.finish(rows)
    }
  }
}
