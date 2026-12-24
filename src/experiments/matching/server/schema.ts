import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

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
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS information_level text NOT NULL DEFAULT 'partial' CHECK (information_level IN ('zero','low','partial','full'))`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS company_count integer CHECK (company_count BETWEEN 1 AND 150)`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS group_size integer`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='matching_rooms'::regclass AND conname='matching_rooms_group_dimensions_check') THEN
      ALTER TABLE matching_rooms DROP CONSTRAINT IF EXISTS matching_rooms_group_size_check,
        ADD CONSTRAINT matching_rooms_group_dimensions_check CHECK (group_size BETWEEN 1 AND ${MAX_ROOM_PARTICIPANTS} AND company_count <= group_size);
    END IF;
  END $$`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS arrival_treatment text`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS requested_groups integer CHECK (requested_groups > 0)`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS settings_revision integer NOT NULL DEFAULT 0`,
  // Replace both older attendance constraints without changing existing room settings.
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='matching_rooms'::regclass AND conname='matching_rooms_attendance_modes_check') THEN
      ALTER TABLE matching_rooms DROP CONSTRAINT IF EXISTS matching_rooms_check,
        DROP CONSTRAINT IF EXISTS matching_rooms_attendance_check,
        ADD CONSTRAINT matching_rooms_attendance_modes_check CHECK (arrival_treatment IS NULL OR (arrival_treatment IN ('boston','da','ttc','balanced','all') AND robot_config IS NULL));
    END IF;
  END $$`,
  `CREATE TABLE IF NOT EXISTS matching_markets (
    room text REFERENCES matching_rooms ON DELETE CASCADE, market integer NOT NULL,
    mechanism text NOT NULL, result jsonb, PRIMARY KEY(room, market)
  )`,
  `ALTER TABLE matching_markets ADD COLUMN IF NOT EXISTS published_lottery jsonb`,
  `ALTER TABLE matching_markets ADD COLUMN IF NOT EXISTS role_order jsonb`,
  `ALTER TABLE matching_markets ADD COLUMN IF NOT EXISTS fit_seed integer`,
  `CREATE TABLE IF NOT EXISTS matching_applicants (
    room text NOT NULL, market integer NOT NULL, applicant integer NOT NULL, admission_order integer NOT NULL,
    nickname text, pin_hash text, token_hash text, report jsonb, submitted_at timestamptz,
    PRIMARY KEY(room, market, applicant), UNIQUE(room, admission_order), UNIQUE(room, nickname), UNIQUE(room, token_hash),
    FOREIGN KEY(room, market) REFERENCES matching_markets(room, market) ON DELETE CASCADE
  )`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS controls jsonb`,
  `ALTER TABLE matching_rooms ADD COLUMN IF NOT EXISTS chen_study jsonb`,
  `ALTER TABLE matching_markets ADD COLUMN IF NOT EXISTS chen_grades jsonb NOT NULL DEFAULT '{}'`,
  `ALTER TABLE matching_applicants ADD COLUMN IF NOT EXISTS display_nickname text`,
  `ALTER TABLE matching_applicants ADD COLUMN IF NOT EXISTS chen_history jsonb NOT NULL DEFAULT '{}'`,
  `ALTER TABLE matching_applicants ADD COLUMN IF NOT EXISTS is_bot boolean NOT NULL DEFAULT false`,
  `ALTER TABLE matching_applicants ADD COLUMN IF NOT EXISTS robot_state jsonb, ADD COLUMN IF NOT EXISTS robot_view jsonb`,
  `CREATE TABLE IF NOT EXISTS matching_observations (
    room text NOT NULL, participant integer NOT NULL, segment uuid NOT NULL,
    visit text NOT NULL, sample jsonb NOT NULL, build jsonb NOT NULL,
    PRIMARY KEY(room, participant, segment),
    FOREIGN KEY(room,participant) REFERENCES matching_applicants(room,admission_order) ON DELETE CASCADE
  )`,
];
