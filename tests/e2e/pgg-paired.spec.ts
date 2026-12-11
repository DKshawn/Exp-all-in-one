import { test, expect } from "@playwright/test";
import { enterTeacherPage } from "./helpers/teacher-login";
import { seniorProtocol } from "../../src/experiments/pgg/protocol";
import { seniorQuiz } from "../../src/experiments/pgg/server/paired-content";

test.beforeEach(({ baseURL }) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Synthetic local rooms only",
  );
});
test("paired preset through teacher creation, consent, quiz and synchronized pre-task wait", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/teacher");
  await enterTeacherPage(page);
  await page.getByRole("link", { name: /Public Goods Games/ }).click();
  await page.getByLabel("実験プリセット").selectOption(seniorProtocol);
  await page.locator('[name="title"]').fill("Synthetic paired room");
  await page.locator('[name="password"]').fill("local-fixture-pass");
  if (process.env.PGG_E2E_FORMAL_FIXTURE === "1")
    await page.locator('[name="mode"]').selectOption("formal");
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
  });
  try {
    const student = await context.newPage();
    await student.goto("/?code=" + code);
    await student.getByRole("button", { name: "入室する" }).click();
    await student.locator("#ticket").fill(tickets[0]);
    await expect(student.locator("#protocolTerms")).toContainText("30秒");
    await expect(student.locator("#protocolTerms")).not.toContainText("第9");
    await student.locator("#agree").check();
    await student.locator("#enter").click();
    await expect(
      student.getByRole("heading", { name: "理解問題の開始をお待ちください" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "理解問題を開始" }).click();
    await expect(student.locator("#checkQuiz")).toBeVisible();
    expect(
      await student.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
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
  } finally {
    await context.close();
    await page.request.delete("/api/rooms/" + code, {
      data: { confirmed: true },
    });
  }
});
test("paired demo reaches both swaps, forecasts, settlement and payoff release", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto("/demo/select");
  await enterTeacherPage(page);
  await page.getByRole("link", { name: /Public Goods Games/ }).click();
  await page.locator("#preset").selectOption(seniorProtocol);
  await expect(page.locator("#protocolTerms")).toContainText("1点5円");
  await page.locator("#agree").check();
  await page.locator("#enter").click();
  await expect(page.locator("#checkQuiz")).toBeVisible();
  await expect(page.locator("#demoArm")).toHaveCount(0);
  for (let i = 0; i < 6; i++)
    await page.locator("#sq" + i).selectOption(String(seniorQuiz[i].correct));
  await page.locator("#checkQuiz").click();
  for (const field of [
    "pre",
    ...Array.from({ length: 11 }, (_, i) => "c" + i),
  ]) {
    await page.locator("#" + field + "-trigger").click();
    await page.locator('.grid-dialog[open] button[value="10"]').click();
  }
  await page.locator("#ready").click();
  await page.locator("#next").click();
  await expect(page.locator(".pgg-opening-countdown")).toBeVisible();
  for (let round = 1; round <= 24; round++) {
    if ([9, 17].includes(round)) {
      await expect(page.locator("#view")).toContainText("表示IDも付け直します");
      await page.locator("#next").click();
    }
    if ([8, 9, 12, 16, 17, 20].includes(round)) {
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
    await page.locator('#picker button[value="0"]').click();
    await expect(page.locator("#picker button").first()).toBeDisabled();
    await page.locator("#next").click();
    await expect(page.locator(".round-results h2")).toHaveText(
      "第" + round + "回の結果",
    );
    await page.locator("#next").click();
  }
  await expect(
    page.getByRole("heading", { name: "この実験の報酬" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "事後説明" })).toBeVisible();
});
