# Demo Model

Use the globe icon at the top right to choose the display language on demo selection, setup, and preview pages. Switching languages preserves demo progress and any settings you entered.

Demo students receive the same resumption and cancellation notices as live participants. Switching to the teacher view and back preserves the same participant’s draft for the current task. A new demo starts without the old drafts.

The demo list and screens use a yellow theme, with the demo-mode label in plain gold text beside the site name. The label and current round use the same gold (`#F4CB51`) as the Resume button. The blue-purple **DEMOモードを終了** button returns to the corresponding teacher setup, or to teacher experiment selection from the demo list.

[日本語](../ja/demo.md) · [中文](../zh-CN/demo.md) · [English](../en/demo.md)

Choose **Combine experiments**, select and order 2–6 items, then select **Configure series**. You can select multiple items on one card. Configure every experiment, review the order and attendance under **Shared settings**, then select **Create series**. Confirm **Next experiment** to open the next configured demo. Demo controls and **Previous demo** remain available. No live student room is created. [Run a classroom series](classroom.md)

Configure every demo before starting the series. PGG Pilot and Matching OSF share simulated participant IDs. PGG fillers are excluded from Matching and the payment sheet. Export the demo sheet as CSV before reloading the page, which resets progress and the sheet.

In live and demo PGG Pilot → Matching OSF series, keep the page open when the red reminder appears after the PGG survey. If you accidentally close a live room, rejoin with the original room code and student ID under the default settings. Enter your original PIN if enabled. Confirming withdrawal in PGG prevents reentry. The series omits the PGG debriefing. With **Show payment at the end** enabled, once everyone finishes Matching each student sees one table with their two bonuses, one participation fee and the total. The selected Matching round and conversion details are omitted. Estimates update to confirmed amounts when the instructor saves the sheet.

The Double Auction student demo uses the same vertically scrolling trading screen as a formal room at widths of 760 CSS pixels or less.

Select the **Stochastic Evolutionary Games** card on `/demo/select`. At `/evolution/demo`, configure the game and select **Create demo** to enter the teacher lobby. The toolbar now offers **View student screen**, even while admission is open. Switch back to the teacher view to close admission and confirm the start. By default you control one seat and five simulated participants choose independently at random. During decisions and feedback, the same toolbar offers **Pause**, **Resume** and **Advance 30 s** in either view. Pause freezes the clock and simulated participants so you can read both payoffs in the student view. Switching views keeps the demo paused. Only teachers can pause a formal session. The language selector in the header affects only your browser. Reloading clears practice; demo downloads contain practice data only. [Rules and data](evolution.md)

New SEG rooms support up to 10,000 rounds. A coordination choice submits on click, and the controls and payoff matrix stay in place while the realized cell is highlighted. Nash demand uses a 0–1 slider with a configurable step (default 0.1). Each round starts without a selected value. Click or tap the slider track or use the arrow keys to choose, and submit early with Enter or the button. At the cutoff, the last saved value submits automatically. A round without a selection is recorded as a timeout. Settled pairs see **Waiting for other pairs** while room-wide decisions remain open. **Next round in** counts down once feedback starts for the whole room. The countdown stays in place as the status changes.

Sign in at the teacher entry and open **Demo Model** to choose an experiment at `/demo/select`. Opening a demo or screen-size preview directly first takes you to teacher login, then returns you to that page. A student room session grants access only to the classroom experiment. The teacher key is submitted by POST even before JavaScript loads, so it stays out of the URL.

Select **市場実験室** or **戻る** in the demo header to return to the demo experiment list.

Double Auction, EMH, and Stochastic Evolutionary Games demos support up to 5,000 seats, including the seat you control. The Judgement demo previews individual tasks in each browser without seat allocation.

For Stag Hunt v3, enter **Decision time (s)** at creation (default 5, decimals allowed). Feedback lasts 1 second. The demo simulates 149 of the 150 seats. The controls stay at the top in both views. Reloading in the same tab restores the locked settings in the lobby and resets practice progress. See the [evolution game guide](evolution.md).

Use the teacher view to rehearse the live start and end checks. Cancel PGG during the start countdown, or Matching and Double Auction within the initial five seconds. Demo retains sample answers and practice navigation.

## Double Auction

