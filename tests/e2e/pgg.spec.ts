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
import { test, expect, type Page } from "@playwright/test";
import { enterTeacherPage } from "./helpers/teacher-login";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { CONSENT } from "../../src/experiments/pgg/consent";
import {
  integratedProtocol,
  professorProtocol,
  seniorProtocol,
} from "../../src/experiments/pgg/protocol";
import { randomUUID } from "node:crypto";
import type { Row, Seat } from "../../src/experiments/pgg/rules";

async function checkOpenOptions(page: Page, selector: string, count: number) {
  const options = page.locator(selector);
  await expect(options).toHaveCount(count);
  // Hit-test each option before interacting. Its layout box alone can extend past a clipped popup.
  const observations = await options.evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      return {
        value: (item as HTMLOptionElement | HTMLButtonElement).value,
        visible:
          box.width > 0 &&
          box.height > 0 &&
          box.left >= 0 &&
          box.top >= 0 &&
          box.right <= innerWidth + 1 &&
          box.bottom <= innerHeight + 1 &&
          item.contains(hit),
      };
    }),
  );
  expect(observations.filter((option) => !option.visible)).toEqual([]);
}
async function checkPracticeProgress(page: Page) {
  const strip = page.locator(".round-strip");
  await expect(strip).toBeVisible();
  await expect(strip.locator(".round-step")).toHaveText(["1", "2"]);
  const gaps = await strip.evaluate((row) => {
    const [first, second] = Array.from(
      row.querySelectorAll(".round-step span"),
      (el) => el.getBoundingClientRect(),
    );
    return [
      first.left - row.getBoundingClientRect().left,
      second.left - first.right,
    ];
  });
  expect(gaps).toEqual([0, 5]);
}
async function checkAllocationQuestion(page: Page) {
  const question = page.getByRole("heading", {
    name: "グループ口座に何点配分しますか？",
  });
  await expect(question).toBeVisible();
  await expect(page.locator("#picker")).toHaveAccessibleName(
    "グループ口座に配分する点数",
  );
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    expect(
      await question.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = range.getClientRects();
        const box = el.getBoundingClientRect();
        return (
          lines.length === 1 &&
          lines[0].left >= box.left - 1 &&
          lines[0].right <= box.right + 1
        );
      }),
      `question fits at ${width}px`,
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 740 });
}
async function checkOpeningCountdown(page: Page) {
  const card = page.locator(".pgg-opening-countdown");
  const timer = card.getByRole("timer", { name: "第1回開始まで" });
  await expect(timer).toBeVisible();
  await checkCountdownColor(page);
  await expect(page.locator("#picker")).toHaveCount(0);
  if (await page.locator('.pgg-surface[data-mode="demo"]').count()) {
    expect(
      await card.evaluate(
        (el) =>
          getComputedStyle(document.body).backgroundColor ===
          getComputedStyle(el.closest(".pgg-surface")!).backgroundColor,
      ),
    ).toBe(true);
  }
  const box = await card.boundingBox();
  const viewport = page.viewportSize()!;
  expect(Math.abs(box!.x + box!.width / 2 - viewport.width / 2)).toBeLessThan(
    2,
  );
  expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThan(
    2,
  );
  expect(
    await card.evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toMatch(/rgba\(.*0\.4\)/);
  await expect
    .poll(async () => parseInt(await timer.innerText()))
    .toBeLessThanOrEqual(7);
  const beforeReload = parseInt(await timer.innerText());
  await page.reload();
  await expect(timer).toBeVisible();
  const afterReload = parseInt(await timer.innerText());
  expect(afterReload).toBeGreaterThan(0);
  expect(afterReload).toBeLessThanOrEqual(beforeReload);
  await expect(page.locator('#picker button[value="0"]')).toBeEnabled();
  await expect(card).toHaveCount(0);
}
test.beforeEach(({ baseURL }) => {
  test.skip(
    !baseURL ||
      !["127.0.0.1", "localhost", "[::1]"].includes(new URL(baseURL).hostname),
    "Synthetic PGG checks use loopback only.",
  );
});
test("PGG demo waits for client settings before enabling input and navigation", async ({
  page,
}) => {
  await page.goto("/pgg/demo?preset=integrated");
  await enterTeacherPage(page);
  const preset = page.locator("#preset");
  await expect(preset).toBeEnabled();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await gate;
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: "commit" });
    await expect(preset).toBeDisabled();
    await expect(page.locator('[name="feedbackSeconds"]')).toBeDisabled();
    await expect(page.locator('a[href*="step=play"]')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(preset).toBeEnabled();
  await expect(page.getByRole("link", { name: "実験説明へ" })).toBeVisible();
});
test("PGG Demo opens instructions directly and supports two practices, private controls, dashboard and withdrawal from the demo", async ({
  page,
  baseURL,
}) => {
  await page.goto("/demo/select");
  await enterTeacherPage(page);
  await page.setViewportSize({ width: 390, height: 740 });
  await page.getByRole("link", { name: /Public Goods Games/ }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "実験設定" })).toBeVisible();
  await expect(page.locator("#preset")).toHaveValue("abc-150");
  await expect(page.locator("#agree, #enter")).toHaveCount(0);
  await page.getByRole("link", { name: "実験説明へ" }).click();
  await expect(page.locator("#tour")).toBeVisible();
  await expect(
    page.locator("#preset, #presetSize, #enter, #agree, .reading"),
  ).toHaveCount(0);
  await takeTour(page);
  for (const round of [1, 2]) {
    await expect(
      page.getByRole("heading", { name: `練習 ${round} / 2` }),
    ).toBeVisible();
    await expect(page.locator('.round-step[aria-current="step"]')).toHaveText(
      String(round),
    );
    await expect(
      page.locator(".decision-workspace > .decision:first-child"),
    ).toBeVisible();
    await checkPracticeProgress(page);
    await expect(page.locator("#clockValue")).toHaveCount(0);
    const zero = page.locator('#picker button[value="0"]');
    if (round === 1) {
      await checkAllocationQuestion(page);
      await zero.focus();
      await page.keyboard.press("Enter");
    } else await zero.click();
    await expect(page.locator(".result-score .score-values")).toHaveText(
      "26.4点 = (20点) + 0.4 × (16点)",
    );
    await checkScoreLayout(page);
    await expect(
      page.locator(".history-content tbody tr").first().locator("td"),
    ).toHaveText(["0", "26.4"]);
    await expect
      .poll(() =>
        page
          .locator(".score-formula strong")
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
      )
      .toBeGreaterThanOrEqual(24);
    await page.locator("#practiceNext").click();
  }
  await expect(page.locator(".task .decision-formula")).toContainText(
    "グループ口座の合計 × 0.4",
  );
  await expect(page.locator(".task .round-clock")).toHaveCount(0);
  let releaseQuiz!: () => void;
  const delayed = new Promise<void>((resolve) => {
    releaseQuiz = resolve;
  });
  await page.route(/\/api\/rooms\/D-[A-F0-9]+\/pgg\?/, async (route) => {
    if (route.request().postDataJSON()?.op === "quiz") await delayed;
    await route.continue();
  });
  try {
    await page.locator("#skipQuiz").click();
    await expect(page.locator("#view")).toHaveAttribute("inert", "");
  } finally {
    releaseQuiz();
  }

  await page.setViewportSize({ width: 320, height: 740 });
  await checkPrePicker(page, "pre");
  await expect(page.locator("#ready")).toBeDisabled();
  await page.locator("#pre").click();
  await checkOpenOptions(page, "#prePicker button", 21);
  await page.locator('#prePicker button[value="0"]').click();
  await expect(page.locator("#pre strong")).toHaveText("0 点");
  await checkPrePicker(page, "c0");
  await page.locator("#demoSkip").click();
  await checkOpeningCountdown(page);
  const demoCode = await page.evaluate(() =>
    sessionStorage.getItem("pgg:demo"),
  );
  expect(demoCode).toMatch(/^D-/);
  const path = baseURL + "/api/rooms/" + demoCode + "/pgg";
  expect(
    (
      await page.request.post(path + "?demo=1&session=student", {
        data: { op: "export" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (await page.request.post(path, { data: { op: "state" } })).status(),
  ).toBe(400);
  await page.locator("#switchDemo").click();
  await expect(page.locator("#showDashboard")).toHaveCount(0);
  await expect(page.locator("#liveMembers table")).toBeVisible();
  await expect(page.locator("#liveMembers")).toContainText("学籍番号");
  await expect(
    page.locator("#liveMembers tbody tr").first().locator("td").first(),
  ).toHaveText("D000001");
  await expect(page.locator("#view .metrics dt")).toHaveText([
    "入室者",
    "準備完了",
    "回答数",
  ]);
  await expect(
    page.getByRole("heading", { name: "ラウンド管理" }),
  ).toBeVisible();
  await expect(page.locator("#joinedCount")).not.toContainText("undefined");
  await expect(page.locator("#export, #copyJoin, #advance")).toHaveCount(0);
  await page.locator("#dashboardGroup-trigger").click();
  await page.locator('.grid-options button[value="1"]').click();
  await expect(page.locator("#dashboardResults")).toContainText("学籍番号");
  const results = page.locator("#dashboardResults tbody tr");
  await expect(results).toHaveCount(5);
  for (const row of await results.all()) {
    const seat = await row.locator("th").innerText();
    await expect(row.locator("td").first()).toHaveText(
      "D" + seat.padStart(6, "0"),
    );
  }
  await page.locator("#switchDemo").click();
  await expect(page.locator("#liveMembers")).toBeEmpty();
  await expect(page.locator("#dashboardResults")).toBeEmpty();
  await page.locator("#switchDemo").click();
  await expect(page.locator("#liveMembers")).toContainText("D000001");
  await expect(page.locator("#dashboard")).toBeVisible();
  await page.locator("#demoEnd").click();
  await page.locator("#confirmAction").click();
  await expect(page.locator("#restartDemo")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator("#restartDemo").click();
  await expect(page.locator("#preset")).toHaveValue("abc-150");
  await expect(page.getByRole("link", { name: "実験説明へ" })).toBeVisible();
  await expect(page.locator("#agree")).toHaveCount(0);
});

test("integrated demo keeps settings separate from instructions and resumes only the selected size", async ({
  page,
}) => {
  const creations: unknown[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/pgg/rooms"
    )
      creations.push(request.postDataJSON());
  });
  await page.goto("/pgg/demo?preset=integrated&size=150");
  await enterTeacherPage(page);
  const settings = page.getByRole("heading", { name: "実験設定" });
  const next = page.getByRole("link", { name: "実験説明へ" });
  const back = page.getByRole("link", { name: "実験設定に戻る" });
  await expect(settings).toBeVisible();
  await expect(page.locator("#presetSize")).toHaveValue("100");
  await expect(page.getByText("10ペア")).toBeVisible();
  await expect(next).toHaveCSS("background-color", "rgb(244, 203, 81)");
  for (const width of [320, 390, 640, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const answer = page.locator('[name="answerSeconds"]');
  await answer.fill("3601");
  await expect(next).toHaveCount(0);
  await page.getByRole("button", { name: "初期値に戻す" }).click();
  await expect(answer).toHaveValue("30");
  await answer.fill("18");
  await page.locator("#presetSize").selectOption("98");
  await expect(page.getByText("5人 × 19組")).toBeVisible();
  await expect(page.getByText("抽選待機")).toBeVisible();
  await expect(page.getByText("3人", { exact: true })).toBeVisible();
  await page.locator("#presetSize").selectOption("95");
  expect(creations).toHaveLength(0);
  await expect(page.locator("#presetSize")).toHaveValue("95");
  await expect(answer).toHaveValue("18");
  await expect(page.getByText("8ペア・3組の輪1つ")).toBeVisible();
  for (const [language, heading] of [
    ["zh-CN", "实验设置"],
    ["en", "Experiment settings"],
    ["ja", "実験設定"],
  ]) {
    await page.locator("header select").selectOption(language);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.locator("#presetSize")).toHaveValue("95");
  }
  await page.reload();
  await expect(page.locator("#presetSize")).toHaveValue("95");
  await expect(answer).toHaveValue("18");
  await page.locator("#presetSize").selectOption("70");
  expect(creations).toHaveLength(0);
  await next.click();
  await expect(page.locator("#tour")).toBeVisible();
  await expect(settings).toHaveCount(0);
  await expect(
    page.locator("#preset, #presetSize, #enter, #agree, .reading"),
  ).toHaveCount(0);
  await takeTour(page, { answer: 18, resume: true, senior: true });
  const quiz = page.getByRole("heading", { name: "理解問題" });
  await expect(quiz).toBeVisible();
  expect(creations).toEqual([
    expect.objectContaining({
      mode: "demo",
      protocol: "integrated",
      size: 70,
      timing: { answerSeconds: 18 },
      consentMode: "external",
    }),
  ]);
  expect(creations[0]).not.toHaveProperty("agree");
  expect(creations[0]).not.toHaveProperty("version");
  await back.click();
  const resume = page.getByRole("link", { name: "デモを再開" });
  await expect(resume).toBeVisible();
  await expect(answer).toHaveValue("18");
  await answer.fill("19");
  await expect(next).toBeVisible();
  await answer.fill("18");
  await expect(resume).toBeVisible();
  await page.locator("#presetSize").selectOption("100");
  await expect(next).toBeVisible();
  await page.locator("#presetSize").selectOption("70");
  await resume.click();
  await expect(quiz).toBeVisible();
  await page.reload();
  await expect(quiz).toBeVisible();
  expect(creations).toHaveLength(1);
});

test("integrated demo preserves the timed preparation and shows one previous round", async ({
  page,
}, info) => {
  await page.goto("/pgg/demo?preset=integrated&size=80");
  await enterTeacherPage(page);
  await expect(page.locator("#preset")).toBeEnabled();
  await page.getByText("準備・回別設定", { exact: true }).click();
  await page.locator('[name="countdownSeconds"]').fill("1");
  await page.locator('[name="feedbackSeconds"]').fill("60");
  await page.locator('[name="quizSeconds"]').fill("90");
  await page.locator('[name="preSeconds"]').fill("5");
  const start = page.getByRole("link", { name: "実験説明へ" });
  await expect(start).toHaveAttribute("href", /[?&]feedbackSeconds=60(?:&|$)/);
  await start.click();
  await expect(page.locator(".demo-controls")).toHaveAttribute("inert", "");
  await page.locator("#tourClose").click();
  await page.locator("#switchDemo").click();
  await expect(page.locator(".demo-monitor .session-line")).toContainText(
    "実験説明",
  );
  await page.locator("#switchDemo").click();
  await takeTour(page, { feedback: 60, senior: true });
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.locator("#checkQuiz")).toBeVisible();
  await expect(page.locator("#question0")).toBeInViewport({ ratio: 1 });
  const bar = page.getByRole("progressbar", { name: "理解問題の残り時間" });
  await expect(bar).toHaveAttribute("max", "90");
  await checkCountdownColor(page);
  await page.locator("#sq0-1").check();
  await page.locator("#sq2").fill("20");
  await page.locator("#checkQuiz").scrollIntoViewIfNeeded();
  await expect(bar).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#sq4-1")).toBeInViewport({ ratio: 1 });
  const remaining = () => bar.evaluate((el: HTMLProgressElement) => el.value);
  await expect.poll(remaining).toBeLessThan(89.5);
  await page.locator("#demoPause").click();
  await expect(page.locator("#demoPause")).toHaveText("再開");
  const paused = await remaining();
  expect(paused).toBeGreaterThan(0);
  await expect(page.locator("#clockValue")).toHaveText(
    `${Math.ceil(paused)} 秒`,
  );
  await page.locator("#switchDemo").click();
  await expect(page.locator(".demo-monitor #clockBar")).toHaveAttribute(
    "max",
    "90",
  );
  expect(await remaining()).toBe(paused);
  await page.locator("#switchDemo").click();
  await page.locator("#demoPause").click();
  await expect.poll(remaining).toBeLessThan(paused);
  await expect(page.locator("#sq0-1")).toBeChecked();
  await expect(page.locator("#sq2")).toHaveValue("20");
  for (const name of [
    /18点$/,
    /40点$/,
    /途中で入れ替わることがある/,
    /前回のグループ口座への配分を引き継ぐ/,
  ])
    await page.getByRole("radio", { name }).check();
  await page.locator("#checkQuiz").click();
  await expect(
    page.getByText("この課題の得点も報酬に加わります。"),
  ).toBeInViewport({ ratio: 1 });
  const preBar = page.getByRole("progressbar", {
    name: "事前課題の残り時間",
  });
  await expect(preBar).toHaveAttribute("max", "5");
  await checkPrePicker(page, "pre");
  await page.locator('#prePicker button[value="0"]').click();
  await checkPrePicker(page, "c0");
  await checkCountdownColor(page);
  const secondsLeft = () =>
    preBar.evaluate((el: HTMLProgressElement) => el.value);
  await expect.poll(secondsLeft).toBeLessThan(4.5);
  await page.locator("#demoPause").click();
  await expect(page.locator("#demoPause")).toHaveText("再開");
  await expect(page.locator("#prePicker button").first()).toBeDisabled();
  const prePaused = await secondsLeft();
  expect(prePaused).toBeGreaterThan(0);
  await page.locator("#switchDemo").click();
  await expect(page.locator(".demo-monitor #clockBar")).toHaveAttribute(
    "max",
    "5",
  );
  await checkCountdownColor(page);
  expect(await secondsLeft()).toBe(prePaused);
  await page.locator("#switchDemo").click();
  await page.locator("#demoPause").click();
  await expect.poll(secondsLeft).toBeLessThan(prePaused);
  await expect(page.locator("#pre strong")).toHaveText("0 点");
  await checkPrePicker(page, "c0");
  await page.locator("#c0").click();
  await page.screenshot({
    path: info.outputPath("integrated-pre-320.png"),
  });
  await page.setViewportSize({ width: 390, height: 740 });
  await page.locator("#c0").click();
  await checkPrePicker(page, "c0");
  await page.screenshot({
    path: info.outputPath("integrated-pre-390.png"),
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page
    .locator(".task")
    .evaluate((el) => el.scrollIntoView({ block: "start" }));
  await checkPrePicker(page, "c0");
  await page.screenshot({
    path: info.outputPath("integrated-pre-1280.png"),
  });
  for (let i = 0; i < 11; i++) {
    await expect(page.locator(".score-field[aria-current=true]")).toHaveId(
      "c" + i,
    );
    await page.locator(`#prePicker button[value="${i * 2}"]`).click();
    await expect(page.locator("#c" + i + " strong")).toHaveText(`${i * 2} 点`);
  }
  await expect(page.locator("#ready")).toBeEnabled();
  await page.locator("#c3").click();
  await expect(
    page.locator('#prePicker button[aria-pressed="true"]'),
  ).toHaveText("6");
  await page.locator('#prePicker button[value="19"]').click();
  await expect(page.locator("#c3 strong")).toHaveText("19 点");
  await expect(page.locator("#c4 strong")).toHaveText("8 点");
  await page.setViewportSize({ width: 320, height: 740 });
  await checkPrePicker(page, "c3");
  await page.locator("#ready").scrollIntoViewIfNeeded();
  await expect(preBar).toBeInViewport({ ratio: 1 });
  await expect.poll(secondsLeft).toBe(0);
  await expect(page.locator("#clockValue")).toHaveText("0 秒");
  await expect(page.locator("#ready")).toBeEnabled();
  const submitted = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().includes("/pgg?") &&
      request.postDataJSON()?.op === "ready",
  );
  await page.locator("#ready").click();
  expect((await submitted).postDataJSON()).toMatchObject({
    pre: 0,
    curve: [0, 2, 4, 19, 8, 10, 12, 14, 16, 18, 20],
  });
  await expect(page.locator(".ready-waiting")).toBeVisible();
  await page.locator("#next").click();
  for (const round of [1, 2]) {
    await expect(page.locator(".session-line h1")).toHaveText(
      `第 ${round} / 24 回`,
    );
    await expect(page.locator("#clockValue")).toHaveCount(1);
    await expect(page.locator(".round-step")).toHaveCount(24);
    const results = page.locator(
      ".paired-workspace > .round-results:first-child",
    );
    await expect(results).toHaveClass(/previous-results/);
    await expect(results.locator(".chart-caption")).toHaveText(
      "同じグループのメンバーが、グループ口座に振り込んだ点数一覧",
    );
    if (round === 1) {
      await expect(results.locator(".score-values")).toHaveText(
        "- = (-) + 0.4 × (-)",
      );
      await expect(results.locator(".member-row strong")).toHaveText(
        Array(5).fill("-"),
      );
      await expect(results.locator(".bar-track i")).toHaveCount(0);
    } else {
      await expect(results.locator(".score-values")).toContainText(
        "= (15点) + 0.4 ×",
      );
      await expect(results.locator(".bar-track i")).toHaveCount(5);
    }
    await expect(page.locator(".decision-hint[role=status]")).toHaveCount(
      round === 1 ? 1 : 0,
    );

    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 740 });

      await checkMemberNames(page);
      await checkScoreLayout(page);
      await page.evaluate(() => scrollTo(0, 0));
      await checkOpenOptions(page, "#picker button", 21);
    }
    await page.locator(`#picker button[value="${round * 5}"]`).click();
    await page.locator("#next").click();
    await expect(page.locator(".session-phase")).toHaveText("結果表示");
    await checkMemberNames(page);
    await checkScoreLayout(page);
    if (round === 1) {
      await page.locator(".result-score").screenshot({
        path: info.outputPath("score-320.png"),
      });
    }
    await expect(page.locator(".history-content tbody tr")).toHaveCount(round);
    expect(
      await page
        .locator(".history-content")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await expect(page.locator("[data-review]")).toHaveCount(0);
    if (round === 1) await page.locator("#next").click();
  }
});

