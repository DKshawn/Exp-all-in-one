# Development, deployment and verification

[日本語](../ja/development.md) · [中文](../zh-CN/development.md) · [English](../en/development.md)

Student notices compare successive observed states. Live drafts are scoped by a random identifier per admission and by task in tab sessionStorage. When storage is unavailable only in-memory state is used. The identifier grants no access. Restoring a draft does not submit it.

The selection page uses the `series` parameter to list experiments and presets in order, for example `matching.chen,matching.robot`. Existing links without preset names still work. The teacher endpoint `POST /api/rooms/series` validates 2–6 configurations and creates all rooms in a single transaction. A unique `requestId` prevents duplicate creation. The first code identifies the series. Student admission also uses one transaction. GET on `/api/rooms/[code]/series` reports the current position. A teacher POST advances one step only if the expected position matches. Scoring and exports stay separate.

The teacher-only endpoint `GET /api/rooms/[code]/series?session=teacher&export=csv` verifies the shared room’s teacher session and returns the rooms in order. The browser requests each CSV with the corresponding room credentials and builds the ZIP with `fflate`. A network or authentication failure stops the download before a partial archive is saved.

Browser compatibility and mobile trading checks run in Chromium, Firefox and WebKit. `npx playwright install chromium firefox webkit` · `npm run test:e2e -- classroom-compat.spec.ts shared-order-book.spec.ts`

Stochastic games use the shared migrator and the `evolution_` tables. Run `npx tsx --test tests/evolution.test.ts` for engine and PGlite checks, and `npx playwright test evolution.spec.ts` for both classroom flows and the demo. [Rules and data](evolution.md)

For a load check, start an isolated loopback Next server on port 3265 with local PostgreSQL. With `LOCAL_TEST_DATABASE_URL` pointing to that test database, use `npx tsx scripts/test-seg-scale.ts`. It exercises two rounds with 2,000 authenticated sessions in each game and a separate 1,000-round room.
The Nash load check uses the default step of 0.1. In the long room, demands of 0.3 and 0.7 verify exact settlement and the cumulative total in the export.

The 5,000-seat limit applies to room registration and simulated seats. Measure simultaneous connections, bursts of joins, and bursts of submissions in the intended hosting environment before a large session.

Run recovery tests in an isolated, disposable database. New columns store the archive timestamp, series revision and Matching controls without recalculating existing outcomes. Refresh the state if attendance or the phase changes after confirmation. Test rooms also block deletion during play. Dispose of only the temporary database after verification.

## Local setup

In Codex **Edit project**, keep only `C:\Users\dksha\Documents\project\Exp-all-in-one` under **Source folders** and choose **Make primary**. Do not attach the old `EMH` or `Judgment_under_Uncertainty` copies for development. Existing chats may retain their recorded working directory, so verify the command directory and `git rev-parse --show-toplevel` before work. The old teacher branch is documented in the [port record](../../upstream/judgment/teacher-management-20261102/README.md); make subsequent changes only in the unified repository.

The local project folder is `Exp-all-in-one`. Run all commands from that repository root.

Use Node.js 24.x, matching `.nvmrc`, CI, and Vercel. `package.json` also pins `engines.node` to `24.x` to prevent automatic changes to future major versions.

```sh
npm ci
npm run dev
```

On Windows, `pwsh -NoProfile -File scripts/dev-local.ps1` starts an isolated local verification environment on port 3200, using `.data/platform-verification`. The old EMH folder is no longer needed; see the [consolidation record](../../releases/emh-folder-consolidation.md).

The ordinary development server's teacher entry is `http://localhost:3000/teacher`; open it directly using its separate URL. With a key configured, authentication is required before experiment selection. Without Neon configured, the app uses embedded PostgreSQL through PGlite at `.data/auction`. Do not open the same data directory from multiple servers. Production uses Neon.

Set `TEACHER_ACCESS_KEY` in the Git-ignored `.env.local` and restart the server to use teacher demos locally. With no key, local classroom development remains available and the demo login stays disabled.

Teacher entry and room pages with `?entry=teacher` validate authentication on the server. `POST /api/teacher/session` validates the key and issues an eight-hour signed HttpOnly, SameSite=Lax cookie, with Secure on HTTPS. The key itself is never stored in the cookie or browser storage. `DELETE` logs out; key rotation invalidates existing sessions. Creation, management, deletion and Judgment teacher-preview APIs validate the session while retaining `accessKey` support for existing authenticated scripts. No new environment variable or database migration is required. Native form submissions receive the session cookie and a 303 redirect to the teacher page.

