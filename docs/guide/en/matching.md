# Matching · Companies and applicants

[日本語](../ja/matching.md) · [中文](../zh-CN/matching.md) · [English](../en/matching.md)

## Run a class

Choose **Matching** in teacher setup and set the number of markets, mechanism and room password. The default is one Boston market for three people. Each market has three applicants and companies A, B and C, with one job each. Select a single mechanism for a demonstration. For a within-class comparison, choose three markets and random assignment so nine participants each decide once. Market and applicant roles are randomized. Every block of three markets uses each mechanism once. A partial block takes the first mechanisms of a new shuffled block.

Share the six-character room code and start when all seats are filled. Each applicant sees their own points and the public company priorities, chooses three companies in order, and submits once. A market clears when all three rankings arrive. The room finishes when all markets clear. Ending early preserves submitted rankings and leaves hires and payoffs blank for incomplete markets. Participants re-enter with the same nickname and PIN.

## Fixed market conditions

| Applicant | 30 points | 20 points | 10 points |
| --------- | --------- | --------- | --------- |
| 1         | A         | B         | C         |
| 2         | A         | C         | B         |
| 3         | B         | C         | A         |

Company priorities, from highest to lowest, are A (3, 2, 1), B (1, 2, 3) and C (2, 1, 3). All markets use the same conditions. Companies have fixed priorities. Only applicants submit rankings.

## Mechanisms and predictions

- **Boston immediate acceptance.** Each vacant company permanently hires the highest-priority applicant applying in that round. Moving a safer choice up the list can improve an applicant’s payoff.
- **Applicant-proposing deferred acceptance (DA).** Each company holds its highest-priority applicant so far. Rejected applicants continue down their lists. Truthful reporting is weakly dominant. When everyone reports truthfully, there are no blocking pairs.
- **Top trading cycles (TTC).** Each applicant points to their first remaining company and each company to its highest-priority remaining applicant. Applicants in a cycle receive the jobs they point to. Remove them and their jobs, then repeat. Truthful reporting is weakly dominant. With truthful reports the outcome is Pareto efficient for the applicants.

| Mechanism | Hires for applicants 1, 2, 3 | Total points | Blocking pairs |
| --------- | ---------------------------- | ------------ | -------------- |
| Boston    | C, A, B                      | 70           | 1              |
| DA        | B, A, C                      | 70           | 0              |
| TTC       | A, C, B                      | 80           | 1              |

The table assumes all three applicants report truthfully. Holding applicants 2 and 3 fixed, changing applicant 1’s report from ABC to BAC raises their Boston payoff from 10 to 20. Truthful reporting already gives applicant 1 20 under DA and 30 under TTC.

## Read the results

The teacher sees the number of truthful reports, total points, blocking pairs and Pareto efficiency for each market. A blocking pair exists if an applicant prefers another company and outranks that company’s hire. An allocation is Pareto inefficient if any of the six feasible assignments makes someone better off while making nobody worse off. A report counts as truthful when its entire order matches the applicant’s point ranking. From two cleared markets onward, the comparison table groups truthful rates, mean points per applicant and the fraction of stable markets by mechanism.

The CSV has one row per seat with market, mechanism, role, nickname, true and submitted orders, submission time (UTC), company priorities, hire and points. The all-truthful hire is a common benchmark. An applicant’s own truthful payoff and best possible payoff hold the two other actual reports fixed and evaluate their truthful order or all six orders. Market statistics repeat on each row. Group by room and market before aggregating market outcomes.

This classroom adaptation retains the three mechanisms in Chen and Sönmez (2006). The original compared two preference environments with 36 participants and seven schools. This module uses one fixed environment and pays in experimental points. [Original paper](https://doi.org/10.1016/j.jet.2004.10.006)