test("integrated demo keeps the departure unmarked at both exchanges", async ({
  page,
}, info) => {
  await page.goto("/pgg/demo?preset=integrated&size=95");
  await enterTeacherPage(page);
  await page.getByText("準備・回別設定", { exact: true }).click();
  await page.locator('[name="countdownSeconds"]').fill("1");
  await page.getByRole("link", { name: "実験説明へ" }).click();
  await page.locator("#tourClose").click();
  await page.locator("#demoSkip").click();
  for (let round = 1; round <= 7; round++) {
    await page.locator(`#picker button[value="${round}"]`).click();
    await page.locator("#next").click();
    await expect(page.locator(".session-phase")).toHaveText("結果表示");
    await page.locator("#next").click();
  }
  for (let r = 8; r <= 24; r++) {
    if ([9, 17].includes(r)) {
      await expect(page.locator(".group-notice")).toHaveText(
        "このラウンドから、各グループのメンバーが1人入れ替わります。",
      );
      await expect(page.locator(".exchange-table tbody tr")).toHaveCount(6);
      await expect(page.locator(".exchange-table")).not.toContainText(
        "別のグループへ移りました",
      );
      await expect(page.locator('[data-change="out"]')).toHaveCount(0);
      await expect(page.locator('[data-change="in"] td')).toBeEmpty();
      await page.locator("#next").click();
    }
    if ([8, 9, 12, 16, 17, 20].includes(r)) {
      await expect(page.locator(".forecast h2")).toHaveText("他の4人の予想");
      await expect(page.locator("#clockBar")).toHaveAttribute("max", "30");
      await expect(page.locator(".forecast p").first()).toHaveText(
        "この回、他の4人がグループ口座に配分する点数の平均を予想してください。",
      );
      if (r === 9 || r === 17) {
        await expect(page.locator(".exchange-table + .forecast")).toBeVisible();
        await expect(page.locator('[data-change="out"]')).toHaveCount(0);
        for (const width of [1280, 320]) {
          await page.setViewportSize({ width, height: 740 });
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          ).toBe(true);
          await checkExchangeTable(page, false);
          await page.screenshot({
            path: info.outputPath(`integrated-${width}-r${r}.png`),
            fullPage: true,
          });
        }
      }
      await page.locator("#prediction").fill("10");
      await page.locator("#forecastSubmit").click();
      await page.locator("#next").click();
    }
    await page.locator('#picker button[value="8"]').click();
    await page.locator("#next").click();
    await expect(page.locator(".session-phase")).toHaveText("結果表示");
    await expect(page.locator(".member-id")).toHaveText([
      "あなた",
      "メンバーA",
      "メンバーB",
      "メンバーC",
      "メンバーD",
    ]);
    await page.locator("#next").click();
  }
  await expect(page.locator(".survey")).toBeVisible();
  await expect(page.locator(".payment")).toHaveCount(0);
  await page.locator("#skipSurvey").click();
  await expect(page.locator(".payment")).toContainText("事後説明");
});

