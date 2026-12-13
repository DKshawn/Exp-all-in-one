# Public Goods Games

[日本語](../ja/pgg.md) · [中文](../zh-CN/pgg.md) · [English](../en/pgg.md)

Teachers select Public Goods Games to create a pilot or research room. All three presets currently omit the consent screen because the study team handles consent separately. Students enter the six-character room code at the platform entrance and provide their individual ticket. After validation, selecting 実験説明へ uses the single-use ticket and reserves a seat.

## Instructions

The Japanese tour starts on admission. It uses examples on the same decision and results screens as the main rounds. Each step highlights one area and shows a tip beside it. Dimmed controls are inactive. Select × or press Esc to pause, then select 説明を再開 to resume at the same step. The first of four steps lets you try allocating 0–20 points and shows the decision time limit for the main rounds. The next three steps cover each group member’s allocation, your score and its formula, and what happens next. You can go back and change the example. Reloading the same tab restores your step and example. The example stays in the tab and clears when you finish. It never reaches the server or counts toward practice, payment or exports.

Professor and Integrated proceed to two practice rounds. Senior proceeds to comprehension questions. Teachers see how many participants are viewing the tour. If the instructor starts the shared Senior quiz while a participant is reading, the tour displays the remaining time and an 説明を終える button.

## Timing

Demos, pilots and research rooms share **Timing (s)**. Enter whole seconds from 1 to 3600. The durations below are defaults. Set the decision and feedback times for all rounds. Senior and Integrated also support custom forecast and group notice times.

Open **Setup & rounds** to change the countdown. Senior and Integrated also offer quiz and pre-task times. All countdowns show the remaining seconds in red for participants and teachers. In Senior and Integrated, the quiz and the one-time task (1回だけの課題) also show a bar that shrinks in proportion to the time remaining. The bar and seconds freeze together when paused and stay at the top as participants scroll. The Professor quiz is untimed. The teacher can complete the collective review after the quiz limit. Late pre-task submissions are accepted and flagged. Select a round to adjust any stage that occurs in it. For example, set decisions to 30 seconds and round 9 to 45 seconds. Round 10 still allows 30 seconds. Clear an individual field to inherit the shared time. **Reset times** clears all timing changes.

The estimate includes the countdown and all main rounds, excluding setup, practice and pauses. The schedule is fixed at room creation. The tour, clocks and exports use the same times. The export records individual changes by round in `config.timing.overrides`. Existing rooms keep their original defaults.

In Professor and Integrated, the two practice rounds use each preset’s main decision and results screens. The header shows 練習 and the current round. Markers 1 and 2 sit together at the left edge of the progress strip. The allocation buttons, score calculation and personal history stay in the same places. In Integrated, participants can see the previous round’s anonymous allocations during the second decision and switch between both rounds on the results screen. Practice is untimed. Participants advance after reviewing the results. Practice records are separate and do not count toward payment.

## One-round task and results

In 1回だけの課題, question 1 asks how many of the 20 points to put in the group account without knowing what the other four members will contribute. Question 2 lists eleven responses in a single column, one for each possible mean contribution from 0 to 20 in steps of two. Senior and Integrated require both questions and include the score in payment. In Professor, the teacher can enable each question separately. Responses determine participant types.

The shared 0–20 panel stays to the right of the questions on a computer. On a phone it moves directly below the active row, highlighted in green. Choosing a score selects the next unanswered row. Select any completed row to revise it. Once all rows are complete, select 回答を確定 to submit.

After submission, the waiting screen explains that random grouping follows once everyone has answered. The first main round announces that groups are ready. Only groups whose members actually change receive a message with the round number and a change notice. Fixed groups are told that their membership is unchanged when only the aliases are updated.

The results panel labels you 「あなた」 and the other four members 「メンバーA」 through 「メンバーD」. Letters follow anonymous IDs for that round, regardless of contribution rank. After an ID reset, a letter may refer to a different person. The first practice and main rounds show dashes for previous scores and contributions. Other members’ choices remain hidden until settlement. The results show the calculation on one line, for example `30 = (10) + 0.4 × (50)`. Each operator (`=`, `+`, `×`) is centered in the gap between its two operands. The second line identifies your score, your individual deposit and the group account total directly below each value. The bar chart shows how much each group member put into the group account. Zero contributions appear as 0.

## Integrated protocol (統合案)

Select 統合案（5条件） when creating a teacher room or **Integrated (5 conditions)** on the separate [demo settings page](demo.md). This preset defaults to 150 seats and also supports 100. Research rooms use a dedicated `PGG_INTEGRATED_APPROVAL_JSON` with the same approval fields as the professor preset. Participants play in groups of five. When everyone has reviewed two unpaid practice rounds, the instructor starts the same five-question quiz as in Senior. The pre-task, 24-round timing, six forecasts, timeout and disconnection rules, points and payments follow the senior protocol below.

