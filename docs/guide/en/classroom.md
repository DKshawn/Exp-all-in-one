# Illustrated platform guide

[日本語](../ja/classroom.md) · [中文](../zh-CN/classroom.md) · [English](../en/classroom.md)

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

## 1. Choose an experiment and create a room

Open the teacher entry, enter the administrator-provided **教員用キー**, and click **ログイン**. After authentication, select an experiment or manage saved rooms from the same entry.

![Teacher login: enter the shared key once](../images/teacher-login.png)

![Authenticated teacher entry: experiment selection and room management](../images/teacher-entry.png)

Enter the experiment name, review settings and set a room teacher password of at least eight characters. Click **ルーム作成** to open the teacher view; the teacher key is not requested again.

![Create a room: experiment name, settings and room teacher password](../images/create-room.png)

EMH supports initial securities, target market size, type ratios and period duration. Save settings while admission is open; confirming allocation locks the conditions. See [EMH settings](emh.md).

| Item                                   | Used by                             | Purpose                                                                                   |
| -------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------- |
| Teacher key — 教員用キー               | Teachers                            | Provided by the administrator for teacher-entry login                                     |
| Room teacher password — 教員パスワード | Teacher                             | Set when creating a room; used to re-enter that room                                      |
| Room code — ルームコード               | Shared by the teacher with students | Identifies the classroom; it is separate from the teacher password                        |
| Four-digit PIN — 暗証番号              | Each student                        | Set by the student; restores their identity together with the same nickname or student ID |

Students need the student entry, room code, and their own entry details. Do not share the teacher key or room teacher password.

Use the globe icon at the top right of the header to choose Japanese, Chinese, or English. The browser shares the preference across teacher home, room management, and supported settings. Switching languages preserves your entries.

## 2. Share the entry and let students join

In Double Auction, EMH and Stochastic Evolutionary Games, click **参加リンクをコピー** in the teacher's room and share the copied address with the class. During admission it opens the student entry with the six-character code filled in. If the browser blocks clipboard access, select the address shown and copy it manually.

![Teacher controls example: room code, attendance, copy participation link, and Dashboard](../images/share-room.png)

Students open the link, check the code, enter a nickname and their own four-digit PIN, and click **入室する**. The nickname field accepts up to seven characters; your teacher may ask you to enter your student ID. For Judgement under Uncertainty, the nickname field becomes **学生証番号**: enter a seven-digit student ID, including leading zeros. Students do not select an experiment; the room code identifies it.

![Student entry example: room code, nickname, four-digit PIN, and join button](../images/student-join.png)

The student homepage is for joining a classroom with its room code. The teacher chooses the experiment and explains its rules. After joining, keep the page open, wait for the start, and follow the teacher’s explanation and the prompts on your own screen.

Each formal room accepts up to 5,000 registrations. Once a room is full, registered students can still reenter with the same student ID or nickname and PIN. See the experiment guides for market and group sizes.

Double Auction on this AI branch retains its separate 9,999-person limit.

## Admit AI students

The local AI console supports both Matching experiments and Public Goods Games practice rooms. Set the model and AI count when creating a room and export decisions and model response times as CSV. In a local practice room, select **Include AI participants** at creation. Room capacity includes humans and AI. AI completes the practice tasks, any configured pre-game measures, and round contributions. Exports identify AI seats and leave their consent fields blank. Formal research rooms use human tickets and consent. Demos use the existing simulated participants.

Set `AI_EXPERIMENTS_ENABLED=1` and bind the local platform to `127.0.0.1` before starting it. Set `AI_EXPERIMENTS_LOCAL_URL` to your local model endpoint (default `http://127.0.0.1:11434/v1`). You can set `AI_EXPERIMENTS_LOCAL_MODEL` and `LOCAL_MODEL_API_KEY` as needed. For OpenAI, set `OPENAI_API_KEY` on the server.

In the Double Auction teacher room, open step 3, **入室締切** (Admission deadline), and select **Include AI participants**. Set the provider, model, and count, then select **Admit AI**. AI can use any remaining places regardless of planned attendance, up to 9,999 human and AI participants combined.

1. Create a Double Auction, EMH, or SEG room, then open the **AI 実験台** dialog on the teacher home. The same dialog is available from rooms with an AI run.
2. Select the room, provider, model, and count, then click **AI を入室させる**. After everyone joins, use **ルームを開く** to assign roles and start the experiment in the room.
3. The console shows decision reasons, response times, accepted operations, and confirmed fills. **AI を停止** stops the AI operations. Control the room separately from the teacher room page. Choose a run under **実行履歴**, then select **CSV を保存** to export its records.

After the first AI students have joined, select the room while admission is still open. Enter the **AI target count** and select **Top up AI** (**AI を補充**). Changing the target from 10 to 50 adds exactly 40 AI students using the same model and request concurrency. The room code and all existing human and AI students stay in place. Wait for the count to reach the target before closing admission. The room's remaining seats limit how many AI students you can add.

For an AI-only experiment, use the teacher account to manage the room. A target of 50 AI students produces 50 participants, with the teacher excluded from the count.

