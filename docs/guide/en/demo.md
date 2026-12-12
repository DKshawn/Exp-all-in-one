# Demo Model

Use the globe icon at the top right to choose the display language on demo selection, setup, and preview pages. Switching languages preserves demo progress and any settings you entered.

The demo list and screens use a yellow theme, with the demo-mode label in plain gold text beside the site name. The label and current round use the same gold (`#F4CB51`) as the Resume button. The blue-purple **DEMOモードを終了** button returns to the corresponding teacher setup, or to teacher experiment selection from the demo list.

[日本語](../ja/demo.md) · [中文](../zh-CN/demo.md) · [English](../en/demo.md)

The Double Auction student demo uses the same vertically scrolling trading screen as a formal room at widths of 760 CSS pixels or less.

Select the **Stochastic Evolutionary Games** card on `/demo/select`. At `/evolution/demo`, configure the game and select **Create demo** to enter the teacher lobby. The toolbar now offers **View student screen**, even while admission is open. Switch back to the teacher view to close admission and confirm the start. By default you control one seat and five simulated participants choose independently at random. During decisions and feedback, the same toolbar offers **Pause**, **Resume** and **Advance 30 s** in either view. Pause freezes the clock and simulated participants so you can read both payoffs in the student view. Switching views keeps the demo paused. Only teachers can pause a formal session. The language selector in the header affects only your browser. Reloading clears practice; demo downloads contain practice data only. [Rules and data](evolution.md)

New SEG rooms support up to 10,000 rounds. A coordination choice submits on click, and the controls and payoff matrix stay in place while the realized cell is highlighted. Nash demand uses a 0–1 slider with a configurable step (default 0.1). Each round starts without a selected value. Click or tap the slider track or use the arrow keys to choose, and submit early with Enter or the button. At the cutoff, the last saved value submits automatically. A round without a selection is recorded as a timeout. Settled pairs see **Waiting for other pairs** while room-wide decisions remain open. **Next round in** counts down once feedback starts for the whole room. The countdown stays in place as the status changes.

Sign in at the teacher entry and open **Demo Model** to choose an experiment at `/demo/select`. Opening a demo or screen-size preview directly first takes you to teacher login, then returns you to that page. A student room session grants access only to the classroom experiment. The teacher key is submitted by POST even before JavaScript loads, so it stays out of the URL.

Select **市場実験室** or **戻る** in the demo header to return to the demo experiment list.

Double Auction, EMH, and Stochastic Evolutionary Games demos support up to 5,000 seats, including the seat you control. The Judgement demo previews individual tasks in each browser without seat allocation.

For Stag Hunt v3, enter **Decision time (s)** at creation (default 5, decimals allowed). Feedback lasts 1 second. The demo simulates 149 of the 150 seats. The controls stay at the top in both views. Reloading in the same tab restores the locked settings in the lobby and resets practice progress. See the [evolution game guide](evolution.md).

## Double Auction