for (const [arm, motion, width] of [
  ["B", "no-preference", 1280],
  ["B", "reduce", 320],
  ["C", "no-preference", 390],
] as const) {
  test(`PGG demo round 9 condition ${arm} with ${motion} motion`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width,
      height: 740,
    });
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto("/demo/select");
    await enterTeacherPage(page);
    await page.getByRole("link", { name: /Public Goods Games/ }).click();
    await page.getByRole("link", { name: "実験説明へ" }).click();
    await page.locator("#tourClose").click();
    await page.locator("#demoSkip").click();
    const select = page.getByRole("combobox", { name: "割付条件" });
    await expect(select).toHaveValue("auto");
    let releaseMonitor!: () => void;
    const pendingMonitor = new Promise<void>((resolve) => {
      releaseMonitor = resolve;
    });
    await page.route(/\/api\/rooms\/D-[A-F0-9]+\/pgg\?/, async (route) => {
      if (route.request().postDataJSON()?.monitor) await pendingMonitor;
      await route.continue();
    });
    try {
      await page.locator("#switchDemo").click();
      await expect(page.locator("#demoArm")).toBeDisabled();
    } finally {
      releaseMonitor();
    }
    await select.selectOption("A");
    await expect(select).toHaveValue("A");
    await page.locator("#switchDemo").click();
    await expect(select).toHaveValue("A");
    const notice = page.locator("#regroupNotice");
    for (let n = 1; n <= 8; n++) {
      await expect(notice).toHaveCount(0);
      await page.locator('#picker button[value="0"]').click();
      await page.locator("#next").click();
      await expect(page.locator(".session-phase")).toHaveText("結果表示");
      if (n === 8) {
        await select.selectOption(arm);
        await expect(select).toHaveValue(arm);
        await page.reload();
        await expect(select).toHaveValue(arm);
      }
      await page.locator("#next").click();
    }
    await expect(select).toBeDisabled();
    await expect(select).toHaveValue(arm);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (arm === "C") {
      await expect(notice).toHaveCount(0);
      await page.locator("#switchDemo").click();
      await expect(select).toBeDisabled();
      await expect(select).toHaveValue("C");
      await page.locator("#demoEnd").click();
      await page.locator("#confirmAction").click();
      return;
    }
    await expect(notice).toHaveText(
      "9回目: グループのメンバーが変わりました。引き続きを回答をすすめてください。",
    );
    const message = notice.locator("span");
    if (motion === "no-preference") {
      const start = await message.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        return {
          dx: Math.abs(x - document.documentElement.clientWidth / 2),
          dy: Math.abs(y - innerHeight / 2),
          scale: box.width / (el as HTMLSpanElement).offsetWidth,
          interceptsClicks: el.contains(document.elementFromPoint(x, y)),
        };
      });
      expect(start.dx).toBeLessThan(2);
      expect(start.dy).toBeLessThan(2);
      expect(start.scale).toBeGreaterThan(1.1);
      expect(start.interceptsClicks).toBe(false);
    } else {
      expect(await message.evaluate((el) => el.getAnimations().length)).toBe(0);
    }
    await page.locator('#picker button[value="7"]').click();
    await expect(page.getByText("7 点を送信しました。")).toBeVisible();
    await expect(message).toHaveCSS("transform", "none");
    const landed = await message.evaluate((el) => {
      const box = el.getBoundingClientRect(),
        strip = el.parentElement!.getBoundingClientRect();
      return (
        box.left >= strip.left &&
        box.top >= strip.top &&
        box.bottom <= strip.bottom
      );
    });
    expect(landed).toBe(true);
    await page.reload();
    await expect(message).toBeVisible();
    expect(await message.evaluate((el) => el.getAnimations().length)).toBe(0);
    await page.locator("#next").click();
    await expect(notice).toHaveCount(0);
    await page.locator("#demoEnd").click();
    await page.locator("#confirmAction").click();
  });
}

