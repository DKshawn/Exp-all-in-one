import { removeFixture } from "./helpers/fixture-room";
import { testStudent } from "../helpers/student";
import {
  checkCountdownColor,
  createPggRoom,
  checkMemberNames,
  checkExchangeTable,
  checkPrePicker,
  checkScoreLayout,
  checkStudentEntry,
  takeTour,
} from "./helpers/pgg-tour";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { enterTeacherPage } from "./helpers/teacher-login";
import {
  integratedProtocol,
  pilotProtocol,
  professorProtocol,
  seniorProtocol,
} from "../../src/experiments/pgg/protocol";
import { seniorQuiz } from "../../src/experiments/pgg/server/paired-content";

test.use({ hasTouch: true });

async function checkFirstScreen(page: Page, info: TestInfo, label: string) {
  await page.setViewportSize({ width: 320, height: 740 });
  const buttons = page.locator("#picker button");
  await expect(buttons).toHaveCount(21);
  await expect(buttons.last()).toBeEnabled();
  if (!label.endsWith("r17") && !label.endsWith("r18"))
    await checkMemberNames(page);
  else {
    const labels = await page.locator(".member-id").allTextContents();
    expect(labels[0]).toBe("あなた");
    expect(new Set(labels).size).toBe(5);
    expect(labels.slice(1)).toEqual(labels.slice(1).sort());
  }
  await checkScoreLayout(page);
  await checkCountdownColor(page);
  await page.evaluate(() => scrollTo(0, 0));
  const targets = await buttons.evaluateAll((buttons) =>
    buttons.map((button) => {
      const { x, y, width, height, bottom, right } =
        button.getBoundingClientRect();
      return {
        x,
        y,
        width,
        height,
        bottom,
        right,
        hit:
          document.elementFromPoint(x + width / 2, y + height / 2) === button,
      };
    }),
  );
  expect(
    targets.every(
      (target) =>
        target.x >= 0 &&
        target.y >= 0 &&
        target.right <= 320 &&
        target.bottom <= 740 &&
        target.width >= 44 &&
        target.height >= 44 &&
        target.hit,
    ),
    JSON.stringify(targets),
  ).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  console.log(
    label,
    JSON.stringify({
      lastBottom: targets.at(-1)!.bottom,
      minimumWidth: Math.min(...targets.map(({ width }) => width)),
      minimumHeight: Math.min(...targets.map(({ height }) => height)),
    }),
  );
  const path = info.outputPath(label + ".png");
  await page.screenshot({ path });
  await info.attach(label, { path, contentType: "image/png" });
}

async function answerQuiz(page: Page) {
  await expect(page.locator(".quiz-question legend")).toHaveText([
    "問1",
    "問2",
    "問3",
    "問4",
    "問5",
  ]);
  await expect(page.locator(".quiz-question")).toHaveCount(5);
  await expect(page.locator("#question2")).toHaveText(
    "あなたを含むメンバー全員が、グループ口座に1点も振り込みませんでした(=グループ口座の合計額は0点)。このとき、",
  );
  await expect(page.locator("#question4")).toHaveText(
    "もし制限時間内に回答しなかった場合、グループ口座に振り込む点数はいくつになりますか?",
  );
  const timeoutOptions = page.locator("#sq4-0, #sq4-1");
  await expect(timeoutOptions).toHaveCount(2);
  for (const option of [
    "前回のグループ口座への配分を引き継ぐ(初回のみ0点)",
    "強制的に0点",
  ]) {
    await expect(page.getByRole("radio", { name: option })).toBeVisible();
  }
  await expect(page.locator("#sq2")).toHaveAttribute("type", "number");
  for (const { options, correct } of seniorQuiz) {
    if (!options) await page.locator("#sq2").fill(String(correct));
    else await page.getByRole("radio", { name: options[correct] }).check();
  }
  await page.locator("#checkQuiz").click();
}

