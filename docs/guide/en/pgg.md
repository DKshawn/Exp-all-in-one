# Public Goods Games

[日本語](../ja/pgg.md) · [中文](../zh-CN/pgg.md) · [English](../en/pgg.md)

Teachers select Public Goods Games to create a pilot or research room. Students enter the six-character room code at the platform entrance and present a single-use ticket to review the room’s information. Explicit agreement to the Japanese research consent form is required before admission.

## Senior proposal (100 seats, two exchanges)

Select the preset when creating a room or before accepting demo consent. The paired demo has one operator and 99 simulated seats. The preset is fixed at creation. Existing rooms resume the professor protocol. Formal paired rooms require their own `PGG_PAIRED_APPROVAL_JSON` with the same six approval fields.

The teacher starts a six-question quiz. Wrong answers receive explanations and attempts are recorded. After six minutes the teacher can advance unfinished participants following a collective explanation. The whole room begins the four-minute pre-task after everyone passes or the teacher completes the collective explanation. The provisional review setting accepts late submissions and flags them for export. Launch waits for complete responses from all 100 seats. Both the single allocation and eleven conditional responses are required. In each original group, one random seat uses its conditional schedule, linearly interpolated at the other four seats’ mean single allocation. The other four use their single choices.

Each of 24 rounds allows 30 seconds for allocation and 10 seconds for feedback. R8/9/12/16/17/20 have a 15-second prediction before allocation. At R9 and R17 everyone sees the same five-second notice before prediction and receives a new color alias. Each group identifies the lowest four-round mean L (random ties), a random M among the other four, and three core members. Ten random pairs receive three LL, four LM and three MM assignments. Every group exchanges one seat. The second exchange excludes first-exchange partners.

An unanswered allocation carries forward the previous effective value, initially zero. After two consecutive decision windows without participant contact, automatic input starts the following round using the rounded mean of up to four preceding rounds. Input resumes the round after reconnecting. Explicit zero, timeout, automatic entry and withdrawal are recorded separately. An unanswered prediction remains missing.

PGG earnings comprise 2 yen per main-round point, 5 yen per pre-task point and 10 yen per prediction within one point. Only the final yen total is rounded. The teacher releases itemized earnings and debriefing at session end. Withdrawing participants see their settled portion. Joint attendance fees, Matching and disbursement are separate. Teacher exports include 40 group-exchange assignments, pre-measures and earnings per participant, and allocation, prediction and alias per round. This research preset requires 100 seats. The allocation screen summarizes the previous score, group total, and each member’s allocation. The result screen includes the calculation and personal history. On narrow screens, the round number and countdown share one row and each button from 0 to 20 remains at least 44 × 44 CSS pixels.

## Professor protocol (default)

In research rooms and the demo, students allocate 20 points between an individual account and a group account each round. They select the points for the group account and keep the rest in their individual account. Both practice rounds use peer contributions of 1, 3, 5 and 7. Participants review each result, answer both comprehension questions correctly, then complete the enabled single pre-choice and/or the 11-entry conditional schedule (peer means 0, 2, …, 20). Only Demo permits skipping preparation. Practice points are separate from research rounds. The comprehension questions show the payoff formula. Each pre-choice picker shows all values from 0 to 20 at once. The result shows the calculation under the participant’s score, and personal history displays contributions and scores as numbers.

In research rooms and the demo, participants see “しばらくお待ちください” when they finish preparing. After grouping, a centered 10-second countdown precedes the full answer window for round 1. Reloading shows the remaining time.

The standard is 150 seats, groups of five and 24 rounds. Pilots support 30–150 seats in steps of 30 and 1–24 rounds. One click submits an integer from a 20-point endowment. Payoff is 20 − own contribution + 0.4 × the five-person total. Each decision and feedback phase lasts ten seconds. Unanswered is null, intentional zero is 0, and withdrawal has a separate status. Any missing contribution leaves the group total, mean and all five scores undefined. Pause freezes the remaining time.

Type is based first on the single pre-choice, otherwise the conditional mean. Low is ≤4, high ≥16; both measures disabled yields unknown. The following settings are provisional. At R9 each fixed island of six original groups is ranked by pre-measured low counts, then observed contributions in R1–6 (optionally R1–8), and adjacent groups are paired. The three pairs randomly receive ABC and X/Y roles. The first protected seat of each original group and withdrawn seats cannot move. A swaps one low from X with one high from Y; B swaps random eligible seats; C stays fixed. If either pool is empty, neither moves and allocation is retained. AAA/BBB/CCC are pilot alternatives. Only movers change anonymous IDs. There is no second exchange.

At the start of round 9, every member of a group that exchanged participants sees a notice in the center of the screen, in both research rooms and the demo. It shrinks into place below the round progress bar. Participants can submit while it is visible. With reduced motion enabled, the notice appears directly below the progress bar.

The teacher dashboard shows submitted, missing and withdrawn seats and past group membership. Students receive their own history and the last settled group’s anonymous feedback. Teacher JSON contains configuration, consent version and time, practice, pre-measures, pools, allocation and person-round records, without tickets or session credentials. If participants accepted different consent versions, the export reports `mixed` in `config.consentVersion` and the version each participant accepted in their `consent` field. Payment, withdrawal handling, thresholds, islands, primary contrasts and H1 definitions await research confirmation.

The teacher demo selector opens a separate session with one user and 29 computer seats after the user reviews the full research consent form with example fields for the six study-specific terms and agrees to use the demo. Demo rooms are excluded from research room management and research exports.

The server-only `PGG_FORMAL_APPROVAL_JSON` must contain `approved: true` and six nonempty fields. Research creation, consent admission and launch all recheck it. Keep institutional approval records outside the repository.

`responsible`, `ethics`, `payment`, `contact`, `retention`, `withdrawal`.

From the repository root, run `python scripts/pgg-outcomes.py export.json` on the anonymous research export to generate the provisional descriptive H1 table. Each row retains the original assignment, the first observed voluntary zero in R9–16 and whether that window is complete.
