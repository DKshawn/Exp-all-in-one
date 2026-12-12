import { takeTour } from "./helpers/pgg-tour";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { enterTeacherPage } from "./helpers/teacher-login";
import { consentFor, seniorProtocol } from "../../src/experiments/pgg/protocol";
import { seniorQuiz } from "../../src/experiments/pgg/server/paired-content";

test.use({ hasTouch: true });

async function checkFirstScreen(page: Page, info: TestInfo, label: string) {
  await page.setViewportSize({ width: 320, height: 740 });
  const buttons = page.locator("#picker button");
  await expect(buttons).toHaveCount(21);
  await expect(buttons.last()).toBeEnabled();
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

async function completePreChoice(page: Page) {
  for (const field of [
    "pre",
    ...Array.from({ length: 11 }, (_, i) => "c" + i),
  ]) {
    await page.locator("#" + field + "-trigger").click();
    await page.locator('.grid-dialog[open] button[value="10"]').click();
  }
  await page.locator("#ready").click();
  await expect(
    page.getByRole("heading", { name: "しばらくお待ちください" }),
  ).toBeVisible();
}

test.beforeEach(({ baseURL }) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Synthetic local rooms only",
  );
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
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await page.locator("#ticketsLabel").click();
  const tickets = (await page.locator("textarea").inputValue())
    .trim()
    .split(/\s+/);
  expect(tickets).toHaveLength(100);
  const code = new URL(page.url()).pathname.split("/").pop();
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const student = await context.newPage();
    await student.goto("/?code=" + code);
    await student.getByRole("button", { name: "入室する" }).click();
    await student.locator("#ticket").fill(tickets[0]);
    await expect(student.locator(".reading")).not.toContainText("23秒");
    await student.locator("#agree").check();
    await student.locator("#enter").click();
    await takeTour(student, { answer: 23, feedback: 6, senior: true });
    await expect(
      student.getByRole("heading", { name: "理解問題の開始をお待ちください" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "理解問題を開始" }).click();
    await expect(student.locator("#checkQuiz")).toBeVisible();
    for (const screen of [student, page]) {
      const bar = screen.getByRole("progressbar", {
        name: "理解問題の残り時間",
      });
      await expect(bar).toBeVisible();
      await expect(bar).toHaveAttribute("max", "120");
    }
    await student.locator("#checkQuiz").scrollIntoViewIfNeeded();
    await expect(student.locator("#clockBar")).toBeInViewport({ ratio: 1 });
    expect(
      await student.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await student
        .locator(".quiz-question")
        .first()
        .evaluate((question) => {
          const select = question.querySelector("select")!;
          return select.offsetWidth / question.clientWidth;
        }),
    ).toBeGreaterThan(0.8);
    for (let i = 0; i < 6; i++)
      await student.locator("#sq" + i).selectOption("0");
    await student.locator("#checkQuiz").click();
    await expect(student.locator("#error")).toContainText("問2");
    for (let i = 0; i < 6; i++)
      await student
        .locator("#sq" + i)
        .selectOption(String(seniorQuiz[i].correct));
    await student.locator("#checkQuiz").click();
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
      const response = await fetch(path + "?session=student", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ op, ...data }),
      });
      if (!response.ok)
        throw new Error(op + " failed: " + (await response.text()));
      return response.headers.get("set-cookie")?.split(";")[0] ?? "";
    }
    for (let i = 1; i < tickets.length; i += 10) {
      synthetic.push(
        ...(await Promise.all(
          tickets.slice(i, i + 10).map(async (ticket) => {
            const cookie = await postStudent("join", {
              ticket,
              agree: true,
              version: consentFor(seniorProtocol),
            });
            await postStudent("finishTour", {}, cookie);
            await postStudent(
              "quiz",
              { quiz: seniorQuiz.map(({ correct }) => correct) },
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
    await completePreChoice(student);
    await page.getByRole("button", { name: "確認して開始" }).click();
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
  } finally {
    await context.close();
    await page.request.delete("/api/rooms/" + code, {
      data: { confirmed: true },
    });
  }
});
test("paired demo reaches both swaps, forecasts, settlement and payoff release", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  await page.goto("/pgg/demo?preset=" + seniorProtocol);
  await enterTeacherPage(page);
  await expect(page.locator("#preset")).toHaveValue(seniorProtocol);
  await page.locator("#preset").selectOption("abc-150");
  await expect(page).toHaveURL(/preset=abc-150/);
  await page.locator("#preset").selectOption(seniorProtocol);
  await expect(page).toHaveURL(/preset=paired-100/);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.locator("#agree, .hero")).toHaveCount(0);
  await expect(page.getByLabel("定員")).toHaveValue("100人（固定）");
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
  await page.getByRole("link", { name: "同意書へ" }).click();
  await expect(page.locator(".reading")).not.toContainText(
    /24秒|第9回は配分20秒/,
  );
  await expect(page.locator("#preset, #presetSize")).toHaveCount(0);
  await expect(page.locator("#participationTerms")).toContainText("1点5円");
  await page.locator("#agree").check();
  await page.locator("#enter").click();
  await takeTour(page, {
    answer: 24,
    feedback: 7,
    override: "第9回は配分20秒",
    senior: true,
  });
  await expect(page.locator("#checkQuiz")).toBeVisible();
  await expect(page.locator(".task #clockBar")).toHaveAttribute("max", "360");
  await expect(page.locator("#demoArm")).toHaveCount(0);
  for (let i = 0; i < 6; i++)
    await page.locator("#sq" + i).selectOption(String(seniorQuiz[i].correct));
  await page.locator("#checkQuiz").click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("#pre-trigger").click();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(
    await page
      .locator(".grid-dialog[open] .grid-options button")
      .evaluateAll((options) =>
        options.every((option) => {
          const rect = option.getBoundingClientRect();
          return (
            rect.left >= 0 &&
            rect.right <= innerWidth &&
            rect.top >= 0 &&
            rect.bottom <= innerHeight
          );
        }),
      ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 740 });
  await completePreChoice(page);
  await page.locator("#next").click();
  await expect(page.locator(".pgg-opening-countdown")).toBeVisible();
  for (let round = 1; round <= 24; round++) {
    if ([9, 17].includes(round)) {
      await expect(page.locator("#view")).toContainText("表示IDも付け直します");
      await expect(page.locator("#clockBar")).toHaveAttribute(
        "max",
        round === 9 ? "6" : "8",
      );
      await page.locator("#next").click();
    }
    if ([8, 9, 12, 16, 17, 20].includes(round)) {
      await expect(page.locator("#prediction")).toBeVisible();
      await expect(page.locator("#clockBar")).toHaveAttribute(
        "max",
        round === 9 ? "13" : "11",
      );
      const input = await page.locator("#prediction").boundingBox();
      const submit = await page.locator("#forecastSubmit").boundingBox();
      expect(submit!.y - input!.y - input!.height).toBeGreaterThanOrEqual(16);
      await page.locator("#prediction").fill("7.5");
      await page.locator("#forecastSubmit").click();
      await expect(page.locator("#view")).toContainText(
        "予想を送信しました（7.5 点）",
      );
      if (round === 9) {
        await page.reload();
        await expect(page.locator("#view")).toContainText("7.5 点");
      }
      await page.locator("#next").click();
    }
    await expect(page.locator("#clockBar")).toHaveAttribute(
      "max",
      round === 9 ? "20" : "24",
    );
    if (round === 2 || round === 18) {
      const prior = page.locator(".previous-results");
      await expect(prior.locator(".member-row")).toHaveCount(5);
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
    await expect(page.locator(".round-results h2")).toHaveText(
      "第" + round + "回の結果",
    );
    await expect(page.locator("#clockBar")).toHaveAttribute(
      "max",
      round === 9 ? "9" : "7",
    );
    await page.locator("#next").click();
  }
  await expect(
    page.getByRole("heading", { name: "この実験の報酬" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "事後説明" })).toBeVisible();
});