Run status and saved records remain visible after refreshing the browser. A server restart interrupts active runs, and their saved records remain available. SEG supports coordination and both discrete and continuous Nash demand. [AI runner guide](../../../ai-emh/README.en.md)

## 3. Check attendance and run the experiment

In the teacher view, check attendance and settings, complete the preparation shown for the selected experiment, and use its start control. Preparation, grouping, and start requirements differ between experiments. If the start button is missing or unavailable, complete the steps shown on screen first.

During the session, the teacher monitors overall progress and uses the selected experiment's pause, resume, or finish controls as needed. Students trade or answer tasks on their own screens. Check the class's progress before finishing, and read any confirmation dialog before proceeding.

## 4. Download results and keep the room

In Stag Hunt v3, teachers can read Stag → Hare and Hare → Stag rates in **Round results** for all participants or for one group.

Choose the files you need in the teacher view's download area. Double Auction opens the panel below through **Dashboard**. Other experiments have their own export controls; file formats and fields depend on the experiment.

![Double Auction Dashboard download area: CSV records and JSON settings](../images/download-results.png)

In Double Auction, attempting to download records that do not exist yet shows a no-data message. Use the saved files for classroom discussion and analysis. Saved rooms remain accessible through the teacher entry. Download any required data before deleting a room.

## Re-entry and room management

| Task                                                       | Action                                                                                                                                             |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Re-enter using a room code                                 | On the teacher home page, click **教員として再入室** and enter the code and the teacher password set at creation                                   |
| Student returns after closing the page or changing devices | Open the student entry with the same code, nickname or student ID, and original PIN                                                                |
| Find an earlier room                                       | Under **ルーム管理** on the teacher home page, search by experiment name or code, or filter by experiment, creation month (Japan time), and status |
| Re-enter or view results from the list                     | Click the room's **結果・ダウンロード / 再入室**, then enter its teacher password                                                                  |

Login state is scoped by room and role. Ordinary tabs in one browser can show the teacher and student views together. To simulate multiple students, use a separate device or browser profile for each.

Rooms appear newest first, each with an experiment label. Under **実験**, choose **実験1（固定配当）** or **実験2（抽選配当）** for EMH, or **協調ゲーム** (Coordination game) or **ナッシュ要求ゲーム** (Nash demand game) for SEG. **EMH（すべて）** and **SEG（すべて）** each show both variants in their group. The list includes the experiment name, code, creation time, status, market count, attendance, progress, and periods per institution. Load another 20 entries at a time. The platform uses a shared teacher key for online creation and management. Locally, the list shows rooms in the database selected on that computer.

Enter the teacher key once at the teacher entry. The same browser stays signed in for eight hours across reloads, experiment changes, room creation and management. Sign in again after logout, expiry or a key change; each room keeps its separate teacher password. The teacher key is submitted by POST even before JavaScript loads, so it stays out of the URL.

To delete a room, click **このルームを削除** in its confirmation dialog. The room teacher password is not requested again, but the server still checks the teacher login session, except in local environments without a configured key. Deletion also removes participants, markets, trading history, audit logs, and results; active students can no longer use that room. Deletion cannot be undone.

## Try it before class

Use **Demo Model** on the teacher experiment selection page to open the shared list, identified by the plain gold demo-mode label in the header. Direct demo links use the same teacher login. The entries are [Double Auction](https://exp-all-in-one.vercel.app/demo), [EMH](https://exp-all-in-one.vercel.app/emh/demo), and [Judgement under Uncertainty](https://exp-all-in-one.vercel.app/judgment/demo). The Judgement demo starts after selecting tasks; answers are not saved and time limits are paused. See [Using Demo Model](demo.md) for details.

The old `doubleauction.vercel.app` address redirects to the new address while preserving the path and query. Anyone who previously joined through the old address needs to re-enter once at the new address.

---

[Home](../../../README.en.md) · [Double Auction](double-auction.md) · [Demo Model](demo.md) · [EMH asset market experiment](emh.md) · [Judgement under Uncertainty](judgment.md) · [Development, deployment and verification](development.md)

## Public Goods Games

In all three interface languages, teachers select **Public Goods Games** to create a pilot or research room. Students enter the six-character room code at the platform entrance and present a single-use ticket to review the room’s information. Explicit agreement to the Japanese research consent form is required before admission. [Rules and data](pgg.md)

## Matching

Students in both Matching experiments see **Matching** as their room heading. Choose the matching mechanism at creation. In the teacher room, set **Companies** (default seven) together with applicants per group (default 150) or the number of groups. Before starting, use the tables to check the number of groups, applicants per group, total robots and each company’s hiring limit. A group count divides attending students as evenly as possible. Robots fill vacant seats. Each applicant submits the companies they wish to apply to in preference order. Only listed companies can hire them. Each group completes matching when all reports arrive. Re-enter from room management to download the CSV. Under Matching, select «Kojima–Pathak｜Large Matching Market Theory», then assign a fixed N or randomize across four sizes. The teacher can start once at least one person has joined. Starting closes admission. Participants progress independently and can re-enter. [Rules and data](matching.md)
