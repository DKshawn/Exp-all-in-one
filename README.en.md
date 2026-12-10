# Exp-all-in-one

[日本語](README.md) · [中文](README.zh-CN.md) · [English](README.en.md)

On phones, Double Auction students can scroll through their orders and the market book at native size. Stochastic game participants can switch languages even when their browser blocks preference storage.

A classroom experiment platform for Double Auction, EMH, Judgement under Uncertainty, Stochastic Evolutionary Games, Public Goods Games and Matching. The interface opens in Japanese by default.

Student waiting screens share a consistent card design while retaining experiment-specific information. Select an experiment by clicking its card. In the first four experiments, teachers can end the current run with the red **End experiment** button and a confirmation.

[Teacher entry](https://exp-all-in-one.vercel.app/teacher) · [Student entry](https://exp-all-in-one.vercel.app) (the teacher entry has a separate URL)

The EMH order book shows price and quantity and marks your resting orders in both the list and bar chart. Teachers can find buyer and seller numbers in the trade records and CSV export. On each side, the limit and market buttons sit side by side. Experiment 2 shows each state’s dividend multiplied by its public probability and highlights the realized state on its card at round end. Unfilled limits queue by price, then arrival time, until period end. You can amend or cancel them. Draft bid and ask prices also stay in their fields throughout the period.

Teachers can edit the coordination game's payoff matrix directly when setting up a formal or demo room. In a formal room, use **Copy join link** to invite students. Stochastic games support manual or timed admission, pause/resume, phase advance and early termination. Students can review personal rounds beside their decisions. The demo defaults to one manual seat and five simulated participants. Once you create the demo room, its toolbar lets you switch between teacher and student views. From either view you can pause to read feedback, resume or advance 30 seconds. Each person chooses their display language in the page header.

New SEG rooms support up to 10,000 rounds. A coordination choice submits on click, and the controls and payoff matrix stay in place while the realized cell is highlighted. Nash demand uses a 0–1 slider with a configurable step (default 0.1). Each round starts without a selected value. Click or tap the slider track or use the arrow keys to choose, and submit early with Enter or the button. At the cutoff, the last saved value submits automatically. A round without a selection is recorded as a timeout. Settled pairs see **Waiting for other pairs** while room-wide decisions remain open. **Next round in** counts down once feedback starts for the whole room. The countdown stays in place as the status changes.

Use the globe icon at the top right of the header to choose Japanese, Chinese, or English on teacher and student pages, in formal experiments, and in demos. The browser shares the preference across teacher home, room management, and supported experiment settings.

SEG formal and demo setup show hints such as **Input range: 3–120** below fields that accept whole numbers. Out-of-range and non-integer values show a message under the affected field with its name and the required correction.

Formal rooms accept up to 5,000 registrations each. The Double Auction, EMH, and Stochastic Evolutionary Games demos support up to 5,000 seats, including the seat you control. The Judgement demo previews individual tasks.

New formal rooms and demos can opt into Stag Hunt v3. Teachers enter the decision time in seconds at creation (default 5, decimals allowed). The setting locks on creation. At the cutoff, the timer shows 00:00 during the 1-second feedback phase. Eligible students submit with one click, and results are settled at the shared deadline. Students always see the payoff table and get a green prompt above the buttons when they can revise. The progress panel keeps the round, finalized choice, and rounded payoff visible until the next settlement. Teachers choose group-average scoring (default) or one random match per participant per round. The history chart is hidden by default. The demo shows the full rules. Teachers see revision and settlement counts by group. The classic coordination game remains the default. See the [evolution game guide](docs/guide/en/evolution.md).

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
    accDescr: The teacher creates a room and shares the entry and code. Students join with their student ID and PIN, or a participation ticket for the public goods game. The teacher starts the experiment, students participate, and the teacher downloads results.
    A["1 · Teacher<br/>Sign in and select<br/>Create and share room"]
    B["2 · Students<br/>Code, student ID, PIN<br/>Join and wait"]
    C["3 · Session<br/>Teacher starts<br/>Students participate"]
    D["4 · Teacher<br/>Download results<br/>Discuss in class"]
    A --> B --> C --> D
    classDef teacher fill:#eeeefd,stroke:#5456c7,color:#22283d
    classDef shared fill:#f6f7fb,stroke:#6a7287,color:#22283d
    class A,D teacher
    class B,C shared
```

The teacher creates and shares a room, and students join with its code, using their student ID (up to seven characters) and PIN. The public goods game uses a participation ticket. The teacher chooses the experiment, explains the rules, and downloads the results after the session.

In Double Auction, the teacher's student allocation panel collapses after the experiment starts and can be reopened at any time; the demo behaves the same way.

Enter the teacher key once at the teacher entry. The same browser stays signed in for eight hours across reloads, experiment changes, room creation and management. Sign in again after logout, expiry or a key change; each room keeps its separate teacher password. The teacher key is submitted by POST even before JavaScript loads, so it stays out of the URL.

EMH labels prices, dividends, trading balances and profits in yen.

After the teacher starts EMH, a five-second countdown appears directly above the personal conditions panel in its trading-screen position, highlighted with an arrow and border; trading opens when it ends. The round strip beside the clock is shared with Stochastic Evolutionary Games. Completed rounds are bright green. The current round is gold in demos and purple in formal rooms.

EMH room creation and Demo Model offer **実験1（固定配当）** (fixed dividends) and **実験2（抽選配当）** (dividends determined by a draw). Experiment 2 defaults to a 12-person market and uses separate practice dividends and states. Students see their state-contingent dividends and probabilities. In both experiments, students see buy and sell controls in separate columns, market prices, and personal records together; teachers can expand or collapse conditions during play. Open `/emh/demo/preview` to view the demo at different screen sizes.

The standalone [EMH Experiment 2 AI student program](ai-emh/README.en.md) joins through student interfaces with a configurable participant count, accepts room links and hidden token input, adds `/v1` to local model server roots, and uses a local model or OpenAI for decisions. It does not substitute rule-based robots when a model does not respond. The AI action log also records model request duration and reasons for skipped actions. The default output limit is 2048 tokens per model request. When an AI waits, the program monitors its student market view and requests a new decision after a market change.

An optional LM Studio fast mode disables extended reasoning; complete fenced JSON blocks are also supported.

Everyone can quote in EMH. Accepting an opposing price or submitting a crossing quote immediately trades one unit. Students see anonymous trade records and their own resting orders highlighted in the book; Experiment 1 profits are marked provisional until period B ends. Holdings, trading balance, and the current round profit appear as three cards in one row in the student’s conditions panel.

Experiment 2 configures initial securities, the unsuccessful-attempt limit, insider start round and number per type, state probabilities, dividends, market count, target size and type ratios. At start, each round’s state is drawn independently from the configured probabilities and saved; markets in the same room share the draw and Clues show the corresponding state. Market count may be automatic or specified; actual attendance is split into markets of 3–999. Defaults are a target of 12, two securities, two unsuccessful attempts and up to two insiders per type from round 3.

The EMH demo control panel switches between teacher and student views, pauses, advances 30 seconds or to the next period, restarts, and returns to settings. Fast-forward processes virtual trades and deadlines in order; it is disabled during the countdown and while paused. **やり直す** keeps the settings and resets allocation and progress. The screen-size preview places the control panel outside the frame.

Use **ルーム管理** on the teacher home page to find and re-enter rooms across all experiments. Each room has an experiment label. Filter by experiment, creation month (Japan time), and status. EMH and Stochastic Evolutionary Games (SEG) also show and filter by the specific experiment or game.

[Illustrated instructions, re-entry, and room management](docs/guide/en/classroom.md) · [Using Demo Model](docs/guide/en/demo.md)

Teachers sign in once to open **Demo Model**, including direct links to a demo or its screen-size preview. The demo list and screens use a yellow theme, with the demo-mode label in plain gold text beside the site name. Select **市場実験室** or **戻る** to return to the demo experiment list. The blue-purple **DEMOモードを終了** button returns to the corresponding teacher setup, or to teacher experiment selection from the demo list.

Judgement teacher pages and the demo share task cards, the selection list and controls, with Japanese, Chinese and English switching and settings locked during a run.

## Experiments

| Experiment                    | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Guide                                             | Demo                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| Double Auction                | Compare CDA, Call Market, and Posted Offer; allocate markets and roles using actual attendance                                                                                                                                                                                                                                                                                                                                                                                                                                     | [Flow and rules](docs/guide/en/double-auction.md) | [Demo Model](https://exp-all-in-one.vercel.app/demo)           |
| EMH                           | Configure round count, round, trade and break durations in both experiments; Experiment 2 also configures participants, information and dividends                                                                                                                                                                                                                                                                                                                                                                                  | [Flow and rules](docs/guide/en/emh.md)            | [Demo Model](https://exp-all-in-one.vercel.app/emh/demo)       |
| Judgement under Uncertainty   | 14 judgment and cognitive bias tasks, condition assignment, task and option ordering, timing, and Japanese/Chinese/English display                                                                                                                                                                                                                                                                                                                                                                                                 | [Flow and data](docs/guide/en/judgment.md)        | [Demo Model](https://exp-all-in-one.vercel.app/judgment/demo)  |
| Stochastic Evolutionary Games | Coordination, Nash demand, Stag Hunt v3, and Stag Hunt: Neighbors, with group results and raw exports                                                                                                                                                                                                                                                                                                                                                                                                                              | [Rules and data](docs/guide/en/evolution.md)      | [Demo Model](https://exp-all-in-one.vercel.app/evolution/demo) |
| Public Goods Games            | A 10-second countdown after grouping, five-person contributions, an R9 notice for groups whose membership changes, anonymous feedback with payoff calculations, and research export. The demo includes the full consent form and a choice of A/B/C through round 8                                                                                                                                                                                                                                                                 | [Rules and data](docs/guide/en/pgg.md)            | [Demo Model](https://exp-all-in-one.vercel.app/pgg/demo)       |
| Matching                      | Teachers choose applicants and companies per group (default 150 and 7). All sizes, including three applicants and three companies, use one group draw to break ties within each priority tier under Boston, DA and TTC. The standard 28 rounds pay 30 JPY per point throughout: 12 small-market rounds, 8 large-market rounds with ten visible candidates, and 4 score-cutoff rounds each with short and complete lists in markets of 2,000. Practice and main rounds show the result as soon as the participant submits a choice. | [Rules and data](docs/guide/en/matching.md)       | [Demo Model](https://exp-all-in-one.vercel.app/matching/demo)  |

In Chen–Sönmez (Experiment 1), the same applicants submit a fresh list under Boston, DA and TTC, with the active algorithm shown before each submission. The room keeps the same applicants, points, quotas and priorities across rounds. Teachers choose the order and one disclosure condition. Students see their own points and capacities, optionally supplemented by either applicant numbers listed in each company’s priority order or other applicants’ payoffs. In new rooms A (technical) and B (planning) are the top-tier companies. A has higher quality for odd applicant numbers within a group, and B for even numbers. Adding individual fit gives the true ranking. Each rank pays a different whole number of points. With up to 15 companies, first place pays 16. With 16 or more, first place pays the company count plus one, and each subsequent rank pays one point less. Last place pays 2. Teachers can compare student reports. When a group finishes a round, its individual hires appear on the teacher page with the student IDs entered on joining. The CSV also includes those values. In classroom rooms, the teacher’s attendance table shows the ID entered by each student and their submission status for each round. Select ⓘ next to **Stable groups** for the definition. Kojima–Pathak｜Large Matching Market Theory (Experiment 2) balances live arrivals across the schedule’s sequences and ten market banks and can start with one or more participants (closing admission on start).

Experiment 2 offers presets (**Standard (28)**, **Short (20)**, **Neutral wording**, **Quick (7)**) and controls for round schedule, wording context (**Job** vs. **Neutral**), format order (**50/50 balanced**, **Line first**, **List first**), base rate (30 JPY/point for Standard, configurable in shorter schedules), comprehension quiz (6 + 1 questions), unpaid practice (n=k=8), and soft prompt timing (default 90s). A transition screen introduces each quiz, practice round and the final payment. In the standard 28 rounds, both 2,000-applicant cutoff markets open directly on the question and start the response timer. Each score band has the same rounded frame as a candidate card. Hovering over a boundary shows “Line here” at its center. Participants select a line, check the displayed cutoff, and confirm on the same screen. Selecting a line colors the accepted score bands or candidate cards above it green and the declined ones below it red. Hovering over a boundary previews it as a dashed line. The selected line stays solid, and the colors change only when a new line is selected. Selecting the line above 95–100 shows “Decline all”. Confirming it leaves the position vacant for zero points. On screens that only announce the next activity, the message is centered in a compact box, with Next below its right edge. Answer cards have a submit button at the bottom right. Disabled quizzes and practice rounds are skipped. In list rounds, rank acceptable applicants in the Accept column starting with your first choice, and place the rest in Decline. The green bar spans both periods. Each completed quiz question, practice round, or main round fills one segment, counting only enabled activities. The decision reminder appears in a small centered box. Its outline pulses slowly three times, or stays still with reduced motion enabled. In list rounds, each heading shows the number of applicants in that section. Selecting a line marks each candidate card with a rank or “Decline”. On the main decision screen, the market description starts at the upper left, with the standard exchange rate on the right of the same line. Each main question states the number of firms, the number of applicants, and how many firms each applicant can list. Practice shows the market size only in the description: 8 firms, 8 applicants and 8 firms per preference list. Practice and main rounds show the number of firms (or receivers), the number of applicants and the preference list length in bold red. Large-market card rounds explain that the firm was drawn from firms with exactly ten candidates. Short-list cutoff rounds reveal how many applicants listed the participant’s firm only in the round result. The last line of the market information starts with a “Line format” or “List format” label. In line rounds, choose a cutoff. In list rounds, rank applicants in Accept and place the rest in Decline. In both 2,000-applicant cutoff markets, the score table follows its heading directly. The timed reminder reads “Choose where to place the cutoff.” in line rounds and “Please finalize your list” in list rounds. Round results highlight the score earned and summarize the cutoff range and actual outcome in one sentence. Unmatched participants who earn zero also see the outcome of listing everyone in score order. The final submission draws one main round with equal probability and fixes the payout at that round’s score times its exchange rate. The finish screen shows the selected round’s score and, if the quiz was enabled, the number of questions answered correctly on the first attempt. A round’s reminder and elapsed time start when that round opens. The CSV counts every move and keeps details for the first 250. Classroom rooms created under v1 or v2 retain the original CSV columns, decisions and payoffs for each round.

Kojima classroom rooms and demos use the same market bank for each schedule. The 1× and 3× small-market sets are balanced on raw points before conversion to yen, in the 7- and 20-round schedules. Standard uses eight sequences and ten market banks; the shorter schedules use twelve sequences.

## Development and materials

Built with Next.js / React / TypeScript, deployed on Vercel + Neon PostgreSQL, and run with Node.js 24.x. Released experiments are independent modules maintained together on `main`.

The **Documentation sync** PR check warns about missing Japanese, Chinese, or English updates to READMEs and related guides.

- [Local setup, environment variables, deployment, and verification](docs/guide/en/development.md)
- [Architecture and development policy](docs/architecture.md)
- [Experiment materials index (Japanese and original materials)](material/README.md)
- [EMH source materials and protocol mapping (Japanese)](docs/experiments/emh.md)
- [Judgment sources, implementation scope, and limitations](docs/upstream/judgment/README.en.md)
- [Migration and verification record](docs/releases/unified-platform-migration.md)

[GitHub and issue tracker](https://github.com/DKshawn/Exp-all-in-one/issues) · [Vercel project](https://vercel.com/dkshawns-projects/exp-all-in-one)
