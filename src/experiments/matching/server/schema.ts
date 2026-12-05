export const MATCHING_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS matching_rooms (
    code text PRIMARY KEY, title text NOT NULL, password_hash text NOT NULL,
    teacher_hash text NOT NULL, created_at bigint NOT NULL, phase text NOT NULL DEFAULT 'waiting',
    joined integer NOT NULL DEFAULT 0, capacity integer NOT NULL, settled integer NOT NULL DEFAULT 0
  )`,
  // Rooms created before profiles existed used three companies, even when their
  // total capacity happened to equal a multiple of the new formal market size.
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS profile text NOT NULL DEFAULT 'practice' CHECK (profile IN ('formal','practice'))`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS robot_config jsonb`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS company_count integer CHECK (company_count BETWEEN 1 AND 150)`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS arrival_treatment text CHECK (arrival_treatment IS NULL OR (arrival_treatment IN ('boston','da','ttc','balanced') AND profile='practice' AND robot_config IS NULL))`,
  `CREATE TABLE IF NOT EXISTS matching_markets (
    room text REFERENCES matching_rooms ON DELETE CASCADE, market integer NOT NULL,
    mechanism text NOT NULL, result jsonb, PRIMARY KEY(room, market)
  )`,
  `CREATE TABLE IF NOT EXISTS matching_applicants (
    room text NOT NULL, market integer NOT NULL, applicant integer NOT NULL, admission_order integer NOT NULL,
    nickname text, pin_hash text, token_hash text, report jsonb, submitted_at timestamptz,
    PRIMARY KEY(room, market, applicant), UNIQUE(room, admission_order), UNIQUE(room, nickname), UNIQUE(room, token_hash),
    FOREIGN KEY(room, market) REFERENCES matching_markets(room, market) ON DELETE CASCADE
  )`,
  `ALTER TABLE matching_applicants ADD COLUMN IF NOT EXISTS is_bot boolean NOT NULL DEFAULT false`,
  `ALTER TABLE matching_applicants ADD COLUMN IF NOT EXISTS robot_state jsonb, ADD COLUMN IF NOT EXISTS robot_view jsonb`,
];
