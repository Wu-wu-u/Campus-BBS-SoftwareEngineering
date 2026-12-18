-- Campus-BBS Review3 PostgreSQL baseline schema.
-- Apply through a migration runner in deployment; the JSON service remains the demo adapter.
BEGIN;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  username text NOT NULL UNIQUE CHECK (username ~ '^[A-Za-z][A-Za-z0-9_]{3,31}$'),
  campus_no text NOT NULL UNIQUE,
  display_name text NOT NULL,
  department text,
  identity_type text CHECK (identity_type IN ('undergraduate', 'graduate', 'faculty', 'staff')),
  account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'enrolled', 'employed', 'inactive')),
  external_subject text UNIQUE,
  status text NOT NULL CHECK (status IN ('active', 'restricted', 'deleted')),
  restriction_reason text,
  failed_login_attempts integer NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS campus_identity_registry (
  campus_no text PRIMARY KEY,
  display_name text NOT NULL,
  department text NOT NULL,
  identity_type text NOT NULL CHECK (identity_type IN ('undergraduate', 'graduate', 'faculty', 'staff')),
  account_status text NOT NULL CHECK (account_status IN ('enrolled', 'employed', 'inactive')),
  external_subject text UNIQUE,
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_credentials (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  password_hash text NOT NULL,
  algorithm text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mfa_credentials (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  secret_ciphertext bytea NOT NULL,
  enabled_at timestamptz NOT NULL,
  last_used_step bigint
);

CREATE TABLE IF NOT EXISTS roles (
  id smallserial PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (name IN ('student', 'moderator', 'admin'))
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id uuid NOT NULL REFERENCES users(id),
  role_id smallint NOT NULL REFERENCES roles(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES users(id),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  token_digest bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  token_digest bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS boards (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  visible boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS posts (
  id uuid PRIMARY KEY,
  author_id uuid NOT NULL REFERENCES users(id),
  board_id uuid NOT NULL REFERENCES boards(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 3000),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'hidden', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz,
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS replies (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id),
  author_id uuid NOT NULL REFERENCES users(id),
  parent_reply_id uuid REFERENCES replies(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'hidden', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz,
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS direct_messages (
  id uuid PRIMARY KEY,
  sender_id uuid NOT NULL REFERENCES users(id),
  recipient_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'hidden', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS account_blocks (
  blocker_id uuid NOT NULL REFERENCES users(id),
  blocked_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  type text NOT NULL,
  source_id uuid,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reports (
  id uuid PRIMARY KEY,
  reporter_id uuid REFERENCES users(id),
  target_type text NOT NULL CHECK (target_type IN ('post', 'reply', 'message')),
  target_id uuid NOT NULL,
  reason text NOT NULL,
  evidence_hash char(64) NOT NULL,
  evidence_excerpt text NOT NULL CHECK (char_length(evidence_excerpt) <= 200),
  evidence_captured_at timestamptz NOT NULL,
  severity text NOT NULL DEFAULT 'normal' CHECK (severity IN ('normal', 'high')),
  escalation_status text NOT NULL DEFAULT 'standard' CHECK (escalation_status IN ('standard', 'escalated', 'reviewed', 'resolved')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dismissed', 'actioned', 'restored')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewer_id uuid REFERENCES users(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS reports_pending_target_owner
  ON reports (reporter_id, target_type, target_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS moderation_actions (
  id uuid PRIMARY KEY,
  moderator_id uuid NOT NULL REFERENCES users(id),
  target_type text NOT NULL CHECK (target_type IN ('post', 'reply', 'message', 'account', 'report')),
  target_id uuid NOT NULL,
  action text NOT NULL,
  reason text NOT NULL,
  request_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY,
  actor_id uuid,
  action text NOT NULL,
  target_type text,
  target_id uuid,
  result text NOT NULL CHECK (result IN ('success', 'failed', 'uncertain')),
  request_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS account_appeals (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE INDEX IF NOT EXISTS posts_board_time_idx ON posts (board_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS replies_post_time_idx ON replies (post_id, created_at, id);
CREATE INDEX IF NOT EXISTS direct_messages_pair_idx ON direct_messages (sender_id, recipient_id, created_at, id);
CREATE INDEX IF NOT EXISTS notifications_user_time_idx ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_queue_idx ON reports (severity DESC, created_at ASC) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS audit_time_idx ON audit_events (created_at DESC);

COMMIT;
