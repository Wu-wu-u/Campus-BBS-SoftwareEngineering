import { one } from './database.js'

export async function grant(db, { userId, postId = null, replyId = null }) {
  const delta = postId ? 2 : 1
  await db.query(`INSERT INTO point_entries (user_id, post_id, reply_id, delta)
    VALUES ($1, $2, $3, $4)`, [userId, postId, replyId, delta])
  await db.query('UPDATE users SET balance = balance + $2 WHERE id = $1', [userId, delta])
}

export async function reverse(db, { userId, postId = null, replyId = null }) {
  const contentColumn = postId ? 'post_id' : 'reply_id'
  const entry = await one(db, `INSERT INTO point_entries (user_id, post_id, reply_id, delta, reversal_of)
    SELECT user_id, post_id, reply_id, -delta, id FROM point_entries
    WHERE user_id = $1 AND ${contentColumn} = $2 AND reversal_of IS NULL
    RETURNING delta`, [userId, postId || replyId])
  if (!entry) throw new Error('Missing original points entry')
  await db.query('UPDATE users SET balance = balance + $2 WHERE id = $1', [userId, entry.delta])
}
