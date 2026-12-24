export const REGISTRY_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS lab_room_registry (
    code text PRIMARY KEY, experiment text NOT NULL CHECK (experiment IN ('institutions', 'emh', 'judgment', 'evolution', 'pgg', 'matching'))
  )`,
  `ALTER TABLE lab_room_registry ADD COLUMN IF NOT EXISTS archived_at timestamptz`,
  `ALTER TABLE lab_room_registry ADD COLUMN IF NOT EXISTS entry_fields jsonb NOT NULL DEFAULT '{"nickname":true,"studentId":true,"pin":true}'::jsonb`,
  `CREATE TABLE IF NOT EXISTS lab_room_series (
      code text PRIMARY KEY REFERENCES lab_room_registry(code) ON DELETE CASCADE,
      request_id text UNIQUE NOT NULL, position integer NOT NULL DEFAULT 0,
      teacher_hash text NOT NULL, steps jsonb NOT NULL
  )`,
  `ALTER TABLE lab_room_series ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0`,
  `CREATE TABLE IF NOT EXISTS lab_series_payments (
    series text PRIMARY KEY REFERENCES lab_room_series(code) ON DELETE CASCADE,
    minutes integer NOT NULL, snapshot jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE lab_room_registry ADD COLUMN IF NOT EXISTS series_code text REFERENCES lab_room_series(code) ON DELETE SET NULL`,
  `CREATE INDEX IF NOT EXISTS lab_room_registry_series ON lab_room_registry(series_code) WHERE series_code IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS lab_series_members (
      series text NOT NULL REFERENCES lab_room_series(code) ON DELETE CASCADE,
      login_hash text NOT NULL, token_hash text NOT NULL, sealed text NOT NULL,
      PRIMARY KEY(series,login_hash), UNIQUE(series,token_hash)
  )`,
  `CREATE TABLE IF NOT EXISTS lab_entry_guests (
      room text NOT NULL REFERENCES lab_room_registry(code) ON DELETE CASCADE,
      login_hash text NOT NULL, participant_no integer NOT NULL,
      PRIMARY KEY (room, login_hash), UNIQUE(room, participant_no)
  )`,
  `ALTER TABLE lab_room_registry DROP CONSTRAINT IF EXISTS lab_room_registry_experiment_check`,
  `ALTER TABLE lab_room_registry ADD CONSTRAINT lab_room_registry_experiment_check CHECK (experiment IN ('institutions', 'emh', 'judgment', 'evolution', 'pgg', 'matching'))`,
  `INSERT INTO lab_room_registry (code, experiment) SELECT code, 'evolution' FROM evolution_rooms ON CONFLICT DO NOTHING`,
  `INSERT INTO lab_room_registry (code, experiment) SELECT code, 'institutions' FROM auction_rooms ON CONFLICT DO NOTHING`,
  `INSERT INTO lab_room_registry (code, experiment) SELECT code, 'emh' FROM emh_sessions ON CONFLICT DO NOTHING`,
  `INSERT INTO lab_room_registry (code, experiment) SELECT code, 'judgment' FROM judgment_rooms ON CONFLICT DO NOTHING`,
];