Senior and Integrated use the heading 「このメンバーでの最後のゲーム」 only for the round 8 prediction of the other four members’ average contribution. In rounds 9 and 17, every member of a group that exchanged participants sees 「新しいメンバーでのゲーム」 and predicts the other four members’ average contribution in the new group. Fixed groups in those rounds and all groups in rounds 12, 16 and 20 see 「他の4人の予想」. Integrated selects fixed groups after round 8, so participants who later remain in fixed groups also see the round 8 message.

After round 8, rank groups by mean allocation in rounds 5–8, breaking ties randomly. Draw one fixed group C per consecutive block of five and randomly pair all other groups across blocks. In each group, L is the lowest four-round average using effective allocations, with random tie-breaking. Draw M from the other four. The remaining three form the core, including in C. Before round 17, repeat candidate and core selection using rounds 13–16. Keep C fixed and avoid previous partners when pairing the others.

| Seats | Each of LL, LM, ML, MM | Fixed C  | Pairs sending both L, mixed, both M |
| ----- | ---------------------- | -------- | ----------------------------------- |
| 150   | 6 groups               | 6 groups | 3, 6, 3                             |
| 100   | 4 groups               | 4 groups | 2, 4, 2                             |

The first letter is outgoing and the second incoming. Before forecasts in rounds 9 and 17, refresh all aliases and tell each group whether its membership changed. Participants can review their own last three rounds of anonymous group results, including their former group on a move. They cannot see the new group's earlier records or a crosswalk between aliases. The teacher and demo teacher dashboards show each group's condition by round.

Teacher JSON includes `allocation` with the block, partners, candidates, three core IDs, ties, candidate gap, active zero counts and movements. `outcomes` reports the two exchanges separately. The primary comparison uses rounds 10–12 versus 5–8 and separates round 9. Follow the first core through round 16. The second comparison uses rounds 18–20 versus 13–16, separates round 17 and treats 21–24 as exploratory. The outgoing effect is [(LM − MM) + (LL − ML)] ÷ 2. The mean of the four exchange conditions versus C includes the effect of the notice.

A transition requires four actively submitted positive baseline choices averaging over 4 and at least two active zeros in the three response rounds. Timeouts and automatic entries count for settlement and average allocations only. Indeterminate transitions have lower and upper bounds. Individual prediction deviations and persistence are included. The `newZeros.onlyL` breakdown covers groups where only L actively chose zero at least twice at baseline. For the first exchange, `anyZero9To16` flags any active zero in rounds 9–16 among core members averaging over 4 at baseline. Estimates are descriptive for one session. Inference must account for pairs and sessions.

Pilot and demo rooms also offer 20, 25 or 30 seats for workflow checks. Four groups exchange and 0, 1 or 2 stay fixed, respectively. The full set of conditions is not guaranteed, so five-condition contrasts are omitted. After round 24, participants may answer two optional perception questions or skip them before debriefing. Pilot instructors see completion counts before releasing payment and the debrief.

## Senior proposal (100 seats, two exchanges)

Select the preset when creating a room. In a demo, choose **Senior (2 exchanges)** on the **Experiment settings** page. The paired demo has one operator and 99 simulated seats. The preset is fixed at creation. Rooms without a stored preset resume the professor protocol. Formal paired rooms require their own `PGG_PAIRED_APPROVAL_JSON` with the same six approval fields.

The teacher starts a five-question quiz. For questions 1 and 2, participants choose between two score calculations. For question 3, they enter their score as a number assuming everyone keeps all 20 points in their individual accounts. Questions 4 and 5 cover membership changes and timeouts. Wrong answers receive explanations and attempts are recorded. After the quiz limit (six minutes by default) the teacher can advance unfinished participants following a collective explanation.

The whole room begins the pre-task (four minutes by default) after everyone passes or the teacher completes the collective explanation. The instructions explain that the score counts toward payment and the computer will later randomly select which responses to use. Participants should enter their preferred allocation in every field. The provisional review setting accepts late submissions and flags them for export. Launch waits for complete responses from all 100 seats. Both the single allocation and eleven conditional responses are required. In each original group, one random seat uses its conditional schedule, linearly interpolated at the other four seats’ mean single allocation. The other four use their single choices.

Each of 24 rounds allows 30 seconds for allocation and 10 seconds for feedback. R8/9/12/16/17/20 have a 15-second prediction before allocation. At R9 and R17 everyone sees the same five-second notice before prediction and receives a new anonymous ID. The chart then reassigns the letters A–D. Each group identifies the lowest four-round mean L (random ties), a random M among the other four, and three core members. Ten random pairs receive three LL, four LM and three MM assignments. Every group exchanges one seat. The second exchange excludes first-exchange partners.