To check the development build from another device on the same LAN, start it with `npm run dev -- --hostname <PC LAN IPv4> --port 3001`. Open `/teacher` on that device using the same IP and port.

Screen-size previews allow same-origin embedding only for `/demo` and `/emh/demo`; teacher and formal-room pages remain protected against embedding.

## Vercel + Neon

| Environment variable | Purpose                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | Neon pooled PostgreSQL connection string; required on Vercel                                                     |
| `TEACHER_ACCESS_KEY` | Shared key for teacher-entry authentication and session signing; required on Vercel and not shared with students |
| `PGLITE_DATA_DIR`    | Optional local data directory                                                                                    |

Deploy from GitHub to Vercel. The function region in `vercel.json` is `sin1`, matching Neon Singapore. For a new Neon database or a schema change, verify the target of `DATABASE_URL` and run `npm run db:migrate` before deployment. Only local databases initialize on first connection. Production does not fall back to a local database.

Matching and PGG derive the entry PIN verifier before locking the room and recheck the seat and credentials under the lock. Regular PGG status checks run concurrently. At a deadline the service rechecks the clock after acquiring a write lock. Existing room codes, settings and seats remain valid.

Keep `.env*`, `.data`, `work`, and test artifacts out of Git. Use a separate Neon branch for preview environments.

## Synchronization and consistency

SSE streams order and trade changes, normally sending only authorized view deltas. Initial connections and reconnects receive a current snapshot. Double Auction students see history for the configured periods of the current institution; cumulative profits and all teacher records are retained. Reconnection and low-frequency HTTP reads recover from interrupted streams. One participant disconnecting does not automatically pause other participants or the experiment clock. Teachers control all-market pauses. Order deadlines still use database time.

Experiment 1 stores trading state, deduplication IDs, and audit records by market. Student orders lock only their market row; teacher pause/resume operations coordinate all markets through the shared-settings lock. State and audit records commit in one transaction. Deadlines advance on connected servers; if everyone disconnects, the next access catches up from the recorded timestamps.

Local PostgreSQL uses LISTEN/NOTIFY to notify other application processes. Direct notifications online require `REALTIME_DATABASE_URL`, a direct connection that supports LISTEN. Without it, the server polls a small per-room version list and streams deltas. Local measurements cannot guarantee cloud capacity or cost.

Authentication tokens use HttpOnly cookies; the database stores hashes only. Passwords and PINs use salted scrypt. Teacher data requires authentication. Students are not sent others' values or costs, or other markets' orders. Call order books publish only their market's prices and remaining quantities. Audit CSVs distinguish shared operations from market operations.

Creation saves `entryFields` with the room. The teacher form selects nickname and student ID by default and sends `{"nickname":true,"studentId":true,"pin":false}`. For compatibility with older clients, the room creation API also enables the PIN if the request omits `entryFields`. Read `GET /api/rooms/[code]/entry` and submit only enabled fields to `POST /api/rooms/[code]/join`. The server checks the saved requirements. At least the student ID or PIN must be enabled. Existing sign-in keys are preserved. Experiments that stored IDs in `nickname` store the display name separately. Public goods login records stay outside research profiles. Attendance CSV requires a teacher session and the teacher credential for that room.

See [local PostgreSQL setup and the 192-participant load check (Japanese)](../../local-capacity-testing.md). `LOCAL_ONLY=1` and `LOCAL_DATABASE_URL` keep verification away from cloud connections. Distinguish single-process PGlite checks from concurrent checks using actual PostgreSQL.

## Verification and development policy

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

Automated tests cover the three institutions, marginal values and per-unit orders for 1–5 units, balanced institution-order allocation, database admission for 96 participants across six markets, concurrent requests, deadlines, pauses, convergence metrics, private information, exports, and compatibility with saved rooms. Module-specific HTTP verification is documented under [EMH](emh.md) and [Judgement](judgment.md).

`tests/e2e` contains Playwright browser tests. `npm run test:e2e` uses a dedicated local database and a temporary teacher key. For a separate local test server, supply its key in `VERIFY_TEACHER_KEY_FILE`. Do not point `E2E_BASE_URL`, which selects an existing environment, at production. The suite includes regression checks for legacy 12-person CDA rooms and the teacher form for creating Experiment 1.

