const crypto = require('node:crypto');

function createPostgresRepository(pool) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('a pg Pool-like object is required');

  return {
    async findByUsername(username) {
      const result = await pool.query(`
        SELECT u.id, u.username, u.campus_no, u.display_name, u.department, u.identity_type,
               u.account_status, u.status, u.created_at, pc.password_hash
        FROM users u LEFT JOIN password_credentials pc ON pc.user_id = u.id
        WHERE u.username = $1
      `, [username]);
      return result.rows[0] || null;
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

    async findActiveSession(tokenDigest) {
      const result = await pool.query(`
        SELECT s.id, s.user_id, s.expires_at, u.username, u.status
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
