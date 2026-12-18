-- Review 3 design draft for PostgreSQL 16+. Run only in an isolated empty database.
-- Application services must still enforce authorization and multi-row invariants.
BEGIN;

CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username varchar(20) NOT NULL CHECK (char_length(username) BETWEEN 3 AND 20),
  username_key varchar(20) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('USER', 'ADMIN')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BANNED')),
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_digest bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE TABLE boards (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(40) NOT NULL UNIQUE,
  description text NOT NULL DEFAULT ''
);
CREATE TABLE anonymous_labels (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campus_day date NOT NULL,
  display_no integer NOT NULL CHECK (display_no BETWEEN 10000 AND 99999),
  PRIMARY KEY (user_id, campus_day),
  UNIQUE (campus_day, display_no)
);
CREATE TABLE posts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  board_id bigint NOT NULL REFERENCES boards(id) ON DELETE RESTRICT,
  title varchar(80) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  kind text NOT NULL DEFAULT 'discussion'
    CHECK (kind IN ('discussion', 'item', 'tutorial', 'movie', 'sports')),
  item_intent text CHECK (item_intent IN ('wanted', 'offer', 'lost', 'found')),
  item_status text CHECK (item_status IN ('open', 'closed')),
  anonymous boolean NOT NULL DEFAULT false,
  anonymous_day date,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  next_floor integer NOT NULL DEFAULT 1 CHECK (next_floor > 0),
  CHECK ((kind = 'item' AND item_intent IS NOT NULL AND item_status IS NOT NULL)
      OR (kind <> 'item' AND item_intent IS NULL AND item_status IS NULL)),
  CHECK (anonymous = (anonymous_day IS NOT NULL)),
  FOREIGN KEY (author_id, anonymous_day)
    REFERENCES anonymous_labels(user_id, campus_day) ON DELETE RESTRICT
);
CREATE TABLE replies (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint NOT NULL REFERENCES posts(id) ON DELETE RESTRICT,
  author_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  floor integer NOT NULL CHECK (floor > 0),
  quote_reply_id bigint,
  anonymous boolean NOT NULL DEFAULT false,
  anonymous_day date,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  UNIQUE (post_id, floor),
  UNIQUE (post_id, id),
  CHECK (anonymous = (anonymous_day IS NOT NULL)),
  FOREIGN KEY (author_id, anonymous_day)
    REFERENCES anonymous_labels(user_id, campus_day) ON DELETE RESTRICT,
  FOREIGN KEY (post_id, quote_reply_id) REFERENCES replies(post_id, id) ON DELETE RESTRICT
);
CREATE TABLE point_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  post_id bigint REFERENCES posts(id) ON DELETE RESTRICT,
  reply_id bigint REFERENCES replies(id) ON DELETE RESTRICT,
  delta smallint NOT NULL,
  reversal_of bigint UNIQUE REFERENCES point_entries(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, reply_id) = 1),
  CHECK ((post_id IS NOT NULL AND delta = CASE WHEN reversal_of IS NULL THEN 2 ELSE -2 END)
      OR (reply_id IS NOT NULL AND delta = CASE WHEN reversal_of IS NULL THEN 1 ELSE -1 END))
);
CREATE UNIQUE INDEX uq_post_award ON point_entries(post_id)
  WHERE post_id IS NOT NULL AND reversal_of IS NULL;
CREATE UNIQUE INDEX uq_reply_award ON point_entries(reply_id)
  WHERE reply_id IS NOT NULL AND reversal_of IS NULL;

-- A separate spendable wallet avoids spending content awards that can be reversed on deletion.
CREATE TABLE thanks_wallets (
  user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  frozen boolean NOT NULL DEFAULT false
);
CREATE TABLE thanks_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN
    ('welcome', 'tutorial_approved', 'item_help_confirmed', 'club_contribution',
     'answer_accepted', 'gift', 'community_goal', 'cosmetic_redemption', 'fraud_adjustment')),
  actor_id bigint REFERENCES users(id) ON DELETE RESTRICT,
  request_key uuid,
  payload_digest bytea,
  source_type text,
  source_id bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((request_key IS NULL) = (payload_digest IS NULL)),
  CHECK (source_type IS NULL OR source_type IN ('post', 'reply', 'event', 'item'))
);
CREATE UNIQUE INDEX uq_thanks_request ON thanks_events(actor_id, kind, request_key)
  WHERE request_key IS NOT NULL;
CREATE UNIQUE INDEX uq_thanks_welcome ON thanks_events(actor_id)
  WHERE kind = 'welcome' AND actor_id IS NOT NULL;
CREATE UNIQUE INDEX uq_thanks_source_award ON thanks_events(kind, source_type, source_id)
  WHERE kind IN ('welcome', 'tutorial_approved', 'item_help_confirmed',
    'club_contribution', 'answer_accepted') AND source_id IS NOT NULL;
