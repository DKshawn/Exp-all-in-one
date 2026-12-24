# Matching · Companies and applicants

[日本語](../ja/matching.md) · [中文](../zh-CN/matching.md) · [English](../en/matching.md)

Students see a notice when play resumes. Cancelling an early close in Chen keeps the current ranking and restores the original deadline or untimed setting. Kojima keeps choices separate by participant and task.

In [Combine experiments](classroom.md), select Matching and **Add another**. Choose Chen–Sönmez on one setup page and Kojima–Pathak on the other to run both with the same code. The ZIP contains a separate `matching.csv` with results for each experiment.

Teachers choose [student entry fields](classroom.md) when creating the room. Nickname and student ID are selected by default. The reentry PIN is off by default. If student IDs are disabled, CSVs use participant numbers. Disabled nicknames are blank.

In live Chen and Kojima rooms, progress syncs on reconnection or return to the tab. If a student receives no confirmation, the page checks the saved state and retries once only if the same step is still unanswered. Each read or submission times out after 8 seconds. Failed reads retry at increasing intervals. Keep the page open during verification. If the retry also fails to save your answer, the page prompts you to submit again. Teacher start and finish commands are never resent automatically.

Confirm the headcount and settings in Chen and Kojima. Cancel within the first five seconds or pause and resume after launch. Pauses block submissions and do not count toward response time. In Chen, early closure requires an extra confirmation with ten or more pending students. Cancel the ten-second countdown before expiry to restore the original time limit and keep submissions.

## Experiment 1 settings and flow

The waiting screen says “You are an applicant”. Once groups are assigned, the heading above the payoff table shows the student’s number, for example “You are Applicant 1”. This number stays the same for all three rounds. In the demo, the heading updates when you switch applicants.

Create a Chen–Sönmez room, let students complete the fields shown for this room, and choose **Group and start** when attendance is complete. The defaults are 150 applicants and seven companies per group. Choose group size (up to 5,000 seats) or group count. Each group contains a student, and robots fill vacant seats. Choose 2–150 companies, up to the group size. At the default size, A and B hire 12 and 13 applicants, and C–G hire 25 each.

Valid changes to grouping, company count, algorithm order, time limit and information disclosure save automatically after a brief pause. The page also attempts to save pending changes when you leave. You can choose **Save settings** even before anyone joins. Look for **Saved** to confirm, and retry before closing the page if saving fails. Saving leaves the room open without forming groups or starting the timer.

Re-enter the same live room to recover its settings. Each step in a series has its own settings. Creating another demo in the same browser restores the settings and resets simulated attendance and progress.

## Company types and information