Open [`/demo`](https://exp-all-in-one.vercel.app/demo) directly or choose Double Auction from the demo list. It starts with the same settings form used for production experiments. The defaults are one market and 16 participants; institutions, periods per institution, markets, participants, and timing are configurable using the same validation rules as room creation.

1. **デモルームを作成** opens a teacher view containing you and virtual participants. Use **作成前に詳細を設定** for detailed configuration before creation. Before starting, **実験設定を変更** can change institutions, periods, timing, values, and costs.
2. Close admission with **入室を締め切って割り当て** or the admission timer to allocate actual participants to markets and buyer/seller roles. **実験を開始** begins a five-second countdown before trading. **学生画面を見る** shows the transition from waiting to trading.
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

Choose **Public Goods Games** in the teacher’s demo list to open **Experiment settings**. Select Professor (default), Senior or Integrated. The integrated preset lets you change the seat count. Check the groups and rounds, then choose **Review consent** to read the Japanese form and examples of the six study terms. The demo room is created only after you check the consent box and continue. Demo rooms are excluded from research room management and research exports.

**Back to settings** keeps your selection for editing. For a demo already in progress, select the same preset and seat count in the same tab and choose **Resume demo**. Reloading the demo restores your progress. Once the demo ends, **やり直す** returns you to settings.

The professor preset has one user and 29 computer seats. Use the demo toolbar’s **割付条件** selector to choose the condition for your group. It defaults to automatic assignment and stays editable through round 8 feedback. The assignment locks when round 9 starts. Choose B to demonstrate the regrouping notice. A exchanges members only if both groups have eligible candidates. C keeps the groups fixed.

The integrated demo defaults to 150 seats and allows 100 or pilot sizes of 20, 25 and 30. All seats except yours are simulated. Rounds 9 and 17 announce whether your group changed. Review your last three anonymous group results and answer or skip two perception questions after the final round.

The paired preset has one user and 99 computer seats, with exchanges in rounds 9 and 17 and six predictions. Narrow screens display previous results and the allocation buttons in a compact layout. [Rules and data](pgg.md)

## Matching

The Chen–Sönmez demo starts with three companies and three seats. Set simulated attendance and grouping, then select a group and an applicant to inspect their view. In group 1 the first submission fixes the seat you control for all three rounds. As in a classroom room, A (technical) has higher quality for odd applicant numbers shown within the group, and B (planning) for even numbers. Quality and individual fit determine one payoff table for all three rounds. Each rank has a distinct whole-number payoff. With three companies, the payoffs are 16, 9 and 2. With 20, they decrease by one point per rank from 21 to 2. Other seats submit their point rankings. The student sees their results after the third submission. The teacher sees individual hires as each group finishes a round. Demo seats have no join nickname (—), and robot seats are labeled **Robot**. Select ⓘ next to **Stable groups** for the definition. The attendance table is available in classroom rooms that record actual admissions. **Kojima–Pathak｜Large Matching Market Theory** shares the full classroom setup form (presets, schedule, job/neutral wording, format order, base exchange rate, quiz (six questions in Period 1 and one in Period 2) and practice toggles, and soft prompt seconds) and defaults to the **Quick (7 rounds: 3 T + 4 L/LS)** schedule. A transition screen introduces each quiz, practice round and the final payment. In the standard 28 rounds, both 2,000-applicant cutoff markets open directly on the question and start the response timer. Each score band has the same rounded frame as a candidate card. Hovering over a boundary shows “Line here” at its center. Participants select a line, check the displayed cutoff, and confirm on the same screen. Selecting a line colors the accepted score bands or candidate cards above it green and the declined ones below it red. Hovering over a boundary previews it as a dashed line. The selected line stays solid, and the colors change only when a new line is selected. Selecting the line above 95–100 shows “Decline all”. Confirming it leaves the position vacant for zero points. On screens that only announce the next activity, the message is centered in a compact box, with Next below its right edge. Answer cards have a submit button at the bottom right. Disabled quizzes and practice rounds are skipped. In list rounds, rank acceptable applicants in the Accept column starting with your first choice, and place the rest in Decline. The green bar spans both periods. Each completed quiz question, practice round, or main round fills one segment, counting only enabled activities. The decision reminder appears in a small centered box. Its outline pulses slowly three times, or stays still with reduced motion enabled. In list rounds, each heading shows the number of applicants in that section. Selecting a line marks each candidate card with a rank or “Decline”. On the main decision screen, the market description starts at the upper left, with the standard exchange rate on the right of the same line. The finish screen shows the selected round’s score. Each main question states the number of firms, the number of applicants, and how many firms each applicant can list. Practice shows the market size only in the description: 8 firms, 8 applicants and 8 firms per preference list. The last line of the market information starts with a “Line format” or “List format” label. In line rounds, choose a cutoff. In list rounds, rank applicants in Accept and place the rest in Decline. In both 2,000-applicant cutoff markets, the score table follows its heading directly. The timed reminder reads “Choose where to place the cutoff.” in line rounds and “Please finalize your list” in list rounds. Once either demo starts, the panel above the experiment offers **View teacher** on the student screen and **View student screen** on the teacher screen, and both offer **Back to experiment selection**. The student screen is titled **Matching**. [Rules and data](matching.md)

After creating a Kojima demo, set **Demo attendance** (default 1, maximum 5,000): you operate Participant 1 while simulated peers progress automatically across the schedule’s sequences and ten market banks. The teacher view shows each participant’s sequence, bank, format order, stage, quiz errors, rank errors, and payout, and downloads the exact same CSV format as formal rooms. A round’s reminder and elapsed time start when that round opens. The CSV counts every move and keeps details for the first 250. The final submission fixes the payout. Practice and main round results highlight the score earned and summarize the cutoff range and actual outcome in one sentence. Accepting or declining everyone and splitting a tie are described directly. A list that accepts a lower score while declining a higher one shows the number accepted. Only an unmatched participant also sees what would have happened in the same round if they had listed everyone in descending score order, including whether the position would still have stayed vacant. The demo uses the classroom market bank and assignment rule for all three schedules. The standard 28 rounds pay 30 JPY per point throughout: 12 small-market rounds, 8 large-market rounds with ten visible candidates, and 4 score-cutoff rounds each with short and complete lists in markets of 2,000. Practice and main rounds show the result as soon as the participant submits a choice. Standard uses eight sequences and ten market banks; the shorter schedules use twelve sequences.
