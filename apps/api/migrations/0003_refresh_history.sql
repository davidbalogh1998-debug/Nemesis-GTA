-- Minden lecserélt refresh-token hash-e megmarad, így egy ellopott régi token bármikori újrahasználata észlelhető.
CREATE TABLE session_refresh_history (
  hash        text PRIMARY KEY,
  session_id  uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  retired_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON session_refresh_history(session_id);
