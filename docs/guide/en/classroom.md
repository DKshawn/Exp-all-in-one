# Illustrated platform guide

[日本語](../ja/classroom.md) · [中文](../zh-CN/classroom.md) · [English](../en/classroom.md)

When the student screen detects a resumption, deadline change, cancelled start or a move forward or back in a combined session, a notice appears at the top for eight seconds. No acknowledgement is needed. After joining, reopening the same task in the same tab restores the local draft. Local drafts do not follow a student to another device or survive closing the tab. The server determines submission status.

On phones, Double Auction students can scroll through their order controls, market and records. Ranking tasks also support selecting an item and then its rank. Stochastic game participants can switch the current page's language even when the browser blocks preference storage.

Teachers can end the current experiment by confirming the red **実験を終了** button. In EMH and Double Auction this ends all markets in the room.

In Stochastic Evolutionary Games, teachers and students each choose their own display language in the page header. Group count remains editable during admission. Close manually or start the 5–3600 second admission timer (default 60). Pause, resume or reset it as needed. When time expires, admission closes if every group can pair at least two people. Otherwise it stays open. Reopen before starting to admit more participants and draw a new allocation at the next cutoff. [Rules and data](evolution.md)

New SEG rooms support up to 10,000 rounds. A coordination choice submits on click, and the controls and payoff matrix stay in place while the realized cell is highlighted. Nash demand uses a 0–1 slider with a configurable step (default 0.1). Each round starts without a selected value. Click or tap the slider track or use the arrow keys to choose, and submit early with Enter or the button. At the cutoff, the last saved value submits automatically. A round without a selection is recorded as a timeout. Settled pairs see **Waiting for other pairs** while room-wide decisions remain open. **Next round in** counts down once feedback starts for the whole room. The countdown stays in place as the status changes.

In EMH and Stochastic Evolutionary Games, teachers and students see completed rounds in bright green. The current round has a double ring, gold in demos and purple in formal rooms.

Student waiting screens use a consistent design. In EMH, a five-second preparation countdown appears in the center of the student screen after the teacher starts, before trading begins.

