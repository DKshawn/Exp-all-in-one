# Exp-all-in-one

[日本語](README.md) · [中文](README.zh-CN.md) · [English](README.en.md)

Student screens in live rooms and demos show a brief notice at the top when a session resumes or a start is cancelled. No acknowledgement is required. Drafts stay with the current task. Submitted answers and timeout rules are unchanged.

This platform offers six experiment modules for economics classes. The interface opens in Japanese. Use the globe icon in the header to switch to Chinese or English.

[Teacher entry](https://exp-all-in-one.vercel.app/teacher) · [Student entry](https://exp-all-in-one.vercel.app) (the teacher entry has a separate URL)

## Experiments

Choose **Combine experiments** on the teacher page to select and order 2–6 experiments. You can check multiple items on one card, such as Chen–Sönmez and Kojima–Pathak under Matching. Students join once with a shared code. The teacher moves the class between experiments. Choose **Download all CSVs** to save one ZIP with folders named by experiment order and title. [Run an experiment series](docs/guide/en/classroom.md)

| Experiment area               | Overview                                                                                                                                                                                                                                                       | Guide                                                    | Demo                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| Double Auction                | Compare how prices form in continuous double auctions (CDA), call markets, and posted-offer markets.                                                                                                                                                           | [Flow and rules](docs/guide/en/double-auction.md)        | [Demo Model](https://exp-all-in-one.vercel.app/demo)           |
| EMH                           | Two asset market experiments examine how prices reflect information when dividends are fixed or determined by a draw.                                                                                                                                          | [Flow and rules](docs/guide/en/emh.md)                   | [Demo Model](https://exp-all-in-one.vercel.app/emh/demo)       |
| Judgement under Uncertainty   | Fourteen tasks explore judgment under uncertainty, including anchoring, probabilistic inference, and hindsight bias.                                                                                                                                           | [Flow and data](docs/guide/en/judgment.md)               | [Demo Model](https://exp-all-in-one.vercel.app/judgment/demo)  |
| Stochastic Evolutionary Games | Observe how strategies evolve in groups through four modes, covering coordination, Nash demand, and two Stag Hunt variants (research and neighbors).                                                                                                           | [Rules and data](docs/guide/en/evolution.md)             | [Demo Model](https://exp-all-in-one.vercel.app/evolution/demo) |
| Public Goods Games            | Professor has A/B/C arms. Senior and Integrated run 24 rounds with 70–100 participants, two exchanges, six forecasts and a survey. Senior shows who left. Senior pilot can start with one participant and adds robots to complete pairs of five-person groups. | [Rules and data](docs/guide/en/pgg.md)                   | [Demo Model](https://exp-all-in-one.vercel.app/pgg/demo)       |
| Matching                      | Two studies examine how applicants rank firms under different matching rules (Chen–Sönmez) and how firms use the available candidate information to decide whom to accept across market sizes and list lengths (Kojima–Pathak).                                | [Screen tour, rules and data](docs/guide/en/matching.md) | [Demo Model](https://exp-all-in-one.vercel.app/matching/demo)  |

## Get started

```mermaid
---
config:
  theme: base
  look: classic
  layout: dagre
  htmlLabels: true
  flowchart:
    rankSpacing: 24
    wrappingWidth: 180
---
flowchart LR
    accTitle: Classroom workflow
    accDescr: Teachers select entry fields. Students enter a room code and complete the fields shown. Teachers download attendance and results.
    A["1 · Teacher<br/>Sign in and select<br/>Create and share room"]
    B["2 · Student<br/>Enter room code<br/>Fill in required fields<br/>Join and wait"]
    C["3 · Session<br/>Teacher starts<br/>Students participate"]
    D["4 · Teacher<br/>Download results<br/>Discuss in class"]
    A --> B --> C --> D
    classDef teacher fill:#eeeefd,stroke:#5456c7,color:#22283d
    classDef shared fill:#f6f7fb,stroke:#6a7287,color:#22283d
    class A,D teacher
    class B,C shared
```

New room forms select nickname and student ID by default. Teachers can also enable a four-digit reentry PIN. Keep the ID or PIN enabled, or both. Students enter the room code first, then complete the fields shown. When the form recognizes a return visit, the button reads **Rejoin room**. With the PIN disabled, returning students enter only their student ID. Teachers can download attendance and individual results with the collected details. [Reentry](docs/guide/en/classroom.md) depends on the room settings. The public goods study team handles consent separately.

Across all experiments, the entry page keeps the student's input and automatically retries the room check if the connection drops. The student still chooses when to join.

In live Chen and Kojima rooms, progress syncs on reconnection or return to the tab. If a student receives no confirmation, the page checks the saved state and retries once only if the same step is still unanswered.

Chen saves student rankings concurrently and grades each group separately. The class advances together when all groups finish or the deadline passes. In both live rooms and demos, a confirmation names the submitted round if the next round opens immediately.

Kojima–Pathak uses score cutoffs throughout nine markets, with four rounds each (36 total) or three in Short (27 total). Instructions precede six quiz questions, two unpaid practice rounds and the main rounds. Select **Next** to start the first practice round with the guide open. In live rooms and demos, **Screen tour** is available only on the decision and result screens of both practice rounds.

In Kojima score-cutoff rooms, teachers can download Session CSV, Interactions CSV and Practice CSV alongside the original CSV. Live rooms automatically send browser activity counts separately. The demo keeps them in browser memory only.

Standalone Kojima–Pathak OSF rooms and demos offer three choices under **Extension**. None (36 rounds) is the default. KP regularity gives 48 rounds and KP + AKL gives 52. The core and extension each have one independent draw. The feedback chart keeps its 0–100 scale and doubles the height of the plotting area. **Show payment at the end** defaults to on and retains its setting when the extension changes. In A200, “Listed your firm” shows “✓ All 180”.

For cutoff decisions, the current selection and confirmation button stay at the bottom of the screen. Each round opens at the top. On phones, the listing status stays at the top as you scroll through cutoffs. On phones and computers, select a bar in the feedback chart to see the score for that cutoff.

In new rooms and demos, the first unpaid practice shows how a high cutoff can leave a position vacant. The second shows how raising the cutoff can improve the score. Existing rooms keep their original practice. Change Participant number (default 1) during setup, while waiting or while answering in the demo. Higher numbers add participants and simulate earlier rounds for them. Switching shows the selected participant’s progress. Submitted answers and current drafts stay with their original participant.

New rooms and demos balance question positions within each market while preserving the bank, groups and market order. Across the first 40 arrivals in Standard or 30 in Short, each selected question appears once in each position. No two of the first 90 arrivals receive the same question at the same round number. The schedule repeats every 90 arrivals. Existing rooms retain their original order.

Kojima live rooms and demos default to Custom with an editable 30 JPY per point and payment display off. The OSF preset draws one of 36 main rounds uniformly, calculates the Matching bonus separately at 8 JPY per point and shows it by default. Round numbers on the completion screen wrap to fit the screen. The last row starts at the left and keeps the same spacing as the rows above.

In standalone Kojima rooms and demos, enter only the participation fee in the payment sheet. The total is the Matching bonus plus the participation fee.

For small classes, select **先輩案 Pilot（自動補充）** under **実験プリセット**. You can start once everyone still participating submits the pre-task. After the timer expires, you can keep waiting or, if at least one person has submitted, confirm the number of exclusions twice and start with those who finished. With 13 ready participants, seven robots fill four groups of five. Standard Senior and Integrated still require 70 participants. [Preview the pilot](https://exp-all-in-one.vercel.app/pgg/demo?preset=senior-pilot&size=13)

New Senior pilot rooms pay 0.25 JPY per main point, 1 JPY per pre-task point and 10 JPY per correct forecast. The PGG subtotal rounds up in units of 1,280/12 JPY and then to the nearest yen, capped at four units (427 JPY). Robots receive no payment.

Daily cleanup removes PGG demos and their related data more than seven days after creation. It preserves formal and practice rooms and demos using the Pilot preset.

Create a two-part series with Senior pilot followed by Kojima–Pathak OSF. After PGG, select Next experiment and open Combined payments on the Matching teacher screen. Shared participant IDs link the independent bonuses. The participation fee is added once (default 90 minutes, 1,920 JPY). Adjust attendance in five-minute increments. Once all rows are complete and verified, save the sheet and download the payment CSV.

Configure every demo before starting the series. PGG Pilot and Matching OSF share simulated participant IDs. PGG fillers are excluded from Matching and the payment sheet. Export the demo sheet as CSV before reloading the page, which resets progress and the sheet.

In live and demo PGG Pilot → Matching OSF series, keep the page open when the red reminder appears after the PGG survey. If you accidentally close a live room, rejoin with the original room code and student ID under the default settings. Enter your original PIN if enabled. Confirming withdrawal in PGG prevents reentry. The series omits the PGG debriefing. With **Show payment at the end** enabled, once everyone finishes Matching each student sees one table with their two bonuses, one participation fee and the total. The selected Matching round and conversion details are omitted. Estimates update to confirmed amounts when the instructor saves the sheet.

Senior, Senior pilot and Integrated allow 30 seconds by default for each of the six forecasts. In room and demo settings, change the time for all forecasts or for individual rounds.

The PGG teacher page shows each participant’s student ID, current stage and latest saved quiz score as both a percentage and a count. Missing submissions show `未提出`. Round results appear on the same page. The demo teacher view uses the same layout with simulated student IDs starting at D000001 in entry order.

In PGG pilot and research rooms, participants can submit contributions and forecasts in parallel. Each round records only the first accepted contribution and the first accepted forecast per participant.

All presets let you set the marginal per capita return α. It defaults to 0.4. Values start at 0.21 in steps of 0.01 and can equal or exceed 1.

In the Senior and Integrated versions of [Public Goods Games](docs/guide/en/pgg.md), students go straight from the tour to the quiz. Question 3 asks for the student’s payoff when nobody contributes to the group account. Question 5 asks how much goes into that account after a timeout. The first student to finish the tour starts the shared timer, which defaults to six minutes. The class begins the pre-task together once at least 70 students are present and everyone present has passed, or after the teacher completes a class review when time runs out. Once the demo checks for saved progress, you can adjust settings and start or resume the session.

Chen–Sönmez settings save automatically even before anyone joins. Choose **Save settings** to save immediately. Live settings stay with the room. Demo settings stay in the same browser. **Full information** shows company priorities above the applicant payoff table on the student screen. Drag Boston, DA and TTC to set the three rounds in order from left to right.

In Chen–Sönmez, students see their applicant role on entry and their applicant number once groups are assigned.

[Chen–Sönmez](docs/guide/en/matching.md) defaults to 120 seconds per round in live rooms and the demo. Teachers can set unlimited time, add 30 seconds or confirm a 10-second countdown to close a round. A robot ranks companies by points for each missing submission. The student earns zero for that round and can play again next round. The CSV separates match points from actual points.

Teachers can sign in with their teacher key to try the demos or reopen a room through **Room management** on the teacher home page.

[Illustrated instructions, re-entry, and room management](docs/guide/en/classroom.md) · [Using Demo Model](docs/guide/en/demo.md)

Archive and restore rooms before or after play. Permanent deletion requires a record count check and the room code. In a series, undo a switch only before any assignment or activity in the new step.

## Development and materials

Built with Next.js / React / TypeScript, deployed on Vercel + Neon PostgreSQL, and run with Node.js 24.x. Released experiments are independent modules maintained together on `main`.

For a new Neon database or a schema change, verify the target database and run `npm run db:migrate` before deployment. Existing rooms can stay in use after this admission update.

The **Documentation sync** PR check warns about missing Japanese, Chinese, or English updates to READMEs and related guides.

- [Local setup, environment variables, deployment, and verification](docs/guide/en/development.md)
- [Architecture and development policy](docs/architecture.md)
- [Experiment materials index (Japanese and original materials)](material/README.md)
- [EMH source materials and protocol mapping (Japanese)](docs/experiments/emh.md)
- [EMH Experiment 2 AI student program](ai-emh/README.en.md)
- [Judgment sources, implementation scope, and limitations](docs/upstream/judgment/README.en.md)
- [Migration and verification record](docs/releases/unified-platform-migration.md)

[GitHub and issue tracker](https://github.com/DKshawn/Exp-all-in-one/issues) · [Vercel project](https://vercel.com/dkshawns-projects/exp-all-in-one)
