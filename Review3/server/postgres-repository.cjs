const crypto = require('node:crypto');

function createPostgresRepository(pool) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('a pg Pool-like object is required');

  return {
    async findByUsername(username) {
      const result = await pool.query(`
        SELECT u.id, u.username, u.campus_no, u.display_name, u.department, u.identity_type,
               u.account_status, u.status, u.failed_login_attempts, u.locked_until, u.created_at, pc.password_hash
        FROM users u LEFT JOIN password_credentials pc ON pc.user_id = u.id
        WHERE u.username = $1
      `, [username]);
      return result.rows[0] || null;
    },

    async recordLoginFailure(username) {
      const result = await pool.query(`
        UPDATE users
        SET failed_login_attempts = CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN 1 ELSE failed_login_attempts + 1 END,
            locked_until = CASE WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN 1 ELSE failed_login_attempts + 1 END) >= 5 THEN now() + interval '15 minutes' ELSE locked_until END
        WHERE username = $1
        RETURNING failed_login_attempts, locked_until
      `, [username]);
      return result.rows[0] || null;
    },

    async resetLoginFailures(userId) {
      await pool.query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [userId]);
    },

    async findByCampusNo(campusNo) {
      const result = await pool.query('SELECT id, username, campus_no, display_name, department, identity_type, account_status, status, created_at FROM users WHERE campus_no = $1', [campusNo]);
      return result.rows[0] || null;
    },

    async createSession({ id, userId, tokenDigest, expiresAt }) {
      await pool.query('INSERT INTO sessions (id, user_id, token_digest, expires_at) VALUES ($1, $2, $3, $4)', [id, userId, tokenDigest, expiresAt]);
      return { id, userId, expiresAt };
    },

    async revokeSessions(userId) {
      const result = await pool.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      return result.rowCount;
    },

    async listSessions(userId) {
      const result = await pool.query('SELECT id, created_at, expires_at, revoked_at FROM sessions WHERE user_id = $1 ORDER BY created_at DESC', [userId]);
      return result.rows;
    },

    async revokeOtherSessions(userId, currentSessionId) {
      const result = await pool.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [userId, currentSessionId]);
      return result.rowCount;
    },

    async findActiveSession(tokenDigest) {
      const result = await pool.query(`
        SELECT s.id, s.user_id, s.expires_at, u.username, u.status,
               COALESCE((SELECT array_agg(r.name ORDER BY r.name) FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id), ARRAY[]::text[]) AS roles
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_digest = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
      `, [tokenDigest]);
      return result.rows[0] || null;
    },

    async findVerifiedIdentity(identity) {
      const result = await pool.query(`
        SELECT campus_no, display_name, department, identity_type, account_status, external_subject
        FROM campus_identity_registry
        WHERE campus_no = $1 AND display_name = $2 AND department = $3 AND identity_type = $4
          AND account_status IN ('enrolled', 'employed')
      `, [identity.campusNo, identity.name, identity.department, identity.identityType]);
      return result.rows[0] || null;
    },

    async createPasswordReset(userId, tokenDigest, expiresAt) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL', [userId]);
        const id = crypto.randomUUID();
        await client.query('INSERT INTO password_reset_tokens (id, user_id, token_digest, expires_at) VALUES ($1, $2, $3, $4)', [id, userId, tokenDigest, expiresAt]);
        await client.query('COMMIT');
        return { id, userId, expiresAt };
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },

    async consumePasswordReset(tokenDigest) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const found = await client.query(`SELECT id, user_id, expires_at FROM password_reset_tokens WHERE token_digest = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE`, [tokenDigest]);
        if (!found.rows[0]) { await client.query('ROLLBACK'); return null; }
        await client.query('UPDATE password_reset_tokens SET used_at = now() WHERE id = $1', [found.rows[0].id]);
        await client.query('COMMIT');
        return found.rows[0];
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },

    async updatePassword(userId, passwordHash) {
      await pool.query('UPDATE password_credentials SET password_hash = $1, algorithm = $2, updated_at = now() WHERE user_id = $3', [passwordHash, 'scrypt', userId]);
    },

    async listVisiblePosts() {
      const result = await pool.query(`SELECT p.id, p.title, p.body, p.author_id, u.username, u.display_name, p.board_id, p.created_at, p.updated_at
        FROM posts p JOIN users u ON u.id = p.author_id
        WHERE p.visibility = 'public' AND u.status = 'active'
        ORDER BY p.created_at DESC, p.id`);
      return result.rows;
    },

    async createPost({ id, authorId, boardId, title, body }) {
      const result = await pool.query(`INSERT INTO posts (id, author_id, board_id, title, body) VALUES ($1, $2, $3, $4, $5)
        RETURNING id, author_id, board_id, title, body, visibility, created_at`, [id, authorId, boardId, title, body]);
      return result.rows[0];
    },

    async createReply({ id, postId, authorId, parentReplyId = null, body }) {
      const result = await pool.query(`INSERT INTO replies (id, post_id, author_id, parent_reply_id, body) VALUES ($1, $2, $3, $4, $5)
        RETURNING id, post_id, author_id, parent_reply_id, body, visibility, created_at`, [id, postId, authorId, parentReplyId, body]);
      return result.rows[0];
    },

    async createReport({ id, reporterId, targetType, targetId, reason, evidenceHash, evidenceExcerpt, severity = 'normal' }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const duplicate = await client.query(`SELECT id FROM reports WHERE reporter_id = $1 AND target_type = $2 AND target_id = $3 AND status = 'pending' FOR UPDATE`, [reporterId, targetType, targetId]);
        if (duplicate.rows[0]) throw Object.assign(new Error('pending report already exists'), { code: 'DUPLICATE_REPORT' });
        const result = await client.query(`INSERT INTO reports (id, reporter_id, target_type, target_id, reason, evidence_hash, evidence_excerpt, evidence_captured_at, severity, escalation_status)
          VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9) RETURNING *`, [id, reporterId, targetType, targetId, reason, evidenceHash, evidenceExcerpt, severity, severity === 'high' ? 'escalated' : 'standard']);
        await client.query('COMMIT'); return result.rows[0];
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },

    async listReports() {
      const result = await pool.query(`SELECT r.*, u.username AS reporter_username FROM reports r LEFT JOIN users u ON u.id = r.reporter_id ORDER BY r.severity DESC, r.created_at ASC, r.id`);
      return result.rows;
    },

    async isBlocked(userA, userB) {
      const result = await pool.query('SELECT 1 FROM account_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1', [userA, userB]);
      return result.rowCount > 0;
    },

    async setBlock(blockerId, blockedId, blocked = true) {
      if (blocked) await pool.query('INSERT INTO account_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [blockerId, blockedId]);
      else await pool.query('DELETE FROM account_blocks WHERE blocker_id = $1 AND blocked_id = $2', [blockerId, blockedId]);
    },

    async createMessage({ id, senderId, recipientId, body }) {
      const result = await pool.query(`INSERT INTO direct_messages (id, sender_id, recipient_id, body) VALUES ($1, $2, $3, $4)
        RETURNING id, sender_id, recipient_id, body, visibility, created_at`, [id, senderId, recipientId, body]);
      return result.rows[0];
    },

    async listMessages(userA, userB) {
      const result = await pool.query(`SELECT id, sender_id, recipient_id, body, visibility, created_at FROM direct_messages
        WHERE ((sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)) AND visibility = 'public'
        ORDER BY created_at, id`, [userA, userB]);
      return result.rows;
    },

    async createNotification({ id, userId, type, sourceId = null }) {
      const result = await pool.query('INSERT INTO notifications (id, user_id, type, source_id) VALUES ($1, $2, $3, $4) RETURNING *', [id, userId, type, sourceId]);
      return result.rows[0];
    },

    async listNotifications(userId) {
      const result = await pool.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 100', [userId]);
      return result.rows;
    },

    async markNotificationRead(notificationId, userId) {
      const result = await pool.query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 RETURNING *', [notificationId, userId]);
      return result.rows[0] || null;
    },

    async setAccountStatus(userId, status, reason = null) {
      const result = await pool.query('UPDATE users SET status = $1, restriction_reason = $2 WHERE id = $3 RETURNING id, username, status, restriction_reason', [status, status === 'restricted' ? reason : null, userId]);
      return result.rows[0] || null;
    },

    async createAppeal({ id, userId, reason }) {
      const result = await pool.query('INSERT INTO account_appeals (id, user_id, reason) VALUES ($1, $2, $3) RETURNING *', [id, userId, reason]);
      return result.rows[0];
    },

    async listAppeals(userId = null) {
      const result = userId ? await pool.query('SELECT * FROM account_appeals WHERE user_id = $1 ORDER BY created_at DESC', [userId]) : await pool.query('SELECT * FROM account_appeals ORDER BY created_at ASC');
      return result.rows;
    },

    async reviewAppeal(appealId, reviewerId, decision) {
      const result = await pool.query('UPDATE account_appeals SET status = $1, reviewer_id = $2, reviewed_at = now() WHERE id = $3 RETURNING *', [decision, reviewerId, appealId]);
      return result.rows[0] || null;
    },

    async listAudit() {
      const result = await pool.query('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 100');
      return result.rows;
    },

    async exportAccount(userId) {
      const [user, posts, reports, appeals, blocks] = await Promise.all([
        pool.query('SELECT id, username, campus_no, display_name, department, identity_type, account_status, status, restriction_reason, created_at FROM users WHERE id = $1', [userId]),
        pool.query('SELECT id, board_id, title, body, visibility, created_at, updated_at FROM posts WHERE author_id = $1 ORDER BY created_at', [userId]),
        pool.query('SELECT id, target_type, target_id, reason, severity, status, created_at, reviewed_at FROM reports WHERE reporter_id = $1 ORDER BY created_at', [userId]),
        pool.query('SELECT id, reason, status, created_at, reviewed_at FROM account_appeals WHERE user_id = $1 ORDER BY created_at', [userId]),
        pool.query('SELECT blocked_id, created_at FROM account_blocks WHERE blocker_id = $1 ORDER BY created_at', [userId]),
      ]);
      return { user: user.rows[0] || null, posts: posts.rows, reports: reports.rows, appeals: appeals.rows, blocks: blocks.rows };
    },

    async deleteAccount(userId) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("UPDATE posts SET visibility = 'deleted', deleted_at = now() WHERE author_id = $1", [userId]);
        await client.query("UPDATE replies SET visibility = 'deleted', deleted_at = now() WHERE author_id = $1", [userId]);
        await client.query("UPDATE reports SET reporter_id = NULL WHERE reporter_id = $1", [userId]);
        await client.query('DELETE FROM account_blocks WHERE blocker_id = $1 OR blocked_id = $1', [userId]);
        await client.query("UPDATE users SET status = 'deleted', display_name = '已注销用户', campus_no = $1, restriction_reason = '用户主动注销' WHERE id = $2", [`deleted-${userId}`, userId]);
        await client.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
        await client.query('COMMIT'); return { deleted: true };
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },

    async saveMfaCredential(userId, secretCiphertext, enabledAt) {
      await pool.query(`INSERT INTO mfa_credentials (user_id, secret_ciphertext, enabled_at) VALUES ($1, $2, $3)
        ON CONFLICT (user_id) DO UPDATE SET secret_ciphertext = EXCLUDED.secret_ciphertext, enabled_at = EXCLUDED.enabled_at, last_used_step = NULL`, [userId, secretCiphertext, enabledAt]);
    },

    async actionReport({ reportId, moderatorId, status, reason }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const reportResult = await client.query('SELECT * FROM reports WHERE id = $1 FOR UPDATE', [reportId]);
        const report = reportResult.rows[0]; if (!report) throw Object.assign(new Error('report not found'), { code: 'REPORT_NOT_FOUND' });
        await client.query(`UPDATE reports SET status = $1, reviewed_at = now(), reviewer_id = $2, escalation_status = CASE WHEN severity = 'high' THEN CASE WHEN $1 = 'actioned' THEN 'resolved' ELSE 'reviewed' END ELSE escalation_status END WHERE id = $3`, [status, moderatorId, reportId]);
        if (status === 'actioned') {
          const table = report.target_type === 'post' ? 'posts' : report.target_type === 'reply' ? 'replies' : 'direct_messages';
          await client.query(`UPDATE ${table} SET visibility = 'hidden' WHERE id = $1`, [report.target_id]);
        }
        await client.query(`INSERT INTO moderation_actions (id, moderator_id, target_type, target_id, action, reason, request_key) VALUES ($1, $2, $3, $4, $5, $6, $7)`, [crypto.randomUUID(), moderatorId, report.target_type, report.target_id, status, reason, `report:${reportId}:${status}`]);
        await client.query('COMMIT'); return { ...report, status };
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },

    async registerFromIdentity(identity, account) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const verified = await client.query(`
          SELECT campus_no, display_name, department, identity_type, account_status, external_subject
          FROM campus_identity_registry
          WHERE campus_no = $1 AND display_name = $2 AND department = $3 AND identity_type = $4
            AND account_status IN ('enrolled', 'employed')
          FOR SHARE
        `, [identity.campusNo, identity.name, identity.department, identity.identityType]);
        if (!verified.rows[0]) throw Object.assign(new Error('campus identity verification failed'), { code: 'IDENTITY_NOT_FOUND' });
        const campus = verified.rows[0];
        const userId = crypto.randomUUID();
        const inserted = await client.query(`
          INSERT INTO users (id, username, campus_no, display_name, department, identity_type, account_status, external_subject, status)
          VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, 'active')
          RETURNING id, username, campus_no, display_name, department, identity_type, account_status, status, created_at
        `, [userId, account.username, campus.campus_no, campus.display_name, campus.department, campus.identity_type, campus.external_subject]);
        await client.query('INSERT INTO password_credentials (user_id, password_hash, algorithm) VALUES ($1, $2, $3)', [userId, account.passwordHash, 'scrypt']);
        const role = await client.query("SELECT id FROM roles WHERE name = 'student'");
        await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [userId, role.rows[0].id]);
        await client.query('COMMIT');
        return inserted.rows[0];
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },
  };
}

module.exports = { createPostgresRepository };
