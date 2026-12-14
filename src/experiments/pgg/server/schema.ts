export const PGG_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pgg_rooms (
 code text PRIMARY KEY, mode text NOT NULL CHECK(mode IN ('practice','formal','demo')),
 title text NOT NULL, created_at bigint NOT NULL, password_hash text NOT NULL, teacher_hash text NOT NULL,
 config jsonb NOT NULL, terms jsonb NOT NULL, seed bigint NOT NULL, clock jsonb NOT NULL, allocation jsonb NOT NULL DEFAULT '[]',
 CHECK ((mode='demo')=(code LIKE 'D-%')))`,
  `CREATE TABLE IF NOT EXISTS pgg_seats (room text REFERENCES pgg_rooms ON DELETE CASCADE, id integer NOT NULL, token_hash text NOT NULL, profile jsonb NOT NULL, PRIMARY KEY(room,id), UNIQUE(room,token_hash))`,
  // Keep identifying data outside profiles, which are used in research exports.
  `CREATE TABLE IF NOT EXISTS pgg_student_logins (
    room text NOT NULL, id integer NOT NULL, student_id text NOT NULL,
    nickname text NOT NULL, pin_hash text NOT NULL,
    failures integer NOT NULL DEFAULT 0, locked_until bigint NOT NULL DEFAULT 0,
    PRIMARY KEY(room,student_id), UNIQUE(room,id),
    FOREIGN KEY(room,id) REFERENCES pgg_seats ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS pgg_votes (room text NOT NULL, round integer NOT NULL, id integer NOT NULL, amount smallint NOT NULL CHECK(amount BETWEEN 0 AND 20), elapsed double precision NOT NULL, PRIMARY KEY(room,round,id), FOREIGN KEY(room,id) REFERENCES pgg_seats ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS pgg_rounds (room text REFERENCES pgg_rooms ON DELETE CASCADE, round integer NOT NULL, data jsonb NOT NULL, PRIMARY KEY(room,round))`,
  `CREATE TABLE IF NOT EXISTS pgg_swaps (room text REFERENCES pgg_rooms ON DELETE CASCADE, round integer NOT NULL, data jsonb NOT NULL, PRIMARY KEY(room,round))`,
];
