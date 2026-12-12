import { takeTour } from "./helpers/pgg-tour";
import { test, expect, type Page } from "@playwright/test";
import { enterTeacherPage } from "./helpers/teacher-login";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { CONSENT } from "../../src/experiments/pgg/consent";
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
async function checkConsentPage(page: Page, demo: boolean) {
  await expect(
    page.getByRole("heading", { name: "研究参加の同意書" }),
  ).toBeVisible();
  await expect(page.locator(".reading")).toContainText(
    "持ち点20点を個人口座とグループ口座に配分します",
  );
  await expect(page.locator(".reading")).toContainText(
    "不参加による不利益はありません",
  );
  await expect(page.locator(".reading")).toContainText("匿名の参加番号");
  await expect(page.locator("#roomTerms details")).toHaveAttribute("open", "");
  await expect(page.locator("#roomTerms dt")).toHaveText([
    "研究責任者",
    "倫理審査",
    "報酬・換算",
    "問い合わせ",
    "保管・利用期間",
    "撤回後の記録の取扱い",
  ]);
  await expect(page.locator("#roomTerms dd")).toHaveCount(6);
  await expect(page.locator("#view")).not.toContainText(/ja-draft|進め方/);
  await expect(page.getByRole("checkbox")).toHaveAccessibleName(
    demo
      ? "説明を読み、デモの利用に同意します"
      : "説明を読み、参加に同意します",
  );
  if (demo)
    await expect(page.locator("#roomTerms")).toContainText("記入項目の見本");
  else await expect(page.locator("#roomTerms")).not.toContainText("見本");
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
async function checkParameterRow(page: Page) {
  const facts = page.locator(".facts > span");
  await expect(facts).toHaveText(["1組 5 人", "持ち点 20 点", "24 回"]);
  const items = await facts.evaluateAll((els) =>
    els.map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = Array.from(range.getClientRects());
      const hero = el.closest(".hero")!.getBoundingClientRect();
      return {
        y: lines[0].y,
        size: getComputedStyle(el).fontSize,
        fits:
          lines.length === 1 &&
          lines[0].left >= hero.left &&
          lines[0].right <= hero.right,
      };
    }),
  );
  expect(new Set(items.map((item) => item.y)).size).toBe(1);
  expect(items.every((item) => item.size === "16px" && item.fits)).toBe(true);
}
async function checkOpeningCountdown(page: Page) {
  const card = page.locator(".pgg-opening-countdown");
  const timer = card.getByRole("timer", { name: "第1回開始まで" });
  await expect(timer).toBeVisible();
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
test("PGG Demo uses native consent, two practices, private controls, dashboard and withdrawal from the demo", async ({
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
  await page.getByRole("link", { name: "同意書へ" }).click();
  await expect(page.locator("#preset, #presetSize")).toHaveCount(0);
  await checkConsentPage(page, true);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(page.locator("#enter")).toBeVisible();
    await checkParameterRow(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 740 });
  await expect(page.locator("#enter")).toBeDisabled();
  await page.locator("#no").click();
  await expect(
    page.getByRole("heading", { name: "参加を終了しました" }),
  ).toBeVisible();
  await page.reload();
  await page.locator("#agree").check();
  await page.locator("#enter").click();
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
    await expect(page.locator(".result-score dd .score-formula")).toHaveText(
      "20 − 0 ＋ 0.4 × 16 ＝ 26.4",
    );
    await expect(
      page.locator(".history-content tbody tr").first().locator("td"),
    ).toHaveText(["0", "26.4"]);
    await expect
      .poll(() =>
        page
          .locator(".score-detail strong")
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
  await page.locator("#pre-trigger").click();
  await checkOpenOptions(page, ".grid-dialog .grid-options button", 22);
  await page.keyboard.press("Escape");
  await expect(page.locator("#pre")).toHaveValue("");
  await page.locator("#pre-trigger").click();
  await page.locator('.grid-options button[value="0"]').click();
  await expect(page.locator("#pre")).toHaveValue("0");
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
  await page.locator("#showDashboard").click();
  await expect(page.locator("#dashboard")).toBeVisible();
  await page.keyboard.press("Escape");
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
  await expect(page.getByRole("link", { name: "同意書へ" })).toBeVisible();
  await expect(page.locator("#agree")).toHaveCount(0);
});

test("integrated demo keeps settings separate from consent and resumes only the selected size", async ({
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
  const next = page.getByRole("link", { name: "同意書へ" });
  const back = page.getByRole("link", { name: "実験設定に戻る" });
  await expect(settings).toBeVisible();
  await expect(page.locator("#presetSize")).toHaveValue("150");
  await expect(page.getByText("固定6組・交換12ペア")).toBeVisible();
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
  await page.locator("#presetSize").selectOption("25");
  await next.click();
  await expect(page.locator("#agree")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#presetSize")).toHaveValue("25");
  await expect(answer).toHaveValue("18");
  await expect(page.getByText("固定1組・交換2ペア")).toBeVisible();
  for (const [language, heading] of [
    ["zh-CN", "实验设置"],
    ["en", "Experiment settings"],
    ["ja", "実験設定"],
  ]) {
    await page.locator("header select").selectOption(language);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.locator("#presetSize")).toHaveValue("25");
  }
  await page.reload();
  await expect(page.locator("#presetSize")).toHaveValue("25");
  await expect(answer).toHaveValue("18");
  await next.click();
  await expect(page.locator(".reading")).not.toContainText("18秒");
  await expect(page.locator("#enter")).toHaveText("同意して実験説明へ");
  await expect(page.locator("#enter")).toBeDisabled();
  await expect(settings).toHaveCount(0);
  await expect(page.locator("#preset, #presetSize")).toHaveCount(0);
  await back.click();
  await expect(page.locator("#presetSize")).toHaveValue("25");
  await page.locator("#presetSize").selectOption("20");
  await next.click();
  await page.locator("#agree").check();
  expect(creations).toHaveLength(0);
  await page.locator("#enter").click();
  await takeTour(page, { answer: 18, resume: true });
  const practice = page.getByRole("heading", { name: "練習 1 / 2" });
  await expect(practice).toBeVisible();
  expect(creations).toEqual([
    expect.objectContaining({
      mode: "demo",
      protocol: "integrated",
      size: 20,
      timing: { answerSeconds: 18 },
      agree: true,
    }),
  ]);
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
  await page.locator("#presetSize").selectOption("20");
  await resume.click();
  await expect(practice).toBeVisible();
  await page.reload();
  await expect(practice).toBeVisible();
  expect(creations).toHaveLength(1);
});

test("integrated demo uses the main round layout for practice and keeps the two histories separate", async ({
  page,
}) => {
  await page.goto("/pgg/demo?preset=integrated&size=20");
  await enterTeacherPage(page);
  await page.getByText("準備・回別設定", { exact: true }).click();
  await page.locator('[name="countdownSeconds"]').fill("1");
  await page.locator('[name="feedbackSeconds"]').fill("60");
  await page.locator('[name="quizSeconds"]').fill("90");
  await page.getByRole("link", { name: "同意書へ" }).click();
  await page.locator("#agree").check();
  await page.locator("#enter").click();
  await expect(page.locator(".demo-controls")).toHaveAttribute("inert", "");
  await page.locator("#tourClose").click();
  await page.locator("#switchDemo").click();
  await expect(page.locator(".demo-monitor .session-line")).toContainText(
    "実験説明",
  );
  await page.locator("#switchDemo").click();
  await takeTour(page, { feedback: 60 });
  await expect(page.locator(".session-line h1")).toHaveText("練習 1 / 2");
  await page.locator("#switchDemo").click();
  await expect(page.locator(".demo-monitor .session-line")).toContainText(
    "練習 1 / 2",
  );
  await checkPracticeProgress(page);
  await page.locator("#switchDemo").click();

  const positions = [];
  for (const practice of [true, false]) {
    for (const round of [1, 2]) {
      await expect(page.locator(".session-line h1")).toHaveText(
        practice ? `練習 ${round} / 2` : `第 ${round} / 24 回`,
      );
      await expect(page.locator("#clockValue")).toHaveCount(practice ? 0 : 1);
      await expect(page.locator(".round-step")).toHaveCount(practice ? 2 : 24);
      const results = page.locator(
        ".paired-workspace > .round-results:first-child",
      );
      if (round === 1) await expect(results).toHaveClass(/empty-results/);
      else {
        await expect(results).toHaveClass(/previous-results/);
        await expect(results.locator(".member-row")).toHaveCount(5);
        await expect(results.locator(".mine")).toContainText("あなた");
        await expect(results.locator(".result-columns")).toHaveCount(0);
      }
      const layout = [];
      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 740 });
        if (practice && width === 1280) await checkPracticeProgress(page);
        await page.evaluate(() => scrollTo(0, 0));
        await checkOpenOptions(page, "#picker button", 21);
        layout.push(await page.locator("#picker").boundingBox());
      }
      if (practice) positions.push(layout);
      else expect(layout).toEqual(positions[round - 1]);
      await page.locator(`#picker button[value="${round * 5}"]`).click();
      if (!practice) await page.locator("#next").click();
      await expect(page.locator(".session-phase")).toHaveText("結果表示");
      if (practice) await checkPracticeProgress(page);
      await expect(page.locator(".history-content tbody tr")).toHaveCount(
        round,
      );
      expect(
        await page
          .locator(".history-content")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      if (round === 2) {
        await page.locator('[data-review="1"]').click();
        await expect(page.locator(".score-detail strong")).toHaveText("5 点");
        await page.locator('[data-review="2"]').click();
        await expect(page.locator(".score-detail strong")).toHaveText("10 点");
      }
      if (practice) await page.locator("#practiceNext").click();
      else if (round === 1) await page.locator("#next").click();
    }
    if (practice) {
      await expect(page.locator("#checkQuiz")).toBeVisible();
      const bar = page.getByRole("progressbar", { name: "理解問題の残り時間" });
      await expect(bar).toHaveAttribute("max", "90");
      await page.locator("#checkQuiz").scrollIntoViewIfNeeded();
      await expect(bar).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#sq5")).toBeInViewport({ ratio: 1 });
      const remaining = () =>
        bar.evaluate((el: HTMLProgressElement) => el.value);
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
      await page.locator("#demoSkip").click();
    }
  }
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
    await page.getByRole("link", { name: "同意書へ" }).click();
    await page.locator("#agree").check();
    await page.locator("#enter").click();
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
    await expect(notice).toHaveText("メンバーを再編成しました。");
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
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await expect(page.locator("#ticketsLabel")).toBeVisible();
  await page.locator("#ticketsLabel").click();
  const browserEvidence = [] as {
    round: number;
    ownLabel: string;
    members: Record<string, number | null>;
  }[];
  const code = new URL(page.url()).pathname.split("/").pop()!,
    tickets = (await page.locator("textarea").inputValue()).trim().split(/\s+/);
  expect(tickets).toHaveLength(150);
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
    await student.getByRole("button", { name: "入室する" }).click();
    await expect(student.locator("#enter")).toBeDisabled();
    await student.locator("#ticket").fill(tickets[0]);
    await expect(student.locator("#agree")).toBeEnabled();
    if (formal) {
      await checkConsentPage(student, false);
      await expect(student.locator("#roomTerms")).toContainText("SYNTHETIC");
      await student.setViewportSize({ width: 320, height: 740 });
      await checkParameterRow(student);
      await student.setViewportSize({ width: 390, height: 740 });
    }
    expect((await tc("host")).joined).toBe(0);
    await student.locator("#agree").check();
    await student.locator("#enter").click();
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
      await expect(
        student.locator(".result-score dd .score-formula"),
      ).toHaveText("20 − 20 ＋ 0.4 × 36 ＝ 14.4");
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
    for (const [width, height] of [
      [320, 740],
      [390, 740],
      [740, 320],
      [1280, 740],
    ]) {
      await student.setViewportSize({ width, height });
      for (const id of ["pre", "c10"]) {
        await student.locator("#" + id + "-trigger").click();
        await checkOpenOptions(student, ".grid-options button", 22);
        await student.keyboard.press("Escape");
      }
    }
    await student.setViewportSize({ width: 390, height: 740 });
    await student.locator("#pre-trigger").click();
    const zero = await student
      .locator('.grid-options button[value="0"]')
      .boundingBox();
    assert(zero && zero.height > 0);
    await student.mouse.click(
      zero.x + zero.width / 2,
      zero.y + zero.height / 2,
    );
    await expect(student.locator("#pre")).toHaveValue("0");
    for (let i = 0; i < 11; i++) {
      await student.locator("#c" + i + "-trigger").click();
      await student.locator('.grid-options button[value="16"]').click();
    }
    await student.locator("#ready").click();
    await student.reload();
    await expect(
      student.getByRole("heading", { name: "しばらくお待ちください" }),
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
      const resp = await fetch(url + "?session=student", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ op, ...data }),
      });
      const result = await resp.json();
      assert.equal(resp.status, status, op + " " + (result.error ?? ""));
      return resp.headers.get("set-cookie")?.split(";")[0] ?? "";
    }
    await call(
      "join",
      { agree: false, version: CONSENT, ticket: tickets[1] },
      "",
      400,
    );
    await call(
      "join",
      { agree: true, version: CONSENT, ticket: tickets[0] },
      "",
      403,
    );
    await call("export", {}, cookies[0], 403);
    // Join in seat order so each real browser can resume the intended participant.
    for (const ticket of tickets.slice(1)) {
      cookies.push(
        await call("join", { agree: true, version: CONSENT, ticket }),
      );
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
                await expect(notice).toHaveText("メンバーを再編成しました。");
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
    await page.locator("#showDashboard").click();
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
      config: { mode: string; consentVersion: string };
    };
    expect(data.config.mode).toBe(formal ? "formal" : "practice");
    expect(data.config.consentVersion).toBe(CONSENT);
    expect(data.participants).toHaveLength(150);
    expect(data.rounds).toHaveLength(3600);
    expect(data.allocation).toHaveLength(15);
    expect(
      data.participants.every(
        (p) =>
          p.consent === CONSENT &&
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
    expect(serialized).not.toContain(tickets[0]);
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
