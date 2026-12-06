# Matching · Companies and applicants

[日本語](../ja/matching.md) · [中文](../zh-CN/matching.md) · [English](../en/matching.md)

## Set up a group

On the **Matching** experiment selection page, select **Chen–Sönmez｜Strategy-Proofness in Matching** and choose the matching mechanism and room password to create the room. In the room’s **Experiment settings**, set **Companies**, grouping and the information disclosure level. Reloading the page discards edits made before starting. **Group and start** applies the current choices. The CSV is available under **Session progress** once the experiment starts. The defaults are Boston, seven companies and 150 applicants per group. Both **Experiment settings** and **Session progress** show a table with companies across the top and their per-group hiring limits in the **Capacity** row. With the defaults, company A can hire up to 12 applicants in each group, B up to 13, and C through G up to 25 each. Each applicant can receive at most one job. Enter three applicants and three companies to run the original three-person group with one job at each of three companies.

Students enter with the six-character code. In both experiments the student heading reads **Matching** from the waiting room through the results. Applicants are randomly assigned to groups and given an applicant number within their group. All applicants see their own points and the number of jobs at each company. On desktop, all reference tables are on the left, with the ranking form and submission results on the right. On phones, the tables appear above the ranking form. The first ten companies fit in the table together. Students can scroll within the table for additional companies. Each applicant selects the companies they wish to apply to in preference order and submits once. A list can contain one to the room’s configured number of companies in the formal experiment or one to three in practice. Only listed companies can hire the applicant. An unmatched applicant earns zero points. A group completes matching when all its rankings arrive. The room finishes when all groups finish. Ending early preserves submissions and leaves hires and scores blank for incomplete groups. Re-enter with the same nickname and PIN.

Each group uses one matching mechanism. Under random assignment, each block of three groups uses Boston, DA and TTC once. A partial block takes the first mechanisms from the next shuffled block. Comparing all three requires three groups. For a group size of N, three full groups require 3N students. When grouping by size, three groups form at 2N + 1 students.

The **Information disclosure** table in the teacher lobby and demo shows what applicants can see at each of the four levels. Click a level or its description to select that row. The selected level applies to the whole room at the start. Each CSV row records the condition in `information_level`.

| Information disclosure       | What applicants see before submitting, in addition to their points and each company’s jobs                                                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zero (`zero`)                | The basic information only.                                                                                                                                                                                           |
| Low (`low`)                  | Whether each company gives them priority.                                                                                                                                                                             |
| Partial (`partial`, default) | The applicant IDs each company prioritizes. In three-person practice this is the first applicant in its fixed order.                                                                                                  |
| Full (`full`)                | Two tables appear together. The first lists each company’s applicant IDs by priority rank. The second lists companies from highest to lowest points for each applicant in the group. Actual submissions stay private. |

## Formal experiment settings

Students join with the room code. Before starting, the grouping table shows groups, applicants per group and total robots. Select **Group and start** to close admission and group the students who have joined. **By group size** fills each group in turn and uses robots for vacancies in the last group. With 30 students and 150 seats, 120 robots complete the group. **By group count** distributes students evenly, with at least one student per group. All groups have the larger of the company count and the largest student group as their seat count. Robots fill vacancies. With seven companies, 30 students and three groups, each group has ten students. Robots rank all companies by their own points and participate in the same match.

The table shows the default 150-applicant, seven-company design. The paper has three slots each at A and B and six each at C–G. Scaling to 150 makes each of A and B’s proportional shares 12.5, rounded here to 12 and 13. Each company gives priority to the applicant numbers in the table. One random order breaks ties within each priority tier. Full information draws this order at the start. The other conditions draw it after all reports arrive. All companies and all counterfactuals in that group use the same draw.

| Company | Jobs | Priority applicant IDs |
| ------- | ---- | ---------------------- |
| A       | 12   | 1–12                   |
| B       | 13   | 13–25                  |
| C       | 25   | 26–50                  |
| D       | 25   | 51–75                  |
| E       | 25   | 76–100                 |
| F       | 25   | 101–125                |
| G       | 25   | 126–150                |

