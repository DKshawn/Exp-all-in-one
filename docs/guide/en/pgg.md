# Public Goods Games

[日本語](../ja/pgg.md) · [中文](../zh-CN/pgg.md) · [English](../en/pgg.md)

After a cancelled start, students still working on preliminary tasks see their partial answers and a prompt to continue. Students who submitted see confirmation and wait without submitting again.

In [a series](classroom.md), every experiment needs an available seat, including Public Goods Games. Each protocol keeps its participant and start requirements. In the ZIP, `results.csv` contains individual results for settled rounds.

Teachers choose [student entry fields](classroom.md) when creating the room. Nickname and student ID are selected by default. The reentry PIN is off by default. If student IDs are disabled, CSVs use participant numbers. Disabled nicknames are blank.

Teachers create a pilot or research room in Public Goods Games. Consent is handled separately for every preset. Students enter the room code, complete the fields shown and select **Join room**. Students who withdraw cannot rejoin.

Teachers can download **Attendance CSV** and **Individual results CSV**. By default, the latter lists each student’s ID, nickname, contribution and score for each settled round. Other group members still see only aliases.

Daily cleanup removes PGG demos and their related data more than seven days after creation. It preserves formal and practice rooms and demos using the Pilot preset. Opening a removed demo returns you to setup. A demo must be older than 168 hours. Activity does not extend the deadline. Locked rooms wait until the next run.

Set a dedicated `CRON_SECRET` in Vercel Production. Vercel schedules `/api/cron/pgg-demos` daily at 18:00 UTC (`0 18 * * *`), during the 03:00 hour the next day in Japan. If the secret is missing, the job deletes nothing.

Before launch, check completions, unfinished tasks, withdrawals and the applicable capacity, standby or robot counts. Select **開始を取り消す** during the start countdown to return to waiting and keep pre-task answers. Group assignments lock when round one starts.

## Instructions

The Japanese tour starts on admission. It uses examples on the same decision and results screens as the main rounds. Each step highlights one area and shows a tip beside it. Dimmed controls are inactive. Select × or press Esc to pause, then select 説明を再開 to resume at the same step. The first of four steps lets you try allocating 0–20 points and shows the decision time limit for the main rounds. The next three steps cover each group member’s allocation, your score and its formula, and what happens next. You can go back and change the example. Reloading the same tab restores your step and example. The example stays in the tab and clears when you finish. It never reaches the server or counts toward practice, payment or exports.

Professor has two practice rounds after the tour. In Senior and Integrated, each student selects **理解問題へ** at the end of the tour to answer the quiz immediately. The first student to finish the tour starts a shared timer. Students still on the tour see the time remaining and **説明を終える**. Everyone has the same deadline. Teachers can see how many students are still on the tour.

## Marginal per capita return (α)

Set α before starting a demo or when creating a room. It defaults to 0.4. Values start at 0.21 in steps of 0.01 and can equal or exceed 1. Each point contributed to a five-person group returns α points to each member and 5α points to the group. At α = 1.2, keeping 10 points and pooling 26 points across the group gives you 41.2 points.

The rate stays fixed throughout the room. The tour, practice, quiz and explanations, pre-task and main rounds all use it. The research JSON records it in `config.alpha`. Older rooms without the setting use 0.4. Demo progress is saved separately for each rate.

## Timing

Demos, pilots and research rooms share **Timing (s)**. Enter whole seconds from 1 to 3600. The durations below are defaults. Set the decision and feedback times for all rounds. Senior, Senior pilot and Integrated also support custom forecast and group notice times. Each forecast defaults to 30 seconds. Once the demo checks for saved progress, you can adjust settings and start or resume the session.

In pilot and research rooms, participants can submit contributions and forecasts in parallel. The server checks its clock and rejects submissions while paused or at or after the deadline. Each round records only the first accepted contribution and the first accepted forecast per participant. Retries cannot overwrite them.

Open **Setup & rounds** to change the countdown. Senior and Integrated also offer quiz and pre-task times. All countdowns show the remaining seconds in red for participants and teachers. In Senior and Integrated, the quiz and the one-time task (1回だけの課題) also show a bar that shrinks in proportion to the time remaining. The bar and seconds freeze together when paused and stay at the top as participants scroll. The Professor quiz is untimed. The teacher can complete the collective review after the quiz limit. Late pre-task submissions are accepted and flagged. Select a round to adjust any stage that occurs in it. For example, set decisions to 30 seconds and round 9 to 45 seconds. Round 10 still allows 30 seconds. Clear an individual field to inherit the shared time. **Reset times** clears all timing changes.