Open [`/demo`](https://exp-all-in-one.vercel.app/demo) directly or choose Double Auction from the demo list. It starts with the same settings form used for production experiments. The defaults are one market and 16 participants; institutions, periods per institution, markets, participants, and timing are configurable using the same validation rules as room creation.

1. **デモルームを作成** opens a teacher view containing you and virtual participants. Use **作成前に詳細を設定** for detailed configuration before creation. Before starting, **実験設定を変更** can change institutions, periods, timing, values, and costs.
2. Close admission manually or let the timer assign markets and trading roles. After confirming **実験を開始**, you have five seconds to cancel before the usual five-second trading countdown. Preview the transition with **学生画面を見る**.
3. Each selected institution runs for its configured number of periods. CDA trades through the order book; Call clears public orders together at the deadline; Posted lets all buyers purchase directly at sellers' published prices.
4. **教員画面を見る** shows all-market results and both sides' orders, conditions, and profits for the selected market. The teacher view always displays both sides; roles cannot be switched there.
5. **一時停止** stops every market clock and virtual participant. **30秒進める** advances time while processing clearings and purchases. The last period of each institution has an eight-second results view before advancing, and the demo ends after the configured total periods. Switching to the teacher view does not place orders or make purchases on your behalf.
6. **実験設定に戻る** returns to the settings form with the previous institutions, periods, participant count, and timing preserved, ready to adjust and create a new demo.

The demo uses production matching, clearing, inventory, and profit calculations, but has demo-specific initial values and costs. Changing attendance samples or duplicates conditions using the production method. In CDA, the first three seconds of each period allow time to think; virtual buyers and sellers then submit orders every two seconds, initially leaving a larger profit margin and gradually reducing it. Call and Posted use fixed margins. These behaviors do not model human learning or price convergence.

State exists only in browser memory, with no writes to APIs, cookies, or Neon. Reloading returns to the initial settings screen. Changing roles or selecting **やり直す** resets progress with the configured composition. Progress pauses in background tabs.

### Screen-size preview

Open [`/demo/preview`](https://exp-all-in-one.vercel.app/demo/preview), or the link under **デモについて**, for an interactive laptop-size preview. Seven presets cover 1366×768 at 100%, 1920×1080 at 125%, 150%, and 100%, a 14-inch MacBook Pro at 1512×982 with Retina 2×, and 11- and 13-inch iPad Pro displays. Optionally subtract 120 CSS px for browser and operating-system bars.

The MacBook Pro preset converts 3024×1964 physical pixels to logical dimensions at 2×, giving 1512×862 CSS px after the reserved height. Actual browser and system overhead varies. A single fixed-size iframe displays `/demo`, so changing dimensions does not reload the demo or discard trading or teacher-view state. **全体に合わせる** scales only the outer display; **原寸** displays at 100%. The viewport dimensions and preview scale are both shown. Only same-origin `/demo` and `/emh/demo` embedding is allowed; teacher and production experiment pages remain protected against embedding.

The preview also starts with the teacher settings form. After creation, start, pause, reset, role selection, and return-to-settings controls sit outside the frame, preserving the experiment's display height. A same-origin React Portal controls the same demo session. Ordinary `/demo` keeps its control panel inside the page.

## EMH

The interface labels prices, dividends, trading balances and scores in yen.

After starting, a five-second countdown appears directly above the personal conditions panel in its trading-screen position, highlighted with an arrow and border. The page scrolls to reveal it if needed. Pausing also freezes the countdown.

[EMH Demo Model](https://exp-all-in-one.vercel.app/emh/demo) offers **実験1（固定配当）** (fixed dividends) and **実験2（抽選配当）** (dividends determined by a draw). Experiment 1 uses the same settings form, validation limits and defaults as the formal experiment. Set initial securities, target size, type ratios and A/B period duration, then choose **デモルームを作成**. The default is you and eight simulated participants. Changing the demo attendance automatically allocates markets of 3–12 participants.

Saving settings during admission, confirming and locking allocation, and explicitly releasing it before starting follow the formal workflow. Starting does not redraw confirmed types. Rounds, trade-attempt duration and break duration are configurable (defaults: 6 rounds, 30 seconds and 60 seconds). Securities, timing, payouts and efficiency use the shared engine. Practice A/B dividends in yen for types 1–3 are 120/40, 100/60 and 150/30; private classroom dividends are not used.

Experiment 2 also allocates markets automatically, with 3–999 participants per market. The default is you and 11 simulated participants. Configure initial securities, target size, type ratios, the consecutive unsuccessful-attempt limit, insider start round and number per type, state probabilities and dividends. At start, each round’s state is drawn independently from those probabilities and reflected in Clues. All markets share the draws. Use the toolbar to switch the market you are viewing. Default practice dividends in yen are 80/110/170, 60/180/100 and 140/120/90, which differ from formal defaults. Virtual participants trade using their own information.

Both EMH experiments share the formal conditions panel: the buy and sell sides each place the limit and market buttons side by side. The order book lists price and quantity for both teachers and students. Students can see their own resting limits marked in the list and bar chart. Those limits stay active through other quotes, trades and individual timeouts until period end, unless filled, amended or cancelled. Experiment 2 groups state dividends, probabilities, expected dividend and the Clue, highlights the realized state card at round end, and shows trade and personal round records. Teachers can expand or collapse conditions with **実験条件**.

The EMH demo control panel switches between teacher and student views, pauses, advances 30 seconds or to the next period, restarts, and returns to settings. Fast-forward processes virtual trades and deadlines in order; it is disabled during the countdown and while paused. **やり直す** keeps the settings and resets allocation and progress. The screen-size preview places the control panel outside the frame.

Open the EMH screen-size preview at `/emh/demo/preview` or with **画面サイズ別プレビュー** on the demo setup page. Choose desktop, iPad or phone dimensions; the experiment screen and progress remain intact when switching sizes. You can reserve 120px for browser and system bars and choose fit-to-window or actual size.

**設定を見直す** restores the currently saved settings to the form and resets progress when another demo room is created. Reloading returns to the default settings page. State remains in browser memory, with no production room or Neon writes. See the [formal experiment conditions](emh.md).

## Judgement under Uncertainty

Task cards, selected count/list and randomization settings are shared with formal experiments. Use **デモを開始** in the right control panel; on narrow screens the panel moves above the cards. Setup supports Japanese, Chinese and English, and closing the preview retains the current selection. The preview opens in the teacher's selected language and also allows switching within the student view.

[Judgement Demo Model](https://exp-all-in-one.vercel.app/judgment/demo) previews the student screens after task selection. Circular **i** buttons open task details. The preview does not save answers and pauses time limits. Use the isolated local verification flow to check production timing and answer persistence.

Everyone can quote in EMH. Accepting an opposing price or submitting a crossing quote immediately trades one unit. Students see anonymous trade records and their own resting orders highlighted in the book. In Experiment 1, the score becomes final at the end of B or when the teacher ends the experiment.

## Stag Hunt: Neighbors (H5)

Open the Stochastic Evolutionary Games demo (`/evolution/demo`) and select **Stag Hunt: Neighbors** in the **Game** menu. Your seat and 149 simulated participants are assigned to the ring. Payoff timing is pending.

---

[Home](../../../README.en.md) · [Classroom guide](classroom.md) · [Double Auction](double-auction.md) · [EMH asset market experiment](emh.md) · [Judgement under Uncertainty](judgment.md) · [Development, deployment and verification](development.md)

## Public Goods Games

Choose **Public Goods Games** in the teacher demo list. Under **Experiment settings**, select Professor (default), Senior, Senior pilot or Integrated. Select **View instructions** to create a demo. Demos skip the consent screen and stay separate from research room lists and exports.

New Senior pilot rooms pay 0.25 JPY per main point, 1 JPY per pre-task point and 10 JPY per correct forecast. The PGG subtotal rounds up in units of 1,280/12 JPY and then to the nearest yen, capped at four units (427 JPY). Robots receive no payment.

Select **教員画面を見る** to see the same progress table and round management layout as the live teacher view. Simulated IDs start at D000001 in entry order.

The four steps cover allocation and timing, group contributions, scoring and the next stages. You can revise the example without submitting it. Use × or Esc to close the tour and 説明を再開 to resume. In demos, select 本番へ after closing to skip preparation. Senior and Integrated start the quiz clock on completing the tour.

In Professor, both practice rounds use the main round layout. Markers 1 and 2 sit at the left of the progress strip with the current round highlighted. Practice is untimed, unpaid and recorded separately. Choose an allocation, review the result and select 次のラウンドへ to continue.

In 1回だけの課題, choose an allocation without knowing the other four contributions, then fill the eleven conditional responses from top to bottom. Professor uses the enabled questions. The active row is green. Choose a score from the panel on the right or, on phones, directly below the row. The panel advances to the next unanswered row. Select any row to edit it, then select 回答を確定 to submit.

The first round shows dashes for previous results. The calculation sits above the labels for each value. In Senior and Integrated the chart shows you first, then peers in letter order. Quiz choices are shuffled per participant. The one-round task defaults to five minutes.

Under **Timing (s)**, set the decision and feedback times for all rounds. Senior and Integrated also offer forecast and group notice times. Open **Setup & rounds** to set the countdown, quiz and pre-task times where applicable. In Senior and Integrated, enter a number for question 3 and select one option for each of the other four questions. All countdowns show the remaining seconds in red. Senior and Integrated also show a countdown bar for the quiz and the one-time task (1回だけの課題). The timer stays at the top as you scroll and keeps running when you switch to the teacher view. Select a round to override its times. Leave fields blank to use the shared values. The estimate includes the opening countdown and main rounds, excluding practice and preparation. **Reset times** clears all timing changes.

**Back to settings** keeps your selection for editing. For a demo already in progress, use the same preset, seats, rounds and times in the same tab and choose **Resume demo**. Reloading the demo restores your progress. Once the demo ends, **やり直す** returns you to settings.

The professor preset defaults to 30 seats and 24 rounds. Choose 30–150 seats in steps of 30 and 1–24 rounds. All seats except yours are simulated. With at least nine rounds, use the demo toolbar’s **割付条件** selector to choose the condition for your group. It defaults to automatic assignment and stays editable through round 8 feedback. The assignment locks when round 9 starts. Choose B to demonstrate the regrouping notice. A exchanges members only if both groups have eligible candidates. C keeps the groups fixed.

Senior and Integrated default to 100 seats. Choose any count from 70 to 100. Leftover seats are drawn randomly. If your seat is selected to wait, choose やり直す to restart. You control one seat and the computer fills the rest. There are 24 rounds and six identically worded forecasts. Before forecasting in rounds 9 and 17, participants see a notice and a table. Senior identifies the departing member. Integrated hides the departure and reassigns letters. Submit or skip the two closing questions to view payment and the debrief. [Rules and data](pgg.md)

## Matching

The Chen demo processes rankings immediately in your browser. If submitting takes you straight to the next round or the results, a brief confirmation such as **Round 1 submitted** identifies the round you just completed.

The Chen–Sönmez demo defaults to three companies and three seats per group. Settings save automatically. Choose **Save settings** to save immediately. Recreating the demo in the same browser restores the settings and resets simulated attendance and progress. Each step in a demo series has its own settings. **Information disclosure** defaults to **Basic information only**. Choose **Full information** to show company priorities above the applicant payoff table. Drag the three items under **Algorithm order** to reorder the rounds. The student view shows the applicant role before the demo starts. Once it starts, the number above the payoff table follows the selected applicant.

Set simulated attendance and grouping, then select a group and an applicant to inspect their view. Your selected seat in group 1 is fixed for all three rounds at the first submission or the first deadline. As in a classroom room, A (technical) has higher quality for odd applicant numbers shown within the group, and B (planning) for even numbers. Quality and individual fit determine one payoff table for all three rounds. Each rank has a distinct whole-number payoff. With three companies, the payoffs are 16, 9 and 2. With 20, they decrease by one point per rank from 21 to 2. Other seats submit their point rankings. The student sees their results after round three ends. The teacher sees individual hires as each group finishes a round. Demo seats have no join nickname (—), and robot seats are labeled **Robot**. Select ⓘ next to **Stable groups** for the definition. The attendance table is available in classroom rooms that record actual admissions.

Rounds default to 120 seconds with an unlimited option. A warning appears with 30 seconds left. In the teacher view, add 30 seconds or confirm a 10-second countdown to close a round. The clock keeps running when switching views or inspecting another group. At the deadline a robot ranks all companies by points for a missing submission. The student earns zero for that round and plays again next round. Results and CSVs separate match points and actual points. [Timing and data](matching.md)
Kojima–Pathak uses score cutoffs throughout nine markets, with four rounds each (36 total) or three in Short (27 total). Instructions precede six quiz questions, two unpaid practice rounds and the main rounds. Select **Next** to start the first practice round with the guide open. In live rooms and demos, **Screen tour** is available only on the decision and result screens of both practice rounds.

Kojima live rooms and demos default to Custom with an editable 30 JPY per point and payment display off. The OSF preset draws one of 36 main rounds uniformly, calculates the Matching bonus separately at 8 JPY per point and shows it by default.

In new rooms and demos, the first unpaid practice shows how a high cutoff can leave a position vacant. The second shows how raising the cutoff can improve the score. Existing rooms keep their original practice. Change Participant number (default 1) during setup, while waiting or while answering in the demo. Higher numbers add participants and simulate earlier rounds for them. Switching shows the selected participant’s progress. Submitted answers and current drafts stay with their original participant.

Demo attendance defaults to one and supports up to 5,000. All participants except the one you select advance automatically. The teacher view shows progress and offers the same CSV as live rooms. [Kojima–Pathak](matching.md)

[Matching](matching.md) · Standalone Kojima–Pathak OSF rooms and demos offer three choices under **Extension**. None (36 rounds) is the default. KP regularity gives 48 rounds and KP + AKL gives 52. The core and extension each have one independent draw. **Show payment at the end** defaults to on and retains its setting when the extension changes.