async function completePreChoice(page: Page) {
  await expect(
    page.getByRole("heading", { name: "1回だけの課題" }),
  ).toBeVisible();
  await expect(page.locator(".single-field p")).toContainText(
    "他の4人がグループ口座に何点入れるかは分かりません。",
  );
  await expect(page.locator(".task legend")).toHaveText(["質問1", "質問2"]);
  const choices = page.locator(".conditional-fields .score-field");
  await expect(choices).toHaveCount(11);
  expect(
    await choices.evaluateAll((items) => {
      const boxes = items.map((item) => item.getBoundingClientRect());
      return boxes.every(
        (box, i) =>
          box.left === boxes[0].left && (!i || box.top >= boxes[i - 1].bottom),
      );
    }),
  ).toBe(true);

  await expect(page.locator(".task")).toContainText(
    "この課題の得点も報酬に加わります。",
  );
  for (const field of [
    "pre",
    ...Array.from({ length: 11 }, (_, i) => "c" + i),
  ]) {
    await checkPrePicker(page, field);
    if (field !== "pre")
      await expect(page.locator("#prePicker")).toBeInViewport({ ratio: 1 });
    await page.locator('#prePicker button[value="10"]').tap();
    await expect(page.locator("#" + field + " strong")).toHaveText("10 点");
  }
  await expect(page.locator(".task #clockBar")).toBeInViewport({ ratio: 1 });
  await page.locator("#ready").click();
  await expect(
    page.getByRole("heading", {
      name: "回答を受け付けました",
    }),
  ).toBeVisible();
  await expect(page.locator(".ready-waiting p")).toHaveText(
    "グループが決まるまで、そのままお待ちください。",
  );
}

test.beforeEach(({ baseURL }) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Synthetic local rooms only",
  );
});

// These tests stop during play. The disposable database owns their teardown.
async function expectActiveFixtureProtected(page: Page, code: string) {
  const response = await page.request.post("/api/rooms/manage", {
    data: { code, action: "archive" },
  });
  expect(response.status()).toBe(409);
}

async function createProgressRoom(page: Page, studentId: boolean) {
  await page.goto("/teacher?experiment=pgg");
  await enterTeacherPage(page);
  const creation = await page.request.post("/api/pgg/rooms", {
    data: {
      title: "Synthetic PGG progress",
      password: "only-for-test",
      mode: "practice",
      entryFields: { nickname: true, studentId, pin: true },
      config: {
        protocol: pilotProtocol,
        size: 4,
        timing: { preSeconds: 12, countdownSeconds: 7, answerSeconds: 60 },
      },
    },
  });
  expect(creation.ok()).toBeTruthy();
  const { code } = await creation.json();
  await page.goto("/room/" + code + "?entry=teacher");
  return { code, endpoint: "/api/rooms/" + code };
}