The estimate includes the countdown and all main rounds, excluding setup, practice and pauses. The schedule is fixed at room creation. The tour, clocks and exports use the same times. The export records individual changes by round in `config.timing.overrides`. Existing rooms keep their original defaults.

In Professor, both practice rounds use the main round layout. Markers 1 and 2 sit at the left of the progress strip with the current round highlighted. Practice is untimed, unpaid and recorded separately. Choose an allocation, review the result and select 次のラウンドへ to continue.

## One-round task and results

In 1回だけの課題, question 1 asks how many of the 20 points to put in the group account without knowing what the other four members will contribute. Question 2 lists eleven responses in a single column, one for each possible mean contribution from 0 to 20 in steps of two. Senior and Integrated require both questions and include the score in payment. In Professor, the teacher can enable each question separately. Responses determine participant types.

The shared 0–20 panel stays to the right of the questions on a computer. On a phone it moves directly below the active row, highlighted in green. Choosing a score selects the next unanswered row. Select any completed row to revise it. Once all rows are complete, select 回答を確定 to submit.

Wait for group assignment after submission. The first round announces that groups are ready. Your label is 「あなた」. Peers initially appear as 「メンバーA」 through 「メンバーD」. The first practice and main rounds show dashes for previous scores and contributions. Other members’ choices remain hidden until settlement. The results show the calculation on one line, for example at the default rate `30 = (10) + 0.4 × (50)`. Each operator (`=`, `+`, `×`) is centered in the gap between its two operands. The second line identifies your score, your individual deposit and the group account total directly below each value. The bar chart shows how much each group member put into the group account. Zero contributions appear as 0.

## Monitoring progress on the teacher page

The participant table (参加者の進捗) lists participants in entry order and supports filtering by group. Only an authorized teacher for that room can see the student ID entered at admission. Missing IDs show “—”. The demo teacher view uses the same layout with simulated student IDs starting at D000001 in entry order. IDs stay with participants across group changes. The demo retains view switching, pause and resume, stage skipping and early exit.

The stage column (段階) tracks each participant through instructions, practice, the quiz, the pre-task, waiting to start, play, the survey and completion, as applicable. During play it shows the round number and whether that participant has submitted a forecast or contribution.

The quiz column (理解問題の正答率（直近）) shows the latest saved attempt as a percentage and a count, such as “80%（4 / 5）”. A participant with no saved attempt shows “未提出”. The Professor protocol saves only fully correct attempts. Passing requirements are unchanged for all presets.

Under round results (ラウンド別結果) on the same page, select a round and group to review membership, submissions, missing responses, withdrawals, contributions and scores for that round.

## Senior pilot with automatic robot seats