async function pool<T>(
  items: T[],
  width: number,
  fn: (item: T, index: number) => Promise<void>,
) {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++;
        await fn(items[i], i);
      }
    }),
  );
}
// The full pilot flows below and in pgg-paired already cover Professor and Senior.
const researchFixture = process.env.PGG_E2E_FORMAL_FIXTURE === "1";
for (const preset of researchFixture
  ? [integratedProtocol, professorProtocol, seniorProtocol]
  : [integratedProtocol]) {
  test(`PGG student admission starts the tour without recording consent in ${preset}`, async ({
    page,
    browser,
    baseURL,
  }) => {
    await page.goto("/teacher");
    await enterTeacherPage(page);
    await page.getByRole("link", { name: /Public Goods Games/ }).click();
    await page.getByLabel("実験プリセット").selectOption(preset);
    await page.locator('[name="title"]').fill("Synthetic entry " + preset);
    await page.locator('[name="password"]').fill(randomUUID());
    if (researchFixture)
      await page.locator('[name="mode"]').selectOption("formal");
    await page.locator('[name="entry-pin"]').check();
    const code = await createPggRoom(page);
    await expect(page.locator("#ticketsLabel")).toHaveCount(0);
    const student = await browser.newPage({
      baseURL,
      viewport: { width: 320, height: 740 },
    });
    try {
      await student.goto("/?code=" + code);
      await checkStudentEntry(student, code, testStudent(0));
      const join = student.waitForRequest(
        (r) => r.method() === "POST" && r.url().endsWith("/join"),
      );
      await student.getByRole("button", { name: "入室する" }).click();
      const data = (await join).postDataJSON();
      expect(data).toEqual(testStudent(0));
      expect(data).not.toHaveProperty("agree");
      expect(data).not.toHaveProperty("version");
      await takeTour(student, { senior: preset !== professorProtocol });
      await student.reload();
      await expect(
        student.locator("#enter, #agree, .reading, #tour"),
      ).toHaveCount(0);
      await expect(
        student.getByRole("heading", {
          name: preset !== professorProtocol ? "理解問題" : "練習 1 / 2",
          exact: true,
        }),
      ).toBeVisible();
      const result = await page.request.post(
        `/api/rooms/${code}/pgg?session=teacher`,
        { data: { op: "export" } },
      );
      expect(await result.json()).toMatchObject({
        config: {
          protocol: preset,
          mode: researchFixture ? "formal" : "practice",
          consentVersion: null,
        },
        participants: [
          {
            consentMode: "external",
            consent: null,
            accepted: null,
            joinedAt: expect.any(Number),
          },
        ],
      });
    } finally {
      await student.close();
    }
  });
}