In new rooms A (technical) and B (planning) are top-tier. All remaining companies are standard. For an odd applicant number displayed within the group, A has quality 40 and B 20. For an even number, A has quality 20 and B 40. Standard companies have quality 10 for everyone. Add an independent continuous uniform fit draw from 0 to 40 for each applicant–company pair and rank by the sum. The teacher’s settings explain these specializations and the odd/even rule. A standard company can rank first. With seven companies, the rank payouts are 16, 13, 11, 9, 7, 5 and 2 points. With up to 15 companies, ranks use distinct whole numbers based on these seven payouts, from 16 for first place to 2 for last. With 16 or more companies, first place pays the company count plus one. Each subsequent rank pays one point less, down to 2 for last place. In both the classroom and the demo, the hiring company pays the amount in the same table for all three rounds. Previously created rooms keep their original rules, including rooms still waiting to start. Historical results keep their original tables. [Original experimental design, §4.1](https://yanchen.people.si.umich.edu/published/Chen_Sonmez_JET_2006.pdf#page=10)

| Disclosure                       | Additional table                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Basic information only (default) | None                                                                                                                              |
| Add company priorities           | Each company has a column of applicant numbers in priority order, highest first. The order includes the common lottery tie-break. |
| Add other applicants’ payoffs    | Payoffs by applicant and company. Every cell shows points only.                                                                   |
| Full information                 | Company priorities appear above the applicant payoff table. Other applicants’ submitted rankings stay private.                    |

For **Full information**, the live and demo CSV files record `full` in `information_condition`.

## Round deadlines

Live rooms and the demo default to 120 seconds per round. Before starting, enter 1–86,400 whole seconds or select **Unlimited**. A warning appears with 30 seconds left. Teachers can use **Add 30 seconds** repeatedly for the current round. Older sessions already in progress without a timer remain untimed.

**Advance round** (**Close final round** in round three) shows how many students have yet to submit. Confirm to start the final 10 seconds. Students can still submit during this countdown. Extensions are disabled. This also works in untimed rounds. If 10 seconds or less remain, the original deadline stands. The room advances immediately when everyone submits. Live deadlines use server time and keep running while disconnected. The room catches up on reconnection. **End experiment** ends the whole session immediately without filling incomplete groups.

For each missing submission, a robot ranks all companies from highest to lowest points for that seat. Drafts are ignored. A hire occupies a place and the student earns zero for that round. The student resumes next round with the same number, preferences and lottery order. Attendance and results distinguish timeouts from teacher cutoffs.

## Submissions and results

Students in a live room can submit rankings simultaneously, even within the same group. Each group is graded once its rankings are in. The whole class advances when all groups finish or the deadline passes.

**Submit ranking** changes to **Submitting…** immediately. After two seconds, the page asks you to wait if processing is still underway. Keep the page open while it shows **Checking your submission…**. Once saving is confirmed, you see **Submitted**. In both live rooms and demos, the confirmation includes the submitted round number if the screen changes immediately.

In live rooms and demos, drag the three items under **Algorithm order**. From left to right they represent rounds 1, 2 and 3, initially Boston, DA and TTC. You can also tap an algorithm and then its destination, or focus an algorithm and use the left and right arrow keys. Press Esc to cancel a drag or selection. All groups follow the same order.

At the start each group draws its applicant-to-role pairing and one lottery. Each round starts with an empty ranking and the current algorithm’s rules. Students may list one or more companies. Only listed companies can hire them, and being unmatched earns zero. Robots submit their full true ranking each round. The room advances when all groups submit or the deadline passes. All three results are released together. Ending early preserves submissions and any completed group-round allocations.

The dashboard separates student submissions from auto-filled rankings by algorithm. Mean list length, complete truthful reports and truthful first choices use only students’ own submissions. Mean actual points includes zeros for missed submissions. Stability and efficiency use the full allocation, including robot and auto-filled seats. Select ⓘ next to **Stable groups** to see how the count works. The denominator counts groups with a completed allocation for that algorithm. The numerator counts those with no blocking pairs. In classroom rooms the teacher’s attendance table shows the student ID or participant number and whether each of the three rounds has started, whether the student submitted and why any ranking was auto-filled. Rejoining uses the same row. Robot seats are excluded from attendance. The CSV contains one row per seat per started round, with the algorithm, information condition, role, nickname, company types, payoffs, ranking, length, hire and points. The order of selected firms can be truthful even when the list is incomplete. By default, teacher CSVs for Chen and Kojima store `student_id` and `nickname` separately. Attendance CSV lists each student once. Robot identity cells in result files are blank. When a group finishes a round, the teacher’s individual hires table shows the group, applicant number and student ID or participant number. Robot seats are labeled **Robot** and a missing entry appears as **—**. Students see only their own outcomes after the experiment ends. Existing single-submission rooms retain their original protocol and exports.

The results CSV records `submission_status` as `submitted`, `timeout`, `teacher_forced`, `robot` or `not_submitted`. Only timeouts and teacher cutoffs set `auto_filled` to true. Their combined count per group and round is `group_timeout_count`. Auto-filled rows retain the ranking used for matching, with truthfulness measures, submission time and response time blank. `response_time` measures seconds from round start to the student's submission. Once the experiment ends, `matching_points` records the original match payoff and `actual_points` the student's earnings. The latter is blank for regular robots. The existing `points` field records student earnings or the match payoff for regular robots.

## Experiment 2 · Kojima–Pathak｜Large Matching Market Theory

Kojima–Pathak uses score cutoffs throughout nine markets, with four rounds each (36 total) or three in Short (27 total). Instructions precede six quiz questions, two unpaid practice rounds and the main rounds. Select **Next** to start the first practice round with the guide open. In live rooms and demos, **Screen tour** is available only on the decision and result screens of both practice rounds.

In Kojima score-cutoff rooms, teachers can download Session CSV, Interactions CSV and Practice CSV alongside the original CSV. Live rooms automatically send browser activity counts separately. The demo keeps them in browser memory only.

Session records include configuration, completion, the build observed at collection and bank SHA-256 hashes. Each interaction segment records estimated device class, viewport, input and scroll counts, hidden time, reloads and browser network events. Key contents are never recorded. Reentries are estimated from observed sessions. Network failures can leave gaps. Join on room and participant. For decisions, filter stage=decision and aggregate by round because reloads can produce several segments. Practice has one row per practice submission.

Standalone Kojima–Pathak OSF rooms and demos offer three choices under **Extension**. None (36 rounds) is the default. KP regularity gives 48 rounds and KP + AKL gives 52. The core and extension each have one independent draw. The feedback chart keeps its 0–100 scale and doubles the height of the plotting area. **Show payment at the end** defaults to on and retains its setting when the extension changes. In A200, “Listed your firm” shows “✓ All 180”.

For cutoff decisions, the current selection and confirmation button stay at the bottom of the screen. Each round opens at the top. On phones, the listing status stays at the top as you scroll through cutoffs. On phones and computers, select a bar in the feedback chart to see the score for that cutoff.

Select the option during setup. Custom plans and experiment series exclude it. The original question order, practice and draw stay unchanged. After the round 36 result, select **Next** on the extension notice. C20, C50 and C200 have 20, 50 and 200 firms and equally many applicants. AKL adds A200 with 200 firms and 180 applicants. Each market lasts four rounds and all applicants list all firms. Zero-based arrival index modulo 6 (three markets) or 24 (four markets) selects the order. The core bank and same-size S market rotation apply.

When enabled, the extension completion screen shows both drawn rounds and scores, plus the core bonus. Turning it off hides the payment section. The teacher payment sheet remains disabled for extensions. Teacher amounts cover the original 36 rounds only. In the results CSV, `phase` is `core` or `extension`, `extension_order` is 0–5 / 0–23, `extension_block` is 1–3 / 1–4 and `ext_notice_ms` measures time on the notice in milliseconds. The draws are `paid_round_core` (1–36) and `paid_round_ext` (37–48 / 37–52). Calculate the extra payment separately from the latter row’s `payoff`. Yen fields stay blank for extension rows. `M` counts applicants. Use JPY 4 per additional point.

In new rooms and demos, the first unpaid practice shows how a high cutoff can leave a position vacant. The second shows how raising the cutoff can improve the score. Existing rooms keep their original practice. Change Participant number (default 1) during setup, while waiting or while answering in the demo. Higher numbers add participants and simulate earlier rounds for them. Switching shows the selected participant’s progress. Submitted answers and current drafts stay with their original participant.

New rooms and demos balance question positions within each market while preserving the bank, groups and market order. Across the first 40 arrivals in Standard or 30 in Short, each selected question appears once in each position. No two of the first 90 arrivals receive the same question at the same round number. The schedule repeats every 90 arrivals. Existing rooms retain their original order.

Each participant runs a single-slot receiver (called a firm in job context or receiver in neutral context). All n − 1 other receivers and all n applicants are truthful computer robots under applicant-proposing DA (SOSM). Valuations are independent uniform integers from 1 to 100 with hidden random tie-breaking; your round score equals the finalized applicant’s valuation (0 if unmatched).

In Custom, the quiz and practice can be disabled separately. Incorrect answers clear the selection. Both practice markets have 30 firms and 30 applicants, with list limits of 10 then 30. Confirm the market conditions before each block. The chart includes all applicants. Stripes and a question mark indicate an undisclosed listing count. A check mark means everyone listed you. Choose a cutoff from 0 to 95 in steps of five or decline everyone. Every result shows listing coverage and the scores for all choices.

For zero-based arrival index i, the sequence is (i mod 18) + 1 and the bank is (i mod 10) + 1. Short uses the first three questions per set.

Kojima live rooms and demos default to Custom with an editable 30 JPY per point and payment display off. The OSF preset draws one of 36 main rounds uniformly, calculates the Matching bonus separately at 8 JPY per point and shows it by default. Round numbers on the completion screen wrap to fit the screen. The last row starts at the left and keeps the same spacing as the rows above.

OSF fixes the job context, six quiz questions, two practice rounds and nine markets of four rounds. Round the bonus up in units of 1,280/12 JPY, then to the nearest yen (72 points pays 640 JPY).

In standalone Kojima rooms and demos, enter only the participation fee in the payment sheet. The total is the Matching bonus plus the participation fee. The payment CSV includes both amounts and their total. The fee is temporary. Incomplete participants have blank totals.

`payment_plan`, `raw_matching_yen`, `matching_units`, `paid_yen`.

Create a two-part series with Senior pilot followed by Kojima–Pathak OSF. After PGG, select Next experiment and open Combined payments on the Matching teacher screen. Shared participant IDs link the independent bonuses. The participation fee is added once (default 90 minutes, 1,920 JPY). Adjust attendance in five-minute increments. Once all rows are complete and verified, save the sheet and download the payment CSV. Incomplete runs, unmatched IDs and withdrawals produce a review CSV with blank totals for affected rows. The saved attendance time and itemized payments belong to this series. Independent demos do not share a roster.

Configure every demo before starting the series. PGG Pilot and Matching OSF share simulated participant IDs. PGG fillers are excluded from Matching and the payment sheet. Export the demo sheet as CSV before reloading the page, which resets progress and the sheet.

In live and demo PGG Pilot → Matching OSF series, keep the page open when the red reminder appears after the PGG survey. If you accidentally close a live room, rejoin with the original room code and student ID under the default settings. Enter your original PIN if enabled. Confirming withdrawal in PGG prevents reentry. The series omits the PGG debriefing. With **Show payment at the end** enabled, once everyone finishes Matching each student sees one table with their two bonuses, one participation fee and the total. The selected Matching round and conversion details are omitted. Estimates update to confirmed amounts when the instructor saves the sheet.

| ID    | n    | k    |
| ----- | ---- | ---- |
| S10   | 10   | 10   |
| S20   | 20   | 10   |
| S50   | 50   | 10   |
| S200  | 200  | 10   |
| L10   | 2000 | 10   |
| L50   | 2000 | 50   |
| L100  | 2000 | 100  |
| L200  | 2000 | 200  |
| L2000 | 2000 | 2000 |

The CSV contains one row per participant per main round. Block introduction time appears on the first row of each block. Timeout means reaching the reminder threshold (90 seconds by default). Participants can still submit. Quiz attempts include zero-based options, attempt order and elapsed seconds.

`arrival_index`, `sequence_id`, `bank_id`, `block_index`, `round_in_block`, `market_id`, `seed`, `score_cutoff`, `cutoff_reject_all`, `payoff`, `baseline_payoff`, `gain`, `cf_cutoff_0` … `cf_cutoff_95`, `candidate_count`, `intro_ms`, `rt_ms`, `result_viewed_ms`, `timed_out`, `quiz_attempts`.

[Kojima & Pathak (2009)](https://doi.org/10.1257/aer.99.3.608) · [0 / 25 / 50 / 75 / 95](../../experiments/kp-bank.json)