In the 150-applicant, seven-company design, points come from the random environment in Table 2 of Chen and Sönmez (2006). Each applicant has seven distinct point values between 1 and 16. The 36 source rows cycle within their respective priority companies, so each appears four or five times. All applicants use the same rules regardless of field of study. For example, applicant 1 earns 14, 8, 10, 13, 16, 12 and 3 points at A–G, making E, A, D, F, C, B, G their true order. [Original paper, section 4 and Table 2](https://doi.org/10.1016/j.jet.2004.10.006)

Set 1–5,000 applicants per group. Choose 1–150 companies, up to the number of applicants. Total jobs equal group size, and each company has at least one job. Three applicants and three companies activate the practice rules below. Every other combination uses proportional quotas and a common lottery. At sizes other than 150, these groups sample evenly across the 36 source payoff rows. A 36-seat group uses every row once. A and B each have weight 1 and subsequent companies have weight 2. Round cumulative proportional quotas down, reserving at least one job per company. Priority IDs follow these quotas in company order. Under the common-lottery rules, rooms of the same group size give each applicant number the same points at shared companies. Companies H through P use the remaining distinct integers on the 1–16 scale in a reproducible order. Further companies use distinct tenths on that scale.

## Three-person practice

In the teacher room, choose **By group size** and set both applicants and companies per group to three. With seven students, the third group has one student and two robots.

Results identify each robot by applicant number. For rooms grouped in the teacher lobby, the CSV adds `seat_type` (`human` / `robot`) and `group_bots` (robots in the group). Mechanism comparisons use students for truthful reporting and mean points and the whole group for stability.

Each company has one job. Applicants 1–3 have true rankings ABC, ACB and BCA. Their first, second and third choices earn 30, 20 and 10 points. Fixed priorities are A (3›2›1), B (1›2›3) and C (2›1›3). If the other two applicants report truthfully, applicant 1 gets 10 points under Boston with ABC and 20 with BAC. Truthful reporting already gives 20 under DA and 30 under TTC. The individual demo opens in practice mode and can also preview a formal group.

## Matching mechanisms and results

- **Boston immediate acceptance.** Each round, companies fill their remaining jobs in priority order. Those hires are permanent. Moving a safer company up the list can improve an applicant’s payoff.
- **Applicant-proposing DA.** Companies hold the highest-priority applicants up to capacity across new and held applicants. Rejected applicants continue down their lists. Truthful reporting is weakly dominant, and truthful reports yield a stable allocation.
- **Top trading cycles (TTC).** Applicants point to their favorite listed company with a vacancy. Companies point to their highest-priority remaining applicant. Applicants in a cycle take the jobs they point to. Remove the filled jobs and repeat. Truthful reporting is weakly dominant and yields a Pareto-efficient allocation when everyone reports truthfully.

Teachers can compare truth-telling, points, stability and Pareto efficiency. These measures use the preferences induced by the point table. A blocking pair is an applicant and a company they prefer to their outcome that has a vacancy or a lower-priority hire. A Pareto improvement makes someone better off while making nobody worse off. Results by matching mechanism appear once two groups finish.

In the formal teacher view, expand **Individual hires** and scroll inside the table. After **Group and start**, the demo controls show an **Applicant** selector with all seats in the first group.

The CSV has one row per seat with profile, applicants per group (`market_size`), available company count (`company_count`), quotas, payoffs at each company, true and submitted orders, submitted list length (`reported_length`), nickname, UTC submission time, hire and points. For more than 26 companies, the two order columns separate company IDs with `>` (for example, `A>AA`). To compare list lengths across rooms using the same group size and mechanism, filter the CSV to `seat_type` = `human`, group submitted rows by `company_count` and compare `reported_length`. A blank length marks an unsubmitted seat. The truthful indicator requires the full point-based order. Completed unmatched outcomes have a blank company and zero points. All-truthful hires give a common benchmark. The individual truthful and best possible payoffs hold other reports and the lottery fixed. In a completed formal group, applicant 1’s row stores the lottery and each full company priority order. Practice retains its existing priority columns. Use the room and group number (the `market` column) to aggregate group-level statistics.

## Experiment 2 · Kojima–Pathak｜Large Matching Market Theory

The professor’s design uses a one-to-one adaptation of Kojima and Pathak to study how the receiver’s cutoff changes with market size and structure. [Kojima and Pathak (2009)](https://doi.org/10.1257/aer.99.3.608)

Each participant runs a single-vacancy firm. Other firms accept their full lists and robot applicants propose in randomly generated preference order using applicant-proposing DA. Set the firm count and choose whether to show full-acceptance feedback. By default, each successive block of four classroom participants receives N = 10, 50, 200 and 1000 in random order. A teacher can also fix one size. Each participant’s simulated firm count stays fixed throughout. The solo demo defaults to 50 firms. Random assignment draws one of the four sizes with equal probability when the demo starts.

The teacher sees a live count and can start once at least one person has joined. Starting closes admission. Those already in the room can re-enter with their nickname and PIN. The five-firm, five-applicant walkthrough shows the current step in the top right of the card (for example, **Walkthrough step 1 of 3**). A comprehension quiz and unscored practice follow. In classroom and demo setup, enter 1–3,333 rounds per market structure. The total appears beside the input. Each participant sees the three structures in a random order and plays the same number of consecutive rounds under each. The default is one round per structure, three in total. Enter 20 for the original design of 60 rounds. Conditions are balanced full lists, 10% more applicants with full lists, and balanced sides with five firms per applicant. Preferences are redrawn each round. Participants advance at their own pace.

The firm sees its eligible list size L. Other preferences are private. Choose the top 100%, 75%, 50%, 25%, 10% or 5%. Buttons show the resulting count rounded up. Rank r earns 100 × (L − r + 1) / L points. A vacancy earns zero. An empty list records a vacancy and is excluded from choice analysis. Optional feedback shows the full-acceptance outcome for the same draw after submission.

On the classroom and demo decision and result screens, the segmented bar is green up to the current round and light gray for the remaining rounds. Each segment represents one round for up to 60 rounds. Longer sessions show proportional progress across 60 segments. The market structure appears beside the round number. A table below shows the numbers of firms, applicants and candidates for the participant’s firm (L). The three headings and their values are centered in two rows. Each bar in the score chart shows the firm’s rank for that candidate on the left and the points on the right (up to two decimal places). For more than eight candidates, the chart shows eight ranks from first to last. In the results table, “Your choice” pairs the submitted range with the rank hired or vacancy and the points earned. Optional feedback adds a “Hypothetical” row showing full acceptance (100%) and its outcome for the same draw. Only the actual points count toward the total.

After the last round, participants choose between a hypothetical sure 40 points and an even chance of 100 or zero. This choice is unscored. The experiment records points. The last completion ends the room automatically. Teachers can end early and retain submitted rounds.

The CSV has one row per participant and submitted round, plus a progress row for participants without decisions. It includes the configured total (`total_rounds`), N, block order, quiz and practice, feedback, risk choice, protocol version, seed, L, submitted percentage, cutoff, actual and truthful results, vacancies, counts of firm partners differing from each truthful stable benchmark, realized points for all six cutoffs and UTC timestamps. The `rounds_per_block` field is blank when the blocks differ in length. A blank hire rank denotes a vacancy. Alternative payoffs are realized for that draw.
