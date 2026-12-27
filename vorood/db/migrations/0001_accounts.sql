CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE CHECK (username = lower(username)),
  password_hash text NOT NULL,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  recovery_hash text NOT NULL,
  temp_recovery_hash text,
  temp_recovery_expires_at timestamptz,
  -- Goes up by one with every change to this user's data; devices ask for
  -- everything after the last number they saw.
  data_revision bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((temp_recovery_hash IS NULL) = (temp_recovery_expires_at IS NULL))
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

-- bucket is a limit name plus a hash, so no typed username or IP is stored.
CREATE TABLE auth_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_attempts_bucket_idx ON auth_attempts (bucket, attempted_at);
CREATE INDEX auth_attempts_attempted_at_idx ON auth_attempts (attempted_at);

CREATE TABLE profiles (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL,
  sex text NOT NULL,
  age numeric NOT NULL,
  height_cm numeric NOT NULL,
  weight_kg numeric NOT NULL,
  target_weight_kg numeric NOT NULL,
  activity text NOT NULL,
  level text NOT NULL,
  daily_calorie_target numeric NOT NULL,
  protein_target_g numeric NOT NULL,
  carb_target_g numeric NOT NULL,
  fat_target_g numeric NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  revision bigint NOT NULL
);

CREATE TABLE diary_entries (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id <> ''),
  -- The calendar day in Tehran, exactly as the app writes it.
  date_key text NOT NULL CHECK (date_key ~ '^\d{4}-\d{2}-\d{2}$'),
  name text NOT NULL,
  calories numeric NOT NULL,
  protein_g numeric NOT NULL,
  carb_g numeric NOT NULL,
  fat_g numeric NOT NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision bigint NOT NULL,
  -- Deleted meals keep their row so other devices learn about the deletion.
  deleted_at timestamptz,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX diary_entries_revision_idx ON diary_entries (user_id, revision);