Select **先輩案 Pilot（自動補充）** under **実験プリセット** for a practice room or [demo](https://exp-all-in-one.vercel.app/pgg/demo?preset=senior-pilot&size=13). The admission limit defaults to 100 people and accepts 1 to 5,000. You can start before the room fills. Demo turnout includes the operator and ranges from 1 to 100, with a default of 15.

New Senior pilot rooms pay 0.25 JPY per main point, 1 JPY per pre-task point and 10 JPY per correct forecast. The PGG subtotal rounds up in units of 1,280/12 JPY and then to the nearest yen, capped at four units (427 JPY). Robots receive no payment.

Create a two-part series with Senior pilot followed by Kojima–Pathak OSF. After PGG, select Next experiment and open Combined payments on the Matching teacher screen. Shared participant IDs link the independent bonuses. The participation fee is added once (default 90 minutes, 1,920 JPY). Adjust attendance in five-minute increments. Once all rows are complete and verified, save the sheet and download the payment CSV. Incomplete runs, unmatched IDs and withdrawals produce a review CSV with blank totals for affected rows. The saved attendance time and itemized payments belong to this series. Independent demos do not share a roster.

Configure every demo before starting the series. PGG Pilot and Matching OSF share simulated participant IDs. PGG fillers are excluded from Matching and the payment sheet. Export the demo sheet as CSV before reloading the page, which resets progress and the sheet.

In live and demo PGG Pilot → Matching OSF series, keep the page open when the red reminder appears after the PGG survey. If you accidentally close a live room, rejoin with the original room code and student ID under the default settings. Enter your original PIN if enabled. Confirming withdrawal in PGG prevents reentry. The series omits the PGG debriefing. With **Show payment at the end** enabled, once everyone finishes Matching each student sees one table with their two bonuses, one participation fee and the total. The selected Matching round and conversion details are omitted. Estimates update to confirmed amounts when the instructor saves the sheet.

1. The pre-task starts once at least one person is present and everyone present passes the quiz. If time runs out, the teacher can complete the class review.
2. Once everyone still participating submits the pre-task, select **この人数で開始する**. Withdrawn participants do not count. The timer defaults to 300 seconds. When it expires, the room stays open for late submissions. If at least one person has submitted, you may select **完了者のみで開始**, check how many people will be excluded, select **次へ**, then confirm the exclusion count again to start. If the counts change, review them again. Excluded students cannot join the main rounds by signing back in.
   Robots bring the total to a multiple of ten. With 13 participants the room adds seven robots. With 20 it adds none. There is no standby lottery. In the demo, **回答例で開始** fills the unfinished pre-task with sample answers.
3. The initial assignment distributes robots as evenly as possible across groups of five. Groups play in pairs. The pilot retains Senior’s 24 rounds, six forecasts and visible departing labels. Exchanges happen at rounds 9 and 17. Two groups exchange with each other twice. With four or more groups, the second exchange uses new partners.

The tour explains that robots may participate. Each robot uses the room seed to draw independent uniform integers from 0 to 20 for the pre-task, forecasts and contributions. Robots participate in scoring and exchanges. Teachers can see how many seats were added and identify robot seats. Attendance and individual results CSVs, survey progress and payments cover people only. The JSON export records launch counts in `config.humanCount` and `config.robotCount`. Robot seats and their round records carry `robot: true`.

## Senior and Integrated

| Preset              | What participants see at an exchange                                                                                                    | Research approval              |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Senior (先輩案)     | The previous table identifies the departing member. Stayers keep their letters. New members receive E and then F.                       | `PGG_PAIRED_APPROVAL_JSON`     |
| Integrated (統合案) | No row identifies the departing member. The system randomly reassigns A–D at each exchange and hides the correspondence between rounds. | `PGG_INTEGRATED_APPROVAL_JSON` |

Both use groups of five and 24 rounds. New rooms have no fixed groups or practice rounds. Approval fields match Professor. Existing rooms retain their original rules.

### Preparation and launch

1. The five-question quiz defaults to six minutes. In question 3, students enter their payoff when nobody contributes to the group account (20 points). Question 5 asks how much goes into the group account after a timeout. The other four questions shuffle choices for each participant and keep that order through reloads and retries. Students can read explanations and try again. Those who pass wait for the others. The pre-task starts automatically for the whole class when at least 70 participants are present and everyone present has passed. If time runs out, the teacher reads the explanations aloud and selects **全体解説を完了**. Everyone then proceeds together, including students who have yet to pass.
2. The one-round task defaults to five minutes. The system flags late submissions. Question 2 covers eleven separate scenarios. One randomly drawn person per initial group uses the conditional table with linear interpolation. The other four use question 1. Results appear at the end. Students joining for the first time during the pre-task finish the tour and pass the quiz before taking the pre-task. The shared deadline stays the same.
3. Capacity is 70–100, default 100. At least 70 participants must complete the pre-task and remain. Wait for everyone or the time limit. Excluding unfinished participants after timeout requires two confirmations. Form up to 20 groups of five. Draw the remaining zero to four people at random from all eligible participants. Each waits and receives ¥1,500. Incomplete participants have no automatic fixed payment. Confirm again if counts change.

### Exchanges and forecasts

The countdown lasts 10 seconds. Each decision lasts 30 seconds and results last 10 seconds. Rounds 8, 9, 12, 16, 17 and 20 use the same 30-second forecast of the other four members’ mean contribution. Rounds 8 and 16 give no advance warning. In rounds 9 and 17 a five-second notice announces one replacement per group. Participants see the previous table before forecasting, then allocate. The table stays visible during the forecast. Movers see a personal notice and the destination group’s previous table. The new member’s contribution is blank. Participants never see the selection reason during play. The chart puts the viewer first and sorts peers by letter. Decision screens show the previous result.

Within each group, L has the lowest total over the previous four rounds, with random tie-breaking. Draw M randomly from the remaining four. The other three are the core. Pair all groups if their number is even. If odd, form one directed cycle of three and pair the rest. Avoid repeating a destination at the second exchange. Randomly assign L, L, M in the first cycle and L, M, M in the second.

With P pairs, LL and MM each receive P/4 rounded to the nearest integer. The others receive LM. Round exact halves up at the first exchange and down at the second. With 100 participants, LL, LM and MM receive 3, 4 and 3 pairs first and 2, 6 and 2 next. With 95–99 participants, there are eight pairs and one cycle of three.

### Payment and data

On timeout the system uses the previous contribution, or zero in round 1. After two consecutive disconnected rounds, it uses the rounded mean of up to four previous contributions starting next round. Manual input resumes the round after reconnection. The data distinguish deliberate zeros, timeouts, automatic entries and withdrawals. Unanswered forecasts remain blank.

The following rates exclude new pilot rooms. After round 24, two optional questions ask how movers were selected and whether and why the participant changed their contribution. Participants may skip without affecting payment. The teacher confirms closing the survey to release payment and the debrief. Pay ¥2 per main point, ¥5 per pre-task point and ¥10 per prediction within one point. Round only the total. Participants who withdraw receive the settled portion. Attendance fees and actual disbursement are separate.

Research JSON includes `config.pairedRevision` set to 2 and `revealDeparture` for the visibility condition. Each round’s viewer ID and `letters` map identify the labels each viewer saw. The `allocation` records include unit number and order, source and destination, types, movers and each viewer’s exchange table in `displays`. The `participants` records include waiting reasons, fixed payments, option order, answers and survey. A null `survey` means the participant declined. A missing field means no submission.

## Professor protocol (default)

In research rooms and the demo, students allocate 20 points between an individual account and a group account each round. They select the points for the group account and keep the rest in their individual account. Both practice rounds use peer contributions of 1, 3, 5 and 7. Participants review each result, answer both comprehension questions correctly, then complete the enabled single pre-choice and/or the 11-entry conditional schedule (peer means 0, 2, …, 20). Only Demo permits skipping preparation. Practice points are separate from research rounds. The comprehension questions show the payoff formula. Each pre-choice picker shows all values from 0 to 20 at once. The result shows the calculation under the participant’s score, and personal history displays contributions and scores as numbers.

In research rooms and the demo, a centered countdown (10 seconds by default) follows grouping. The full answer window for round 1 starts when it ends. Reloading shows the remaining time.

The standard is 150 seats, groups of five and 24 rounds. Pilots and demos support 30–150 seats in steps of 30 and 1–24 rounds. One click submits an integer from a 20-point endowment. Payoff is 20 − own contribution + α × the five-person total. Each decision and feedback phase lasts ten seconds. Unanswered is null, intentional zero is 0, and withdrawal has a separate status. Any missing contribution leaves the group total, mean and all five scores undefined. Pause freezes the remaining time.

Type is based first on the single pre-choice, otherwise the conditional mean. Low is ≤4, high ≥16; both measures disabled yields unknown. The following settings are provisional. At R9 each fixed island of six original groups is ranked by pre-measured low counts, then observed contributions in R1–6 (optionally R1–8), and adjacent groups are paired. The three pairs randomly receive ABC and X/Y roles. The first protected seat of each original group and withdrawn seats cannot move. A swaps one low from X with one high from Y; B swaps random eligible seats; C stays fixed. If either pool is empty, neither moves and allocation is retained. AAA/BBB/CCC are pilot alternatives. Only movers change anonymous IDs. There is no second exchange.

At the start of round 9, every member of a group that exchanged participants sees a notice in the center of the screen, in both research rooms and the demo. It shrinks into place below the round progress bar. Participants can submit while it is visible. With reduced motion enabled, the notice appears directly below the progress bar.

Teachers can download the research JSON. Students receive their own history and the last settled group’s anonymous feedback. Teacher JSON contains configuration, practice, pre-measures, pools, allocation and person-round records, without student IDs, nicknames, PINs or session credentials. New entries have `consentMode` set to `external` and an admission time in `joinedAt`. Both `consent` and `accepted` are `null`. Existing consent versions and acceptance times are preserved. The export sets `config.consentVersion` to `null` for rooms with only external entries and `mixed` for rooms with multiple versions or a mix of external and earlier entries. Payment, withdrawal handling, thresholds, islands, primary contrasts and H1 definitions await research confirmation.

The teacher’s demo list opens **Experiment settings** with Professor selected by default. Choose **View instructions** to create the demo room and start the tour. Use **Back to settings** to change the selection. The room has one user and 29 simulated seats by default. Demo rooms are excluded from research room management and research exports.

The server-only `PGG_FORMAL_APPROVAL_JSON` must contain `approved: true` and six nonempty fields. The server checks approval when creating a research room, admitting new students and starting the experiment. Keep institutional approval records outside the repository.

`responsible`, `ethics`, `payment`, `contact`, `retention`, `withdrawal`.

From the repository root, run `python scripts/pgg-outcomes.py export.json` on the anonymous research export to generate the provisional descriptive H1 table. Each row retains the original assignment, the first observed voluntary zero in R9–16 and whether that window is complete.
