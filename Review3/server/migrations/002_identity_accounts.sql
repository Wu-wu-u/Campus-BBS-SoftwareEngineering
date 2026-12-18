-- Upgrade migration for databases created from the earlier Review3 schema.
-- Run after the original schema and before postgresql-demo-seed.sql.
BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS department text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS identity_type text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS external_subject text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS restriction_reason text;

CREATE UNIQUE INDEX IF NOT EXISTS users_username_uidx ON users (username) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_external_subject_uidx ON users (external_subject) WHERE external_subject IS NOT NULL;

CREATE TABLE IF NOT EXISTS campus_identity_registry (
  campus_no text PRIMARY KEY,
  display_name text NOT NULL,
  department text NOT NULL,
  identity_type text NOT NULL CHECK (identity_type IN ('undergraduate', 'graduate', 'faculty', 'staff')),
  account_status text NOT NULL CHECK (account_status IN ('enrolled', 'employed', 'inactive')),
  external_subject text UNIQUE,
  verified_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';
DO $$ BEGIN
  ALTER TABLE direct_messages ADD CONSTRAINT direct_messages_visibility_check CHECK (visibility IN ('public', 'hidden', 'deleted'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS account_blocks (
  blocker_id uuid NOT NULL REFERENCES users(id),
  blocked_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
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

COMMIT;
