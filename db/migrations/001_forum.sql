CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username varchar(20) NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,20}$'),
  username_key varchar(20) GENERATED ALWAYS AS (lower(username COLLATE "C")) STORED UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BANNED')),
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0)
);

CREATE TABLE sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id),
  token_digest char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX sessions_expiry ON sessions (expires_at);

CREATE TABLE boards (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text NOT NULL
);
INSERT INTO boards (name, description) VALUES
  ('学习交流', '课程讨论、学习经验与资料分享'),
  ('校园生活', '校园资讯、活动和日常分享'),
  ('提问求助', '提出问题，互帮互助');

CREATE TABLE posts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id bigint NOT NULL REFERENCES users(id),
  board_id bigint NOT NULL REFERENCES boards(id),
  title varchar(80) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(body) <= 5000 AND char_length(btrim(body)) > 0),
  anonymous boolean NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  next_floor integer NOT NULL DEFAULT 1 CHECK (next_floor > 0),
  UNIQUE (id, author_id)
);
CREATE INDEX posts_public_recent ON posts (created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX posts_board_recent ON posts (board_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX posts_author_recent ON posts (author_id, created_at DESC, id DESC);

CREATE TABLE replies (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint NOT NULL REFERENCES posts(id),
  author_id bigint NOT NULL REFERENCES users(id),
  body text NOT NULL CHECK (char_length(body) <= 2000 AND char_length(btrim(body)) > 0),
  floor integer NOT NULL CHECK (floor > 0),
  quote_reply_id bigint,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (post_id, floor),
  UNIQUE (post_id, id),
  UNIQUE (id, author_id),
  FOREIGN KEY (post_id, quote_reply_id) REFERENCES replies(post_id, id) ON DELETE RESTRICT
);
CREATE INDEX replies_public_post ON replies (post_id, floor) WHERE deleted_at IS NULL;

CREATE TABLE point_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id),
  post_id bigint,
  reply_id bigint,
  delta smallint NOT NULL,
  reversal_of bigint UNIQUE REFERENCES point_entries(id),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, reply_id) = 1),
  CHECK (delta = (CASE WHEN post_id IS NOT NULL THEN 2 ELSE 1 END)
                 * (CASE WHEN reversal_of IS NULL THEN 1 ELSE -1 END)),
  FOREIGN KEY (post_id, user_id) REFERENCES posts(id, author_id),
  FOREIGN KEY (reply_id, user_id) REFERENCES replies(id, author_id)
);
CREATE UNIQUE INDEX points_post_grant ON point_entries (post_id)
  WHERE post_id IS NOT NULL AND reversal_of IS NULL;
CREATE UNIQUE INDEX points_reply_grant ON point_entries (reply_id)
  WHERE reply_id IS NOT NULL AND reversal_of IS NULL;
CREATE INDEX points_user_recent ON point_entries (user_id, created_at DESC, id DESC);

CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id bigint NOT NULL REFERENCES users(id),
  action text NOT NULL,
  target_user_id bigint REFERENCES users(id),
  target_post_id bigint REFERENCES posts(id),
  target_reply_id bigint REFERENCES replies(id),
  reason varchar(200) NOT NULL CHECK (char_length(btrim(reason)) > 0),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(target_user_id, target_post_id, target_reply_id) = 1),
  CHECK ((action IN ('BAN', 'UNBAN') AND target_user_id IS NOT NULL)
      OR (action IN ('DELETE_POST', 'TRACE_AUTHOR') AND target_post_id IS NOT NULL)
      OR (action = 'DELETE_REPLY' AND target_reply_id IS NOT NULL))
);
CREATE INDEX audit_recent ON audit_logs (created_at DESC, id DESC);

CREATE FUNCTION protect_audit_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit history is append-only';
END;
$$;
CREATE TRIGGER audit_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION protect_audit_history();

CREATE TABLE operation_receipts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id),
  operation text NOT NULL,
  request_key uuid NOT NULL,
  payload_digest char(64) NOT NULL,
  result_post_id bigint,
  result_reply_id bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, operation, request_key),
  CHECK (num_nonnulls(result_post_id, result_reply_id) = 1),
  CHECK ((operation = 'POST' AND result_post_id IS NOT NULL)
      OR (operation = 'REPLY' AND result_reply_id IS NOT NULL)),
  FOREIGN KEY (result_post_id, user_id) REFERENCES posts(id, author_id),
  FOREIGN KEY (result_reply_id, user_id) REFERENCES replies(id, author_id)
);
