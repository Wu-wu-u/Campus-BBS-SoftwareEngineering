import { digest } from './access.js'
import { one } from './database.js'
import { HttpError } from './input.js'

export const payloadDigest = payload => digest(JSON.stringify(payload))

export async function lookup(db, userId, operation, key, hash) {
  const row = await one(db, `SELECT o.payload_digest, COALESCE(p.id, r.id) AS id, r.floor,
      COALESCE(p.deleted_at, r.deleted_at, parent.deleted_at) IS NOT NULL AS deleted
    FROM operation_receipts o
    LEFT JOIN posts p ON p.id = o.result_post_id
    LEFT JOIN replies r ON r.id = o.result_reply_id
    LEFT JOIN posts parent ON parent.id = r.post_id
    WHERE o.user_id = $1 AND o.operation = $2 AND o.request_key = $3`, [userId, operation, key])
  if (!row) return null
  if (row.payload_digest !== hash) {
    throw new HttpError(409, 'REQUEST_KEY_CONFLICT', '此操作标识已用于不同内容。')
  }
  return {
    id: row.id, status: row.deleted ? 'DELETED' : 'ACTIVE',
    ...(operation === 'REPLY' && { floor: row.floor })
  }
}

export async function record(db, userId, operation, key, hash, resultId) {
  await db.query(`INSERT INTO operation_receipts
    (user_id, operation, request_key, payload_digest, result_post_id, result_reply_id)
    VALUES ($1, $2, $3, $4, CASE WHEN $2 = 'POST' THEN $5::bigint END,
      CASE WHEN $2 = 'REPLY' THEN $5::bigint END)`, [userId, operation, key, hash, resultId])
}