test("PGG teacher sees a dash when entry does not collect a student ID", async ({
  page,
  browser,
  baseURL,
}) => {
  const { code, endpoint } = await createProgressRoom(page, false);
  const student = await browser.newContext({ baseURL });
  try {
    const { nickname, pin } = testStudent(0);
    const result = await student.request.post(endpoint + "/join", {
      data: { nickname, pin },
    });
    expect(result.ok()).toBeTruthy();
    const row = page.locator("#liveMembers tbody tr");
    await expect(row.locator("td").first()).toHaveText("—");
    await expect(row).not.toContainText(/Test Student|#\d{7}/);
    const denied = await student.request.post(
      endpoint + "/pgg?session=teacher",
      {
        data: { op: "host" },
      },
    );
    expect([401, 403]).toContain(denied.status());
  } finally {
    await student.close();
    await removeFixture(page.request, code);
  }
});

test("PGG teacher sees entry IDs, individual progress and latest quiz inline", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const { code, endpoint } = await createProgressRoom(page, true);
  const contexts = await Promise.all(
    [0, 1, 2, 3].map(() => browser.newContext({ baseURL })),
  );
  try {
    const request = async (id: number, op: string, data = {}) => {
      const resp = await contexts[id].request.post(
        endpoint + "/pgg?session=student",
        { data: { op, ...data } },
      );
      expect(resp.ok(), op).toBeTruthy();
      return resp.json();
    };
    const finishTour = async (id: number) => {
      await request(id, "finishTour");
      const state = await request(id, "state", { monitor: true });
      expect(state).not.toHaveProperty("monitor");
      return seniorQuiz.map(({ correct, options }, i) =>
        options
          ? state.questions[i].options.indexOf(options[correct])
          : correct,
      );
    };
    const correct: number[][] = [];
    for (let id = 0; id < 4; id++) {
      const student = contexts[id].request;
      expect(
        (
          await student.post(endpoint + "/join", { data: testStudent(id) })
        ).ok(),
      ).toBeTruthy();
      if (id !== 0) correct[id] = await finishTour(id);
    }
    const wrong = [...correct[2]];
    wrong[2] = 40;
    await request(2, "quiz", { quiz: wrong });
    await request(3, "quiz", { quiz: correct[3] });
    const roster = page.locator("#liveMembers");
    const row = (id: number) =>
      roster.locator("tbody tr").filter({ hasText: testStudent(id).studentId });
    await expect(
      roster.getByRole("columnheader", { name: "学籍番号" }),
    ).toBeVisible();
    await expect(
      roster.getByRole("columnheader", { name: "理解問題の正答率（直近）" }),
    ).toBeVisible();
    await expect(roster).not.toContainText(/Test Student|匿名ID/);
    await expect(page.locator("#showDashboard")).toHaveCount(0);
    await expect(row(0)).toContainText("実験説明");
    await expect(row(1)).toContainText("理解問題");
    await expect(row(1)).toContainText("未提出");
    await expect(row(2)).toContainText("80%（4 / 5）");
    await expect(row(3)).toContainText("事前課題待ち");
    await expect(row(3)).toContainText("100%（5 / 5）");
    await page.screenshot({
      path: info.outputPath("progress-mixed.png"),
      fullPage: true,
    });
    const studentPage = await contexts[0].newPage();
    await studentPage.goto("/room/" + code + "?entry=student");
    await expect(studentPage.locator("#tour")).toBeVisible();
    await expect(studentPage.locator("#groupMonitor, #dashboard")).toHaveCount(
      0,
    );
    await studentPage.close();
    correct[0] = await finishTour(0);
    for (const id of [0, 1, 2])
      await request(id, "quiz", { quiz: correct[id] });
    await expect(row(2)).toContainText("100%（5 / 5）");
    for (const id of [0, 1, 2])
      await request(id, "ready", { pre: 10, curve: Array(11).fill(10) });
    await expect(row(0)).toContainText("開始待ち");
    await expect(row(3)).toContainText("1回だけの課題");
    const unfinished = await contexts[3].newPage(),
      readyPage = await contexts[0].newPage();
    await expect(page.locator("#advance")).toBeDisabled();
    await expect(page.locator("#submittedCount")).toHaveText("1");
    await Promise.all(
      [unfinished, readyPage].map((p) =>
        p.goto("/room/" + code + "?entry=student"),
      ),
    );
    await unfinished.locator("#pre").click();
    await unfinished.locator('#prePicker button[value="7"]').click();
    await unfinished.locator('#prePicker button[value="0"]').click();
    await expect(readyPage.locator(".ready-waiting")).toBeVisible();
    await expect(page.locator("#advance")).toHaveText("完了者のみで開始", {
      timeout: 25_000,
    });
    await page.locator("#advance").click();
    await expect(page.locator("#confirmDetail")).toContainText("未完了の1人");
    await page.locator("#confirmAction").click();
    await expect(page.locator("#confirmAction")).toHaveText(
      "1人を除外して開始",
    );
    await page.getByRole("button", { name: "戻る", exact: true }).click();
    await expect(row(3)).toContainText("1回だけの課題");
    await page.locator("#advance").click();
    await page.locator("#confirmAction").click();
    await expect(page.locator("#confirmAction")).toHaveText(
      "1人を除外して開始",
    );
    await page.locator("#confirmAction").click();
    for (const p of [unfinished, readyPage])
      await expect(p.locator(".pgg-opening-countdown")).toBeVisible();
    await page.locator("#cancelStart").click();
    await expect(unfinished.locator(".student-change")).toContainText(
      "事前課題",
    );
    await expect(readyPage.locator(".student-change")).toContainText(
      "提出済み",
    );
    for (const p of [unfinished, readyPage])
      await expect(p.locator(".student-change")).toBeInViewport({ ratio: 1 });
    await expect(unfinished.locator("#pre strong")).toContainText("7");
    await expect(unfinished.locator("#c0 strong")).toContainText("0");
    await unfinished.screenshot({ path: info.outputPath("restored-pre.png") });
    await unfinished.reload();
    await expect(unfinished.locator("#pre strong")).toContainText("7");
    await expect(unfinished.locator("#ready")).toBeDisabled();
    await expect(unfinished.locator(".student-change")).toBeEmpty();
    await expect(row(3)).toContainText("1回だけの課題");
    await expect(row(0)).toContainText("開始待ち");
    await expect(page.locator("#submittedCount")).toHaveText("1");
    await page.locator("#advance").click();
    await page.locator("#confirmAction").click();
    await expect(page.locator("#confirmAction")).toHaveText(
      "1人を除外して開始",
    );
    await page.locator("#confirmAction").click();
    await expect(row(1)).toContainText("第1回　配分（未提出）");
    await expect(roster).not.toContainText("匿名ID");
    await request(0, "vote", { round: 1, value: 0 });
    await expect(row(0)).toContainText("第1回　配分（提出済み）");
    await expect(row(1)).toContainText("第1回　配分（未提出）");
    await expect(row(3)).toContainText("準備未完了");
    const robots = roster.locator("tbody tr").filter({ hasText: "ロボット" });
    await expect(robots).toHaveCount(7);
    const robot = robots.first();
    await expect(robot.locator("td").first()).toHaveText("—");
    await expect(page.locator("#dashboardResults table")).toBeVisible();
    for (const width of [1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 810 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        await page
          .locator(
            "#mode, .metrics dt, .metrics dd, .monitor-heading h2, #rosterTitle, .filter-field label",
          )
          .evaluateAll((labels) =>
            labels
              .filter((el) => el.clientWidth > 0)
              .every((el) => {
                const range = document.createRange();
                range.selectNodeContents(el);
                return (
                  range.getClientRects().length === 1 &&
                  el.scrollWidth <= el.clientWidth
                );
              }),
          ),
      ).toBe(true);
      const bounds = await roster.boundingBox();
      const stage = await row(0).locator(".progress-stage").boundingBox();
      expect(stage!.x + stage!.width).toBeLessThanOrEqual(
        bounds!.x + bounds!.width,
      );
      await page.screenshot({
        path: info.outputPath("progress-" + width + ".png"),
        fullPage: true,
      });
    }
    await page.locator("#liveGroup-trigger").click();
    await page.locator('.grid-options button[value="1"]').click();
    await expect(roster.locator("tbody tr")).toHaveCount(5);
    await page.locator("#dashboardGroup-trigger").click();
    await page.locator('.grid-options button[value="1"]').click();
    await expect(page.locator("#dashboardResults tbody tr")).toHaveCount(5);
    await expect(page.locator("#dashboardResults")).toContainText("学籍番号");
    await expect(page.locator("#dashboardResults")).not.toContainText("匿名ID");
    await expectActiveFixtureProtected(page, code);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});

for (const preset of [
  professorProtocol,
  seniorProtocol,
  integratedProtocol,
  pilotProtocol,
]) {
  test(`PGG demo teacher layout for ${preset}`, async ({ page }, info) => {
    await page.goto("/pgg/demo?preset=" + preset);
    await enterTeacherPage(page);
    await expect(page.locator("#preset")).toHaveValue(preset);
    await page.getByRole("link", { name: "実験説明へ" }).click();
    await page.locator("#tourClose").click();
    await page.locator("#switchDemo").click();
    const roster = page.locator("#liveMembers");
    await expect(roster).toContainText("学籍番号");
    await expect(roster).toContainText("理解問題の正答率（直近）");
    await expect(roster).toContainText("未提出");
    await expect(page.locator("#copyJoin, #export, #advance")).toHaveCount(0);
    const ids = await roster
      .locator("tbody tr td:first-of-type")
      .allTextContents();
    expect(ids.length).toBeGreaterThan(1);
    expect(ids).toEqual(
      ids.map((_, i) => "D" + String(i + 1).padStart(6, "0")),
    );
    await expect(page.locator("#joinedCount")).toHaveText(
      ids.length + " / " + ids.length,
    );
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(page.locator("#demoSkip")).toBeVisible();
      if (preset === pilotProtocol)
        await page.screenshot({
          path: info.outputPath("teacher-" + width + ".png"),
        });
    }
    await page.locator("#demoSkip").click();
    await expect(page.locator("#demoCancelStart")).toBeVisible();
    await page.locator("#demoCancelStart").click();
    await expect(page.locator("#demoCancelStart")).toHaveCount(0);
    await expect(page.locator("#joinedCount")).toHaveText(
      ids.length + " / " + ids.length,
    );
    await page.locator("#next:visible, #demoSkip:visible").click();
    await expect(page.locator("#dashboard")).toBeVisible();
    await page.locator("#demoPause").click();
    await expect(page.locator("#demoPause")).toHaveText("再開");
    await page.locator("#switchDemo").click();
    await expect(roster).toBeEmpty();
    await expect(page.locator("#demoPause")).toHaveText("再開");
  });
}