CREATE TABLE thanks_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id bigint NOT NULL REFERENCES thanks_events(id) ON DELETE RESTRICT,
  user_id bigint NOT NULL REFERENCES thanks_wallets(user_id) ON DELETE RESTRICT,
  delta integer NOT NULL CHECK (delta <> 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
CREATE TABLE thanks_gifts (
  event_id bigint PRIMARY KEY REFERENCES thanks_events(id) ON DELETE RESTRICT,
  sender_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  recipient_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount integer NOT NULL CHECK (amount BETWEEN 1 AND 100),
  CHECK (sender_id <> recipient_id)
);
CREATE TABLE community_goals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title varchar(120) NOT NULL,
  target_points integer NOT NULL CHECK (target_points > 0),
  pledged_points integer NOT NULL DEFAULT 0 CHECK (pledged_points >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reached', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE goal_pledges (
  event_id bigint PRIMARY KEY REFERENCES thanks_events(id) ON DELETE RESTRICT,
  goal_id bigint NOT NULL REFERENCES community_goals(id) ON DELETE RESTRICT,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount integer NOT NULL CHECK (amount > 0)
);

CREATE TABLE polls (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint NOT NULL UNIQUE REFERENCES posts(id) ON DELETE RESTRICT,
  question varchar(120) NOT NULL CHECK (char_length(btrim(question)) > 0),
  closes_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_at > created_at AND closes_at <= created_at + interval '30 days')
);
CREATE TABLE poll_options (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  poll_id bigint NOT NULL REFERENCES polls(id) ON DELETE RESTRICT,
  ordinal smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 8),
  label varchar(80) NOT NULL CHECK (char_length(btrim(label)) > 0),
  UNIQUE (poll_id, ordinal),
  UNIQUE (poll_id, id)
);
CREATE TABLE poll_votes (
  poll_id bigint NOT NULL REFERENCES polls(id) ON DELETE RESTRICT,
  voter_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  option_id bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, voter_id),
  FOREIGN KEY (poll_id, option_id) REFERENCES poll_options(poll_id, id) ON DELETE RESTRICT
);
CREATE TABLE post_reactions (
  post_id bigint NOT NULL REFERENCES posts(id) ON DELETE RESTRICT,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  direction smallint NOT NULL CHECK (direction IN (-1, 1)),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  post_id bigint REFERENCES posts(id) ON DELETE RESTRICT,
  reply_id bigint REFERENCES replies(id) ON DELETE RESTRICT,
  reason varchar(200) NOT NULL CHECK (char_length(btrim(reason)) > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'dismissed', 'actioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, reply_id) = 1)
);
CREATE UNIQUE INDEX uq_pending_post_reporter ON reports(reporter_id, post_id)
  WHERE post_id IS NOT NULL AND status = 'pending';
CREATE UNIQUE INDEX uq_pending_reply_reporter ON reports(reporter_id, reply_id)
  WHERE reply_id IS NOT NULL AND status = 'pending';
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target_user_id bigint REFERENCES users(id) ON DELETE RESTRICT,
  target_post_id bigint REFERENCES posts(id) ON DELETE RESTRICT,
  target_reply_id bigint REFERENCES replies(id) ON DELETE RESTRICT,
  reason varchar(200) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(target_user_id, target_post_id, target_reply_id) = 1)
);
CREATE TABLE operation_receipts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  operation text NOT NULL,
  request_key uuid NOT NULL,
  payload_digest bytea NOT NULL,
  result_post_id bigint REFERENCES posts(id) ON DELETE RESTRICT,
  result_reply_id bigint REFERENCES replies(id) ON DELETE RESTRICT,
  result_event_id bigint REFERENCES thanks_events(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, operation, request_key),
  CHECK (num_nonnulls(result_post_id, result_reply_id, result_event_id) = 1)
);

CREATE TABLE roles (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (name IN ('student', 'moderator', 'admin'))
);
CREATE TABLE user_roles (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role_id bigint NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  granted_by bigint REFERENCES users(id) ON DELETE RESTRICT,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE login_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint REFERENCES users(id) ON DELETE RESTRICT,
  success boolean NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE account_restrictions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('muted', 'locked', 'suspended')),
  reason varchar(500) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 5 AND 500),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  lifted_at timestamptz,
  operator_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE account_appeals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  restriction_id bigint REFERENCES account_restrictions(id) ON DELETE RESTRICT,
  reason varchar(500) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 5 AND 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_id bigint REFERENCES users(id) ON DELETE RESTRICT,
  review_note varchar(500),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE UNIQUE INDEX uq_pending_appeal ON account_appeals(user_id) WHERE status = 'pending';
CREATE TABLE password_reset_tokens (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_digest bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE moderation_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  moderator_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target_user_id bigint REFERENCES users(id) ON DELETE RESTRICT,
  target_post_id bigint REFERENCES posts(id) ON DELETE RESTRICT,
  target_reply_id bigint REFERENCES replies(id) ON DELETE RESTRICT,
  request_key uuid NOT NULL,
  reason varchar(500) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 5 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(target_user_id, target_post_id, target_reply_id) = 1),
  UNIQUE (moderator_id, request_key)
);

CREATE INDEX idx_posts_board_recent ON posts(board_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_posts_hot_candidates ON posts(created_at DESC, id DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_replies_live ON replies(post_id, floor)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_point_history ON point_entries(user_id, created_at DESC, id DESC);
CREATE INDEX idx_thanks_history ON thanks_entries(user_id, created_at DESC, id DESC);
CREATE INDEX idx_reports_pending ON reports(created_at, id) WHERE status = 'pending';
CREATE INDEX idx_audit_actor ON audit_logs(actor_id, created_at DESC, id DESC);

COMMIT;