test("PGG native teacher and student complete the 150-seat 24-round protocol and export", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300000);
  await page.goto("/teacher");
  await enterTeacherPage(page);
  await page.getByRole("link", { name: /Public Goods Games/ }).click();
  const formal = process.env.PGG_E2E_FORMAL_FIXTURE === "1";
  await page
    .locator('[name="title"]')
    .fill("Synthetic PGG " + randomUUID().slice(0, 8));
  const recovery = randomUUID();
  await page.locator('[name="password"]').fill(recovery);
  if (formal) await page.locator('[name="mode"]').selectOption("formal");
  await page.locator('[name="entry-pin"]').check();
  const code = await createPggRoom(page);
  await expect(page.locator("#ticketsLabel")).toHaveCount(0);
  const browserEvidence = [] as {
    round: number;
    ownLabel: string;
    members: Record<string, number | null>;
  }[];
  const path = "/api/rooms/" + code + "/pgg",
    url = baseURL + path;
  const tc = async (op: string, data = {}) => {
    const r = await page.request.post(path + "?session=teacher", {
      data: { op, ...data },
    });
    expect(r.ok(), op + " " + r.status()).toBeTruthy();
    return r.json();
  };
  const sc = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 740 },
  });
  const student = await sc.newPage();
  const actions: string[] = [];
  try {
    await student.goto("/?code=" + code);
    if (formal) await student.setViewportSize({ width: 320, height: 740 });
    await checkStudentEntry(student, code, testStudent(0));
    if (formal) await student.setViewportSize({ width: 390, height: 740 });
    expect((await tc("host")).joined).toBe(0);
    await student.getByRole("button", { name: "入室する" }).click();
    await expect(page.locator("#tourProgress")).toHaveText(
      "実験説明を確認中 1 人",
    );
    await takeTour(student);
    await expect(page.locator("#tourProgress")).toBeHidden();
    await expect(
      student.getByRole("heading", { name: "練習 1 / 2" }),
    ).toBeVisible();
    await expect(student.locator("#demoArm")).toHaveCount(0);
    expect(
      (
        await student.request.post(path + "?session=student", {
          data: { op: "demoSetArm", rev: 0, arm: "B" },
        })
      ).status(),
    ).toBe(403);
    for (const n of [1, 2]) {
      await expect(
        student.getByRole("heading", { name: `練習 ${n} / 2` }),
      ).toBeVisible();
      if (n === 1) await checkAllocationQuestion(student);
      await student.locator('#picker button[value="20"]').click();
      await expect(student.locator(".result-score .score-values")).toHaveText(
        "14.4点 = (0点) + 0.4 × (36点)",
      );
      await checkScoreLayout(student);
      await expect(
        student.locator(".history-content tbody tr").first().locator("td"),
      ).toHaveText(["20", "14.4"]);
      await student.locator("#practiceNext").click();
    }
    await expect(student.locator(".task .decision-formula")).toContainText(
      "得点 ＝ 個人口座の点数",
    );
    await student.locator("#q1").fill("19");
    await student.locator("#q2").fill("28");
    await student.locator("#checkQuiz").click();
    await expect(student.locator("#error")).toContainText("もう一度");
    await student.locator("#q1").fill("20");
    await student.locator("#checkQuiz").click();
    await expect(
      student.getByRole("heading", { name: "1回だけの課題" }),
    ).toBeVisible();
    await expect(student.locator(".task")).not.toContainText(
      "この課題の得点も報酬に加わります",
    );
    for (const [width, height] of [
      [320, 740],
      [390, 740],
      [740, 320],
      [768, 740],
      [1280, 740],
    ]) {
      await student.setViewportSize({ width, height });
      for (const id of ["pre", "c10"]) {
        await student.locator("#" + id).click();
        await checkPrePicker(student, id);
        await checkOpenOptions(student, "#prePicker button", 21);
      }
    }
    await student.setViewportSize({ width: 390, height: 740 });
    await student.locator("#pre").click();
    await student.locator('#prePicker button[value="0"]').click();
    await expect(student.locator("#pre strong")).toHaveText("0 点");
    for (let i = 0; i < 11; i++) {
      await expect(student.locator(".score-field[aria-current=true]")).toHaveId(
        "c" + i,
      );
      await student.locator('#prePicker button[value="16"]').click();
    }
    await expect(student.locator("#ready")).toBeEnabled();
    await student.locator("#ready").click();
    await student.reload();
    await expect(
      student.getByRole("heading", {
        name: "全員の回答が終わるまでしばらくお待ちください。",
      }),
    ).toBeVisible();
    const studentCookie = (await sc.cookies(url)).find((x) =>
      x.name.endsWith("_student"),
    )!;
    const cookies = [studentCookie.name + "=" + studentCookie.value];
    async function call(
      op: string,
      data: Record<string, unknown> = {},
      cookie = "",
      status = 200,
    ) {
      const resp = await fetch(
        op === "join"
          ? baseURL + "/api/rooms/" + code + "/join"
          : url + "?session=student",
        {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify(op === "join" ? data : { op, ...data }),
        },
      );
      const result = await resp.json();
      assert.equal(resp.status, status, op + " " + (result.error ?? ""));
      return resp.headers.get("set-cookie")?.split(";")[0] ?? "";
    }
    await call(
      "join",
      { agree: false, version: CONSENT, ticket: "retired" },
      "",
      400,
    );
    await call("join", { ...testStudent(0), pin: "1111" }, "", 403);
    await call("export", {}, cookies[0], 403);
    // Join in seat order so each real browser can resume the intended participant.
    for (let n = 1; n < 150; n++) {
      cookies.push(await call("join", testStudent(n)));
    }
    await pool(cookies.slice(1), 12, async (ck, i) => {
      await call("finishTour", {}, ck);
      for (const n of [1, 2]) {
        await call("practiceRound", { round: n, value: 10 }, ck);
        await call("practiceNext", { round: n }, ck);
      }
      await call("quiz", { quiz: [20, 28] }, ck);
      await call(
        "ready",
        // Four high types across five islands guarantee an A pair without a candidate.
        { pre: i < 4 ? 20 : i % 2 ? 0 : 10, curve: Array(11).fill(10) },
        ck,
      );
    });
    // A valid token from the first room must not authorize another existing room.
    const sibling = await page.request.post("/api/pgg/rooms", {
      data: {
        title: "Synthetic isolation",
        password: randomUUID(),
        mode: "practice",
        config: {
          size: 30,
          rounds: 1,
          arms: "AAA",
          window: 8,
          single: false,
          conditional: false,
        },
      },
    });
    expect(sibling.ok()).toBeTruthy();
    const other = await sibling.json();
    const cross = await fetch(
      baseURL + "/api/rooms/" + other.code + "/pgg?session=student",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: "auction_" + other.code + "_student=" + studentCookie.value,
        },
        body: JSON.stringify({ op: "state" }),
      },
    );
    expect(cross.status).toBe(401);
    await page.request.delete("/api/rooms/" + other.code, {
      data: { confirmed: true },
    });
    expect((await tc("host")).ready).toBe(150);
    await page.locator("#advance").click();
    await expect(page.locator("#clockLabel")).toHaveText("第1回開始まで");
    const countdown = await tc("host");
    expect([countdown.phase, countdown.round, countdown.submitted]).toEqual([
      "countdown",
      0,
      0,
    ]);
    expect(
      (
        await page.request.post(path + "?session=teacher", {
          data: { op: "advance", rev: countdown.rev },
        })
      ).status(),
    ).toBe(409);
    await call("vote", { round: 1, value: 0 }, cookies[0], 409);
    await checkOpeningCountdown(student);
    for (let round = 1; round <= 24; round++) {
      const value = (i: number) => (i === 0 ? 0 : (i + round) % 21);
      if ([1, 9].includes(round)) {
        await expect(student.locator("#picker")).toBeVisible();
        if (round === 9) {
          await tc("pause", { rev: (await tc("host")).rev });
          const roster = await tc("export");
          const seats = roster.participants as Seat[];
          const checked = new Set<string>();
          for (const previous of (roster.rounds as Row[]).filter(
            (r) => r.round === 8,
          )) {
            const seat = seats[previous.id];
            const changed = previous.peers.some(
              (id) => seats[id].group !== seat.group,
            );
            const sample = [seat.arm, changed, seat.origin !== seat.group].join(
              "/",
            );
            if (checked.has(sample)) continue;
            const observer = await browser.newContext({
              baseURL,
              viewport: { width: 390, height: 740 },
            });
            try {
              await observer.addCookies([
                {
                  name: studentCookie.name,
                  value: cookies[seat.id].split("=")[1],
                  url: baseURL!,
                },
              ]);
              const screen = await observer.newPage();
              await screen.goto(student.url());
              await expect(
                screen.getByRole("heading", { name: "第 9 / 24 回" }),
              ).toBeVisible();
              const notice = screen.locator("#regroupNotice");
              if (changed) {
                await expect(notice).toHaveText(
                  "9回目: グループのメンバーが変わりました。引き続きを回答をすすめてください。",
                );
                await expect(notice.locator("span")).toHaveCSS(
                  "pointer-events",
                  "none",
                );
              } else {
                await expect(notice).toHaveCount(0);
                await screen.reload();
                await expect(
                  screen.getByRole("heading", { name: "第 9 / 24 回" }),
                ).toBeVisible();
                await expect(notice).toHaveCount(0);
              }
              checked.add(sample);
            } finally {
              await observer.close();
            }
          }
          for (const sample of [
            "C/false/false",
            "A/false/false",
            "B/true/false",
            "B/true/true",
          ])
            expect(checked.has(sample), sample).toBe(true);
          await tc("resume", { rev: (await tc("host")).rev });
        }
        await student.locator('#picker button[value="0"]').click();
        await expect(student.getByText("0 点を送信しました。")).toBeVisible();
        if (round === 1) {
          await sc.setOffline(true);
          try {
            const disconnected = await student.evaluate(async () => {
              try {
                await fetch("/api/status", { cache: "no-store" });
                return false;
              } catch {
                return true;
              }
            });
            expect(disconnected).toBe(true);
          } finally {
            await sc.setOffline(false);
          }
          await student.reload();
          await expect(student.getByText("0 点を送信しました。")).toBeVisible();
        }
        if (round === 9) {
          const v = await (
            await sc.request.post(path + "?session=student", {
              data: { op: "state" },
            })
          ).json();
          expect(v.previous).toBe(8);
          expect(v.allocation).toBeUndefined();
          expect(v.demoArm).toBeUndefined();
          expect(v.demoGroupChanged).toBeUndefined();
          expect(v.monitor).toBeUndefined();
          expect(Object.keys(v.feedback.members)).toHaveLength(5);
          browserEvidence.push({
            round: v.previous,
            ownLabel: v.feedback.ownLabel,
            members: v.feedback.members,
          });
        }
        actions.push("browser vote R" + round);
      }
      const group = Array.from({ length: 150 }, (_, i) => i).filter(
        (i) =>
          !(i === 0 && [1, 9].includes(round)) && !(round === 24 && i === 149),
      );
      await pool(group, round === 9 ? 149 : 12, async (i) => {
        await call("vote", { round, value: value(i) }, cookies[i]);
      });
      if (round === 1)
        await call("vote", { round, value: 20 }, cookies[0], 409);
      const h = await tc("host");
      expect(h.submitted).toBe(round === 24 ? 149 : 150);
      if (round === 24) {
        const refuse = await page.request.post(path + "?session=teacher", {
          data: { op: "advance", rev: h.rev },
        });
        expect(refuse.status()).toBe(400);
        // Wait for the persisted answer deadline to settle the missing seat.
        await expect
          .poll(async () => (await tc("host")).phase, {
            timeout: 16000,
            intervals: [250],
          })
          .toBe("feedback");
      } else await tc("advance", { rev: h.rev });
      const next = await tc("host");
      expect(next.phase).toBe("feedback");
      await tc("advance", { rev: next.rev });
    }
    await page.goto("/teacher?code=" + code);
    await page
      .getByLabel(/パスワード/)
      .first()
      .fill(recovery);
    await page.getByRole("button", { name: "管理画面に入る" }).click();
    await expect(page.locator("#showDashboard")).toHaveCount(0);
    await expect(page.locator("#dashboard")).toBeVisible();
    await page.setViewportSize({ width: 320, height: 740 });
    for (const [id, count] of [
      ["dashboardRound", 25],
      ["dashboardGroup", 31],
    ] as const) {
      await page.locator("#" + id + "-trigger").click();
      await checkOpenOptions(page, ".grid-options button", count);
      await page.keyboard.press("Escape");
    }
    await page.locator("#dashboardRound-trigger").click();
    await page.locator('.grid-options button[value="8"]').click();
    await expect(page.locator("#dashboardResults table")).toBeVisible();
    await page.locator("#dashboardRound-trigger").click();
    await page.locator('.grid-options button[value="9"]').click();
    await expect(page.locator("#dashboardResults table")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#export")).toBeVisible();
    const download = page.waitForEvent("download");
    await page.locator("#export").click();
    const file = await download;
    if (formal) {
      await mkdir(".data/pgg-verification", { recursive: true });
      await file.saveAs(".data/pgg-verification/synthetic-export.json");
    }
    const data = JSON.parse(await readFile((await file.path())!, "utf8")) as {
      rounds: Row[];
      participants: Seat[];
      allocation: { arm: string; X: number; Y: number; movers: number[] }[];
      config: { mode: string; consentVersion: string | null };
    };
    expect(data.config.mode).toBe(formal ? "formal" : "practice");
    expect(data.config.consentVersion).toBeNull();
    expect(data.participants).toHaveLength(150);
    expect(data.rounds).toHaveLength(3600);
    expect(data.allocation).toHaveLength(15);
    expect(
      data.participants.every(
        (p) =>
          p.consentMode === "external" &&
          p.consent === null &&
          p.accepted === null &&
          typeof p.joinedAt === "number" &&
          p.practiceReviewed === 2 &&
          p.practiceRounds.length === 2,
      ),
    ).toBeTruthy();
    for (const arm of ["A", "B", "C"])
      expect(data.allocation.filter((e) => e.arm === arm)).toHaveLength(5);
    const rows = new Map(data.rounds.map((r) => [r.id + "-" + r.round, r]));
    const ownR8 = rows.get("0-8")!;
    expect(browserEvidence[0].ownLabel).toBe(ownR8.label);
    expect(browserEvidence[0].members).toEqual(ownR8.feedback.members);
    for (const row of data.rounds) {
      if (row.round > 1) {
        const prev = rows.get(row.id + "-" + (row.round - 1))!;
        expect(row.label === prev.label).toBe(row.group === prev.group);
        if (row.group !== prev.group) expect(row.round).toBe(9);
      }
      expect(row.peers.length).toBe(4);
      if (row.feedback.total !== null)
        assert.equal(
          row.feedback.score,
          (200 - 10 * row.amount! + 4 * row.feedback.total) / 10,
        );
    }
    const last = data.rounds.filter((r) => r.round === 24);
    expect(
      last.filter((r) => r.amount === null && r.status === "missing"),
    ).toHaveLength(1);
    expect(last.filter((r) => r.feedback.score === null)).toHaveLength(5);
    expect(last.find((r) => r.id === 0)?.amount).toBe(0);
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain(testStudent(0).nickname);
    expect(serialized).not.toContain('"student_id"');
    expect(serialized).not.toContain(studentCookie.value);
    const own = await sc.request.post(path + "?session=student", {
      data: { op: "personalHistory", after: 0 },
    });
    expect(await own.json()).toHaveLength(24);
    console.log(
      "PGG",
      data.config.mode,
      150,
      "seats",
      data.rounds.length,
      "rows; R9",
      149,
      "HTTP clients dispatched together after browser vote;",
      actions.join(", "),
      "one true deadline missing.",
    );
  } finally {
    await sc.close();
    await page.request.delete("/api/rooms/" + code, {
      data: { confirmed: true },
    });
  }
});
