BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_failed_login_attempts_nonnegative') THEN
    ALTER TABLE users ADD CONSTRAINT users_failed_login_attempts_nonnegative CHECK (failed_login_attempts >= 0);
  END IF;
END $$;

COMMIT;