test("teacher and demo settings default to 30 seconds per forecast", async ({
  page,
}) => {
  for (const url of ["/teacher?experiment=pgg", "/pgg/demo"]) {
    await page.goto(url);
    await enterTeacherPage(page);
    const preset = page.getByLabel("実験プリセット");
    const forecast = page.locator('[name="forecastSeconds"]');
    await preset.selectOption(professorProtocol);
    await expect(forecast).toHaveCount(0);
    for (const protocol of [
      seniorProtocol,
      integratedProtocol,
      pilotProtocol,
    ]) {
      await preset.selectOption(protocol);
      await expect(forecast).toHaveValue("30");
      await expect(page.locator("output")).toContainText("19分20秒");
      await forecast.fill("15");
      await expect(page.locator("output")).toContainText("17分50秒");
      await page.getByRole("button", { name: "初期値に戻す" }).click();
      await expect(forecast).toHaveValue("30");
    }
  }
});

test("paired teacher room reaches a real round with every mobile allocation on the first screen", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  await page.goto("/teacher");
  await enterTeacherPage(page);
  await page.getByRole("link", { name: /Public Goods Games/ }).click();
  await page.getByLabel("実験プリセット").selectOption(seniorProtocol);
  await page.locator('[name="title"]').fill("Synthetic paired room");
  await page.locator('[name="password"]').fill("local-fixture-pass");
  if (process.env.PGG_E2E_FORMAL_FIXTURE === "1")
    await page.locator('[name="mode"]').selectOption("formal");
  await expect(page.locator('[name="answerSeconds"]')).toHaveValue("30");
  await page.locator('[name="answerSeconds"]').fill("23");
  await page.locator('[name="feedbackSeconds"]').fill("6");
  await page.locator("summary").filter({ hasText: "準備・回別設定" }).click();
  await page.locator('[name="countdownSeconds"]').fill("3");
  await page.locator('[name="quizSeconds"]').fill("120");
  await page.locator('[name="preSeconds"]').fill("3600");
  await page.locator('[name="entry-pin"]').check();
  const code = await createPggRoom(page);
  await expect(page.locator("#ticketsLabel")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "理解問題を開始" }),
  ).toHaveCount(0);
  await expect(page.locator("#collectiveReview")).toHaveCount(0);
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const student = await context.newPage();
    await student.goto("/?code=" + code);
    await checkStudentEntry(student, code, testStudent(0));
    await student.screenshot({ path: info.outputPath("entry-320.png") });
    await student.getByRole("button", { name: "入室する" }).click();
    await takeTour(student, { answer: 23, feedback: 6, senior: true });
    await expect(student.locator("#checkQuiz")).toBeVisible();
    await expect(page.locator("#collectiveReview")).toBeDisabled();
    for (const screen of [student, page]) {
      const bar = screen.getByRole("progressbar", {
        name: "理解問題の残り時間",
      });
      await expect(bar).toBeVisible();
      await expect(bar).toHaveAttribute("max", "120");
      await checkCountdownColor(screen);
    }
    await student.locator("#checkQuiz").scrollIntoViewIfNeeded();
    await expect(student.locator("#clockBar")).toBeInViewport({ ratio: 1 });
    expect(
      await student.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(student.locator(".quiz-choice")).toHaveCount(9);
    for (const option of seniorQuiz[0].options!)
      await expect(student.getByRole("radio", { name: option })).toBeVisible();
    expect(
      await student.locator(".quiz-choice").evaluateAll((rows) =>
        rows.every((row) => {
          if (row.scrollWidth > row.clientWidth) return false;
          const text = row.lastElementChild!.firstChild!;
          const range = document.createRange();
          for (const score of text.textContent!.matchAll(/\d+点/g)) {
            range.setStart(text, score.index);
            range.setEnd(text, score.index + score[0].length);
            if (range.getClientRects().length > 1) return false;
          }
          return true;
        }),
      ),
    ).toBe(true);
    for (const i of [0, 1, 3, 4]) await student.locator(`#sq${i}-0`).check();
    await student.locator("#checkQuiz").click();
    await expect(student.locator("#sq2")).toBeFocused();
    await student.locator("#sq2").fill("0");
    await student
      .getByRole("radio", { name: seniorQuiz[1].options![0] })
      .check();
    await student.locator("#checkQuiz").click();
    await expect(student.locator("#error")).toContainText("問2");
    await expect(student.locator("#error")).toContainText("問3");
    await answerQuiz(student);
    await expect(
      student.getByRole("heading", { name: "事前課題の開始をお待ちください" }),
    ).toBeVisible();
    await student.reload();
    await expect(
      student.getByRole("heading", { name: "事前課題の開始をお待ちください" }),
    ).toBeVisible();
    const path = baseURL + "/api/rooms/" + code + "/pgg";
    const synthetic: string[] = [];
    async function postStudent(
      op: string,
      data: Record<string, unknown>,
      cookie = "",
    ) {
      const response = await fetch(
        op === "join"
          ? baseURL + "/api/rooms/" + code + "/join"
          : path + "?session=student",
        {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify(op === "join" ? data : { op, ...data }),
        },
      );
      if (!response.ok)
        throw new Error(op + " failed: " + (await response.text()));
      return response.headers.get("set-cookie")?.split(";")[0] ?? "";
    }
    for (let i = 1; i < 75; i += 10) {
      synthetic.push(
        ...(await Promise.all(
          Array.from({ length: Math.min(75, i + 10) - i }, async (_, n) => {
            const cookie = await postStudent("join", testStudent(i + n));
            await postStudent("finishTour", {}, cookie);
            const state = await fetch(path + "?session=student", {
              method: "POST",
              headers: { "content-type": "application/json", cookie },
              body: JSON.stringify({ op: "state" }),
            });
            const { questions } = await state.json();
            await postStudent(
              "quiz",
              {
                quiz: seniorQuiz.map(({ correct, options }, j) =>
                  options
                    ? questions[j].options.indexOf(options[correct])
                    : correct,
                ),
              },
              cookie,
            );
            return cookie;
          }),
        )),
      );
    }
    for (let i = 0; i < synthetic.length; i += 10) {
      await Promise.all(
        synthetic
          .slice(i, i + 10)
          .map((cookie) =>
            postStudent(
              "ready",
              { pre: 10, curve: Array(11).fill(10) },
              cookie,
            ),
          ),
      );
    }
    await expect(page.locator("#collectiveReview")).toHaveCount(0);
    for (const screen of [student, page]) {
      const bar = screen.getByRole("progressbar", {
        name: "事前課題の残り時間",
      });
      await expect(bar).toBeVisible();
      await expect(bar).toHaveAttribute("max", "3600");
      await checkCountdownColor(screen);
    }
    await student.screenshot({ path: info.outputPath("formal-pre-320.png") });
    await expect(student.locator("#prePicker")).toBeInViewport({ ratio: 1 });
    await completePreChoice(student);
    await expect(page.locator("#attendance")).toContainText("75人（15組）");
    await page.getByRole("button", { name: "この人数で開始する" }).click();
    await page.locator("#confirmAction").click();
    await expect(
      student.getByRole("heading", { name: "第 1 / 24 回" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(student.locator("#clockBar")).toHaveAttribute("max", "23");
    await expect(page.locator("#clockBar")).toHaveAttribute("max", "23");
    await student.locator('#picker button[value="0"]').tap();
    for (let i = 0; i < synthetic.length; i += 10) {
      await Promise.all(
        synthetic
          .slice(i, i + 10)
          .map((cookie, j) =>
            postStudent("vote", { round: 1, value: (i + j) % 21 }, cookie),
          ),
      );
    }
    await expect(
      student.getByRole("heading", { name: "第 2 / 24 回" }),
    ).toBeVisible({ timeout: 55000 });
    await expect(student.locator(".previous-results .member-row")).toHaveCount(
      5,
    );
    await expect(student.locator(".demo-controls")).toHaveCount(0);
    await checkFirstScreen(student, info, "formal-320");
    await student.locator('#picker button[value="20"]').tap();
    await expect(student.getByText("20 点を送信しました。")).toBeVisible();
    await expectActiveFixtureProtected(page, code);
  } finally {
    await context.close();
  }
});
test("paired demo reaches both swaps, forecasts, settlement and payoff release", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  await page.goto("/pgg/demo?preset=" + seniorProtocol);
  await enterTeacherPage(page);
  await expect(page.locator("#preset")).toBeEnabled();
  await expect(page.locator("#preset")).toHaveValue(seniorProtocol);
  await page.locator("#preset").selectOption("abc-150");
  await expect(page).toHaveURL(/preset=abc-150/);
  await page.locator("#preset").selectOption(seniorProtocol);
  await expect(page).toHaveURL(/preset=paired-100/);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.locator("#agree, .hero")).toHaveCount(0);
  await expect(page.getByLabel("定員")).toHaveValue("100");
  await page.locator('[name="answerSeconds"]').fill("24");
  await page.locator('[name="feedbackSeconds"]').fill("7");
  await page.locator('[name="forecastSeconds"]').fill("11");
  await page.locator('[name="noticeSeconds"]').fill("8");
  await page.locator("summary").filter({ hasText: "準備・回別設定" }).click();
  await page.locator('[name="countdownSeconds"]').fill("2");
  await page.locator('[name="timingRound"]').selectOption("9");
  for (const [key, seconds] of Object.entries({
    answerSeconds: "20",
    feedbackSeconds: "9",
    forecastSeconds: "13",
    noticeSeconds: "6",
  }))
    await page.locator(`[name="round9.${key}"]`).fill(seconds);
  await page.getByRole("link", { name: "実験説明へ" }).click();
  await expect(page.locator("#tour")).toBeVisible();
  await expect(
    page.locator("#preset, #presetSize, #enter, #agree, .reading"),
  ).toHaveCount(0);
  await takeTour(page, {
    answer: 24,
    feedback: 7,
    variableTime: true,
    senior: true,
  });
  await expect(page.locator("#checkQuiz")).toBeVisible();
  await expect(page.locator(".task #clockBar")).toHaveAttribute("max", "360");
  await expect(page.locator("#demoArm")).toHaveCount(0);
  await answerQuiz(page);
  await expect(page.locator(".task")).toContainText(
    "後でコンピュータが無作為に決めます。",
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator(".task #clockBar")).toHaveAttribute("max", "300");
  await checkCountdownColor(page);
  await checkPrePicker(page, "pre");
  await page.locator("#pre").click();
  await page.screenshot({ path: info.outputPath("pre-1280.png") });
  await page.setViewportSize({ width: 320, height: 740 });
  await checkPrePicker(page, "pre");
  await page.locator("#c4").click();
  await checkPrePicker(page, "c4");
  await page.locator("#pre").click();
  await page.locator("#pre").press("Enter");
  await expect(page.locator('#prePicker button[value="0"]')).toBeFocused();
  await page.locator('#prePicker button[value="0"]').press("Enter");
  await checkPrePicker(page, "c0");
  await expect(page.locator('#prePicker button[value="0"]')).toBeFocused();
  await page.locator("#pre").click();
  await page.setViewportSize({ width: 390, height: 740 });
  await completePreChoice(page);
  await page.locator("#next").click();
  await expect(page.locator(".pgg-opening-countdown")).toBeVisible();
  await checkCountdownColor(page);
  await page.locator("#demoCancelStart").click();
  await expect(page.locator(".student-change")).toContainText("提出済み");
  await expect(page.locator(".student-change")).toBeInViewport({ ratio: 1 });
  await page.locator("#next").click();
  for (let round = 1; round <= 24; round++) {
    if ([9, 17].includes(round)) {
      await expect(page.locator(".group-notice")).toHaveText(
        "このラウンドから、各グループのメンバーが1人入れ替わります。",
      );
      await checkExchangeTable(page, true);
      await expect(page.locator('[data-change="out"]')).toContainText(
        "別のグループへ移りました",
      );
      await expect(page.locator('[data-change="in"] td')).toBeEmpty();
      await expect(page.locator("#prediction")).toHaveCount(0);
      await page.screenshot({
        path: info.outputPath("notice-" + round + ".png"),
        fullPage: true,
      });
      await checkCountdownColor(page);
      await expect(page.locator("#clockBar")).toHaveAttribute(
        "max",
        round === 9 ? "6" : "8",
      );
      await page.locator("#next").click();
    }
    if ([8, 9, 12, 16, 17, 20].includes(round)) {
      await expect(page.locator("#prediction")).toBeVisible();
      await checkCountdownColor(page);
      const heading = page.locator(".forecast h2");
      const prompt = page.locator(".forecast p").first();
      await expect(heading).toHaveText("他の4人の予想");
      await expect(prompt).toHaveText(
        "この回、他の4人がグループ口座に配分する点数の平均を予想してください。",
      );
      if (round === 8) await page.setViewportSize({ width: 320, height: 740 });
      if ([9, 17].includes(round)) {
        await expect(page.locator(".exchange-table + .forecast")).toBeVisible();
        await checkExchangeTable(page, true);
        await expect(page.locator('[data-change="out"]')).toHaveCount(1);
        await page.screenshot({
          path: info.outputPath("forecast-" + round + ".png"),
          fullPage: true,
        });
      }
      await expect(page.locator("#clockBar")).toHaveAttribute(
        "max",
        round === 9 ? "13" : "11",
      );
      const input = await page.locator("#prediction").boundingBox();
      const submit = await page.locator("#forecastSubmit").boundingBox();
      if ([9, 17].includes(round))
        expect(submit!.x - input!.x - input!.width).toBeGreaterThanOrEqual(6);
      else
        expect(submit!.y - input!.y - input!.height).toBeGreaterThanOrEqual(16);
      await page.locator("#prediction").fill("7.5");
      await page.locator("#forecastSubmit").click();
      await expect(page.locator("#view")).toContainText(
        "予想を送信しました（7.5 点）",
      );
      if (round === 9) {
        await page.reload();
        await expect(page.locator("#view")).toContainText("7.5 点");
        await expect(heading).toHaveText("他の4人の予想");
      }
      await page.locator("#next").click();
    }
    await expect(page.locator("#clockBar")).toHaveAttribute(
      "max",
      round === 9 ? "20" : "24",
    );
    if (round === 1) {
      await expect(page.locator(".decision-hint")).toHaveText(
        "1回目: グループが決定しました。回答を始めてください",
      );
      await expect(
        page.locator(".previous-results .member-row strong"),
      ).toHaveText(Array(5).fill("-"));
    } else if (round === 9 || round === 17) {
      await expect(page.locator(".decision-hint")).toContainText(
        "このラウンドから、各グループのメンバーが1人入れ替わります。",
      );
    } else {
      await expect(page.locator(".decision-hint")).not.toContainText(
        "グループのメンバーが変わりました",
      );
    }
    if ([1, 2, 9, 17, 18].includes(round)) {
      await checkFirstScreen(page, info, `demo-320-r${round}`);
    }
    await page
      .locator(
        `#picker button[value="${round === 2 || round === 18 ? 20 : 0}"]`,
      )
      .tap();
    if (round === 2 || round === 18) {
      await expect(page.getByText("20 点を送信しました。")).toBeVisible();
      await page.setViewportSize({ width: 390, height: 740 });
    }
    await expect(page.locator("#picker button").first()).toBeDisabled();
    await page.locator("#next").click();
    await expect(page.locator(".round-results h2")).toHaveText("結果");
    if (round === 1) await checkCountdownColor(page);
    await expect(page.locator(".round-results")).toHaveAccessibleName(
      `第${round}回の結果`,
    );
    await expect(page.locator(".result-score .score-values")).toContainText(
      `= (${round === 2 || round === 18 ? 0 : 20}点) + 0.4 ×`,
    );
    await expect(page.locator("#clockBar")).toHaveAttribute(
      "max",
      round === 9 ? "9" : "7",
    );
    await page.locator("#next").click();
  }
  await expect(page.locator(".survey")).toBeVisible();
  await expect(page.locator(".payment")).toHaveCount(0);
  await page.getByRole("radio", { name: "分からない" }).check();
  await page.locator("#explanation").fill("無作為");
  await page.locator("#change").fill("変えませんでした。");
  await page.locator("#switchDemo").click();
  await expect(page.locator(".survey")).toBeHidden();
  await page.locator("#switchDemo").click();
  await expect(page.locator("#change")).toHaveValue("変えませんでした。");
  await expect(page.locator("#explanation")).toHaveValue("無作為");
  await expect(page.getByRole("radio", { name: "分からない" })).toBeChecked();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    expect(
      await page
        .locator(".survey label:has(input)")
        .evaluateAll((labels) =>
          labels.every(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              el.getBoundingClientRect().right <= innerWidth,
          ),
        ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath("survey-" + width + ".png"),
      fullPage: true,
    });
  }
  await page.locator("#surveySubmit").click();
  await expect(
    page.getByRole("heading", { name: "この実験の報酬" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "事後説明" })).toBeVisible();
});