Keep all released experiments together on `main`. Use short-lived feature branches, validate, merge, and delete the branch. The platform owns entry points, rooms, sessions, and database connections; modules own experiment rules and data. See the [architecture and development policy](../../architecture.md).

Key Double Auction files are `src/experiments/double-auction/lib/study-core.ts` for rules, `study-view.ts` and `study-export.ts` in the same directory for views/statistics and exports, and `src/experiments/double-auction/components/study-room.tsx` and `study-settings.tsx` for the interface and settings. Photo credits are in [public/fruits/CREDITS.md](../../../public/fruits/CREDITS.md).

## Documentation synchronization

The **Documentation sync** PR check compares all committed changes in the PR from the common branch point, not only the latest commit. It checks READMEs and related guides for missing Japanese, Chinese, or English updates. Check annotations and the run summary list unchanged or missing language files and the changes that triggered the reminder. Documentation warnings do not automatically block merging. A Git comparison failure fails the check instead of reporting an inspection that did not run.

| Change                                                                     | Guides checked                                                    |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Experiment modules, or routes/styles with an experiment name in their path | The corresponding `double-auction.md`, `emh.md`, or `judgment.md` |
| Demo code                                                                  | `demo.md` and the relevant experiment or shared guide             |
| Shared UI, entry, and room code                                            | `classroom.md`                                                    |
| Shared server code                                                         | `classroom.md` and `development.md`                               |
| Scripts, Actions workflows, dependencies, and runtime configuration        | `development.md`                                                  |

These changes also check all three READMEs. Editing one language of a README or a guide under `docs/guide/{ja,zh-CN,en}/` checks the other versions of that same document, including newly added guide topics. Deleting or renaming only one language warns; retiring or renaming all three guide versions together is allowed for documentation-only changes. Test-only changes, `AGENTS.md`, and archived source materials under `docs/upstream` are not treated as feature changes.

Run the same comparison locally after committing. Uncommitted edits are not included:

```sh
npm run docs:check -- --base origin/main --head HEAD
```

This is a changed-file reminder. It cannot assess translation meaning or accuracy, or determine whether a refactor needs documentation. Review the corresponding versions and links, and include necessary updates in the same PR. If no update is needed, explain why during review rather than making meaningless edits to silence the warning.

---

[Home](../../../README.en.md) · [Classroom guide](classroom.md) · [Double Auction](double-auction.md) · [Demo Model](demo.md) · [EMH asset market experiment](emh.md) · [Judgement under Uncertainty](judgment.md)

## Public Goods Games

The professor preset reads `PGG_FORMAL_APPROVAL_JSON`. The paired preset reads `PGG_PAIRED_APPROVAL_JSON`. Each requires `approved: true` and six nonempty fields, checked at creation, admission and launch. Keep institutional approval records outside the repository. `scripts/pgg-outcomes.py` and `scripts/verify-pgg-export.py` accept professor exports only. Run `node --import tsx --test tests/pgg-paired.test.ts` for the synthetic 100-seat paired protocol. [Rules and data](pgg.md)

Integrated research rooms check `PGG_INTEGRATED_APPROVAL_JSON` at creation, admission and launch. Run `node --import tsx --test tests/pgg-visibility.test.ts` to compare assignments, exchanges and participant displays from 70 to 100 participants. New exports use `config.pairedRevision = 2`. The `tests/pgg-integrated.test.ts` suite and `outcomes` cover legacy five-condition rooms.

## Matching

New Chen–Sönmez groups start with the `formal` profile at every size. Earlier groups that started with `practice` keep their stored rules. Each group saves its common draw at start under full information or at settlement under the other disclosure levels. Retries and exports use the stored draw. `node --import tsx --test tests/matching.test.ts` Experiment 2 stores robot_config per room and robot_state per participant. The server versions decisions and stores replayable round seeds. Tests are in tests/matching-robot.test.ts. [Rules and data](matching.md)

Only standalone Matching OSF rooms and demos support `regularityExtension`. Run `npx tsx scripts/generate-kojima-regularity.ts` to generate only the 120 extra questions and selection report. Run `npx tsx --test tests/matching-regularity.test.ts` to check original digests, replay, assignments and draws. Run `npx tsx scripts/generate-kojima-regularity.ts --akl` separately for the 40 A200 questions and their selection report.
