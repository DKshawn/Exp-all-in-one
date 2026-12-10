# Public Goods Games

[日本語](../ja/pgg.md) · [中文](../zh-CN/pgg.md) · [English](../en/pgg.md)

Teachers select Public Goods Games to create a pilot or research room. Students enter the six-character room code at the platform entrance and present a single-use ticket to review the room’s information. Explicit agreement to the Japanese research consent form is required before admission.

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