[Teacher entry](https://exp-all-in-one.vercel.app/teacher) · [Student entry](https://exp-all-in-one.vercel.app)

Create a room, bring students in, run the experiment, and download the results. Screenshots show a local sample classroom in the default Japanese interface; use the online entry links above for class. The creation and download panels use Double Auction as the example.

On experiment setup and re-entry pages, use **戻る** in the header to return to experiment selection. After opening **ルーム管理** from a Double Auction room, use **ルーム … に戻る** in the teacher home page header to return to that room.

Judgement room creation places task cards beside the selection and create controls; on narrow screens controls appear above the cards. See the [Judgement guide](judgment.md) for language switching and controls during a run.

In CDA and EMH, switch the order book between the list (一覧) and the bar chart (棒グラフ). Student views mark their own orders and omit other participant identifiers. Each experiment module keeps its own order and settlement rules.

In formal setup or Demo, choose **Stag Hunt: Neighbors** in the Stochastic Evolutionary Games **Game** menu. Room management lists it under Stochastic Evolutionary Games. [Rules and data](evolution.md)
In Stag Hunt v3, a green prompt above the student’s buttons and three brief border pulses indicate when they can revise. The progress panel shows their latest settled choice and payoff until the next settlement. At creation, choose group-average scoring or one random match within each group per participant. The history chart is hidden by default. [Rules and data](evolution.md)

## Run a series in one class

1. On the teacher page, choose **Combine experiments** and select 2–6 items. You can select more than one item on the same card. For example, checking both Chen–Sönmez and Kojima–Pathak under Matching opens two setup steps with the corresponding versions preselected. Use the up and down buttons to change the order or **Add another** to repeat an item. Open a card directly for a single experiment.

   To run several institutions in one room, select **Multiple institutions** under Double Auction. To run several tasks in one room, select **Multiple studies** under Judgement. Selecting individual institutions or tasks lets the teacher move the class between them one at a time.

2. Choose **Configure series**, set up each experiment, then choose the shared room password and student entry fields. Nickname and student ID are selected by default. When a series includes Judgement and collects student IDs, each ID must have seven digits. Select **Create series**.
3. Share one room code or join link. Students join once. New students need an open seat in every experiment. Check each capacity and have everyone join before starting.
4. Confirm **Next experiment** after completion. Skipping an unstarted step requires a separate confirmation. Undo the switch only before assignment or activity in the new step. Running and paused sessions, PGG quizzes, pre-tasks and surveys awaiting release block the switch.
5. Use the same code to re-enter. Teachers can open previous experiments by number and download results separately. Room management shows one entry for the series. Deleting it removes data for every experiment in the series.
6. Choose **Download all CSVs** from the current experiment or any earlier experiment. The ZIP file `series-<shared code>-csv.zip` contains one folder per experiment, such as `01_Kojima–Pathak` and `02_PGG · 先輩案`. The number and title from setup keep repeated names separate. Each folder contains `attendance.csv` and the CSVs available at download time. Experiments that have not run may have header-only files. Download research JSON separately from each experiment.

Create a two-part series with Senior pilot followed by Kojima–Pathak OSF. After PGG, select Next experiment and open Combined payments on the Matching teacher screen. Shared participant IDs link the independent bonuses. The participation fee is added once (default 90 minutes, 1,920 JPY). Adjust attendance in five-minute increments. Once all rows are complete and verified, save the sheet and download the payment CSV. Incomplete runs, unmatched IDs and withdrawals produce a review CSV with blank totals for affected rows. The saved attendance time and itemized payments belong to this series. Independent demos do not share a roster.

Configure every demo before starting the series. PGG Pilot and Matching OSF share simulated participant IDs. PGG fillers are excluded from Matching and the payment sheet. Export the demo sheet as CSV before reloading the page, which resets progress and the sheet.

In live and demo PGG Pilot → Matching OSF series, keep the page open when the red reminder appears after the PGG survey. If you accidentally close a live room, rejoin with the original room code and student ID under the default settings. Enter your original PIN if enabled. Confirming withdrawal in PGG prevents reentry. The series omits the PGG debriefing. With **Show payment at the end** enabled, once everyone finishes Matching each student sees one table with their two bonuses, one participation fee and the total. The selected Matching round and conversion details are omitted. Estimates update to confirmed amounts when the instructor saves the sheet.

## 1. Choose an experiment and create a room

Open the teacher entry, enter the administrator-provided **教員用キー**, and click **ログイン**. After authentication, select an experiment or manage saved rooms from the same entry.

![Teacher login: enter the shared key once](../images/teacher-login.png)

![Authenticated teacher entry: experiment selection and room management](../images/teacher-entry.png)

Enter the experiment name, review settings and set a room teacher password of at least eight characters. Click **ルーム作成** to open the teacher view; the teacher key is not requested again.

![Create a room: experiment name, settings and room teacher password](../images/create-room.png)

EMH supports initial securities, target market size, type ratios and period duration. Save settings while admission is open; confirming allocation locks the conditions. See [EMH settings](emh.md).

| Item                                   | Used by                             | Purpose                                                            |
| -------------------------------------- | ----------------------------------- | ------------------------------------------------------------------ |
| Teacher key — 教員用キー               | Teachers                            | Provided by the administrator for teacher-entry login              |
| Room teacher password — 教員パスワード | Teacher                             | Set when creating a room; used to re-enter that room               |
| Room code — ルームコード               | Shared by the teacher with students | Identifies the classroom; it is separate from the teacher password |
| Four-digit PIN                         | Each student                        | Used to rejoin when enabled                                        |

Students need the student entry, room code, and their own entry details. Do not share the teacher key or room teacher password.

Use the globe icon at the top right of the header to choose Japanese, Chinese, or English. The browser shares the preference across teacher home, room management, and supported settings. Switching languages preserves your entries.

## 2. Share the entry and let students join

In Double Auction, EMH and Stochastic Evolutionary Games, click **参加リンクをコピー** in the teacher's room and share the copied address with the class. During admission it opens the student entry with the six-character code filled in. If the browser blocks clipboard access, select the address shown and copy it manually.

![Teacher controls example: room code, attendance, copy participation link, and Dashboard](../images/share-room.png)

Under **Student entry fields**, new rooms start with nickname (up to 24 characters) and student ID (up to seven characters) selected. The four-digit reentry PIN is off by default. Keep at least the ID or PIN enabled. Judgement under Uncertainty requires seven digits when student ID is enabled. Students enter the room code, fill in the fields shown and select **Join room**. If the browser remembers the student session for this room or the student follows a recovery link from the experiment, **Reentry** appears next to the room code and the button reads **Rejoin room**. The PIN field shows only “4 digits” as its format hint. Errors include a reason and code.

![Joining a room where the teacher also enabled the reentry PIN](../images/student-join.png)

| Enabled fields                                 | How to rejoin                                                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Student ID and PIN, with or without a nickname | Original student ID and PIN                                                                  |
| Student ID alone or with nickname              | Enter the ID once. It also acts as the password, so anyone who knows it can rejoin the seat  |
| Nickname and PIN                               | Original nickname and PIN                                                                    |
| PIN only                                       | Original browser cookie and PIN. Changing devices or clearing cookies prevents seat recovery |

With student IDs enabled, nicknames may repeat. When the room uses a nickname and student ID without a PIN, enter both on the first visit. Rejoin using only the student ID. A different browser may show the nickname field. Returning students can leave it blank and keep their original nickname.

Attendance CSV has one row per student, excluding bots. Attendance and individual results use the self-reported `student_id` or, when disabled, a room-specific `participant_no`. Disabling nicknames leaves `nickname` blank. Older information never collected cannot be recovered.

The room check times out after 8 seconds. The page retries at increasing intervals. If the check is still pending, reconnecting or returning to the page triggers an immediate retry. Changing the code cancels the previous check. If the room cannot be found, check the code. The page never automatically resubmits a join request.

The student homepage is for joining a classroom with its room code. The teacher chooses the experiment and explains its rules. After joining, keep the page open, wait for the start, and follow the teacher’s explanation and the prompts on your own screen.

Formal rooms support up to 5,000 registrations. Existing students can rejoin full rooms under the rules above. See each experiment guide for its capacity and grouping rules.

## 3. Check attendance and run the experiment

In the teacher view, check attendance and settings, complete the preparation shown for the selected experiment, and use its start control. Preparation, grouping, and start requirements differ between experiments. If the start button is missing or unavailable, complete the steps shown on screen first.

During the session, the teacher monitors overall progress and uses the selected experiment's pause, resume, or finish controls as needed. Students trade or answer tasks on their own screens. Check the class's progress before finishing, and read any confirmation dialog before proceeding.

## 4. Download results and keep the room

Choose the files you need in the teacher view's download area. Double Auction opens the panel below through **Dashboard**. Other experiments have their own export controls; file formats and fields depend on the experiment.

![Double Auction Dashboard download area: CSV records and JSON settings](../images/download-results.png)

In Double Auction, attempting to download records that do not exist yet shows a no-data message. Use the saved files for classroom discussion and analysis. Saved rooms remain accessible through the teacher entry. Download any required data before deleting a room.

## Re-entry and room management

| Task                                   | Action                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Re-enter using a room code             | On the teacher home page, click **教員として再入室** and enter the code and the teacher password set at creation                                   |
| Returning after closing the page       | Open the same room and enter the original details. PIN-only rooms require the original browser                                                     |
| Find an earlier room                   | Under **ルーム管理** on the teacher home page, search by experiment name or code, or filter by experiment, creation month (Japan time), and status |
| Re-enter or view results from the list | Click the room's **結果・ダウンロード / 再入室**, then enter its teacher password                                                                  |

Login state is scoped by room and role. Ordinary tabs in one browser can show the teacher and student views together. To simulate multiple students, use a separate device or browser profile for each.

Rooms appear newest first, each with an experiment label. Under **実験**, choose **実験1（固定配当）** or **実験2（抽選配当）** for EMH, or **協調ゲーム** (Coordination game) or **ナッシュ要求ゲーム** (Nash demand game) for SEG. **EMH（すべて）** and **SEG（すべて）** each show both variants in their group. The list includes the experiment name, code, creation time, status, market count, attendance, progress, and periods per institution. Load another 20 entries at a time. The platform uses a shared teacher key for online creation and management. Locally, the list shows rooms in the database selected on that computer.

Enter the teacher key once at the teacher entry. The same browser stays signed in for eight hours across reloads, experiment changes, room creation and management. Sign in again after logout, expiry or a key change; each room keeps its separate teacher password. The teacher key is submitted by POST even before JavaScript loads, so it stays out of the URL.

Archiving hides an unstarted or completed room from the main list and preserves its code and data. Restore it from the archive. For permanent deletion, archive first, check each experiment’s record count and enter the room code. A series includes all steps, participants, responses, trades and history. Active experiments block deletion. Permanent deletion is irreversible.

## Try it before class

Use **Demo Model** on the teacher experiment selection page to open the shared list, identified by the plain gold demo-mode label in the header. Direct demo links use the same teacher login. The entries are [Double Auction](https://exp-all-in-one.vercel.app/demo), [EMH](https://exp-all-in-one.vercel.app/emh/demo), and [Judgement under Uncertainty](https://exp-all-in-one.vercel.app/judgment/demo). The Judgement demo starts after selecting tasks; answers are not saved and time limits are paused. See [Using Demo Model](demo.md) for details.

The old `doubleauction.vercel.app` address redirects to the new address while preserving the path and query. Anyone who previously joined through the old address needs to re-enter once at the new address.

---

[Home](../../../README.en.md) · [Double Auction](double-auction.md) · [Demo Model](demo.md) · [EMH asset market experiment](emh.md) · [Judgement under Uncertainty](judgment.md) · [Development, deployment and verification](development.md)

## Public Goods Games

Choose **Public Goods Games** to create a pilot or research room. Students use the shared entry form. The study team collects consent separately. For Senior and Integrated, select この人数で開始する once 70–100 participants have completed the pre-task. [Rules and data](pgg.md)

## Matching

For Chen–Sönmez, set the company count (default seven), applicants per group (default 150) or number of groups, algorithm order, time limit and information disclosure in the teacher room. Settings save automatically even before anyone joins. Choose **Save settings** to save immediately. Once students have joined, check the planned groups, robots and hiring limits, then choose **Group and start**. Students submit a ranking once under each of the three algorithms. **Information disclosure** defaults to **Basic information only**. Choose **Full information** to show company priorities above the applicant payoff table. Drag the three items under **Algorithm order** to reorder the rounds. Students see their role on entry and their own applicant number above the payoff table once groups are assigned.

Under Matching, select «Kojima–Pathak｜Large Matching Market Theory», then assign a fixed N or randomize across four sizes. The teacher can start once at least one person has joined. Starting closes admission. Participants progress independently and can re-enter. [Rules and data](matching.md)

[Matching](matching.md) · Standalone Kojima–Pathak OSF rooms and demos offer three choices under **Extension**. None (36 rounds) is the default. KP regularity gives 48 rounds and KP + AKL gives 52. The core and extension each have one independent draw. **Show payment at the end** defaults to on and retains its setting when the extension changes.