An unanswered allocation carries forward the previous effective value, initially zero. After two consecutive decision windows without participant contact, automatic input starts the following round using the rounded mean of up to four preceding rounds. Input resumes the round after reconnecting. Explicit zero, timeout, automatic entry and withdrawal are recorded separately. An unanswered prediction remains missing.

PGG earnings comprise 2 yen per main-round point, 5 yen per pre-task point and 10 yen per prediction within one point. Only the final yen total is rounded. The teacher releases itemized earnings and debriefing at session end. Withdrawing participants see their settled portion. Joint attendance fees, Matching and disbursement are separate. Teacher exports include 40 group-exchange assignments, pre-measures and earnings per participant, and allocation, prediction and alias per round. This research preset requires 100 seats. The allocation screen summarizes the previous score, group total, and each member’s allocation. The result screen includes the calculation and personal history. On narrow screens, the round number and countdown share one row and each button from 0 to 20 remains at least 44 × 44 CSS pixels.

## Professor protocol (default)

In research rooms and the demo, students allocate 20 points between an individual account and a group account each round. They select the points for the group account and keep the rest in their individual account. Both practice rounds use peer contributions of 1, 3, 5 and 7. Participants review each result, answer both comprehension questions correctly, then complete the enabled single pre-choice and/or the 11-entry conditional schedule (peer means 0, 2, …, 20). Only Demo permits skipping preparation. Practice points are separate from research rounds. The comprehension questions show the payoff formula. Each pre-choice picker shows all values from 0 to 20 at once. The result shows the calculation under the participant’s score, and personal history displays contributions and scores as numbers.

In research rooms and the demo, a centered countdown (10 seconds by default) follows grouping. The full answer window for round 1 starts when it ends. Reloading shows the remaining time.

The standard is 150 seats, groups of five and 24 rounds. Pilots and demos support 30–150 seats in steps of 30 and 1–24 rounds. One click submits an integer from a 20-point endowment. Payoff is 20 − own contribution + 0.4 × the five-person total. Each decision and feedback phase lasts ten seconds. Unanswered is null, intentional zero is 0, and withdrawal has a separate status. Any missing contribution leaves the group total, mean and all five scores undefined. Pause freezes the remaining time.

Type is based first on the single pre-choice, otherwise the conditional mean. Low is ≤4, high ≥16; both measures disabled yields unknown. The following settings are provisional. At R9 each fixed island of six original groups is ranked by pre-measured low counts, then observed contributions in R1–6 (optionally R1–8), and adjacent groups are paired. The three pairs randomly receive ABC and X/Y roles. The first protected seat of each original group and withdrawn seats cannot move. A swaps one low from X with one high from Y; B swaps random eligible seats; C stays fixed. If either pool is empty, neither moves and allocation is retained. AAA/BBB/CCC are pilot alternatives. Only movers change anonymous IDs. There is no second exchange.

At the start of round 9, every member of a group that exchanged participants sees a notice in the center of the screen, in both research rooms and the demo. It shrinks into place below the round progress bar. Participants can submit while it is visible. With reduced motion enabled, the notice appears directly below the progress bar.

The teacher dashboard shows submitted, missing and withdrawn seats and past group membership. Students receive their own history and the last settled group’s anonymous feedback. Teacher JSON contains configuration, practice, pre-measures, pools, allocation and person-round records, without tickets or session credentials. New entries have `consentMode` set to `external` and an admission time in `joinedAt`. Both `consent` and `accepted` are `null`. Existing consent versions and acceptance times are preserved. The export sets `config.consentVersion` to `null` for rooms with only external entries and `mixed` for rooms with multiple versions or a mix of external and earlier entries. Payment, withdrawal handling, thresholds, islands, primary contrasts and H1 definitions await research confirmation.

The teacher’s demo list opens **Experiment settings** with Professor selected by default. Choose **View instructions** to create the demo room and start the tour. Use **Back to settings** to change the selection. The room has one user and 29 simulated seats by default. Demo rooms are excluded from research room management and research exports.

The server-only `PGG_FORMAL_APPROVAL_JSON` must contain `approved: true` and six nonempty fields. The server checks approval when creating a research room, admitting students by ticket and starting the experiment. Keep institutional approval records outside the repository.

`responsible`, `ethics`, `payment`, `contact`, `retention`, `withdrawal`.

From the repository root, run `python scripts/pgg-outcomes.py export.json` on the anonymous research export to generate the provisional descriptive H1 table. Each row retains the original assignment, the first observed voluntary zero in R9–16 and whether that window is complete.
