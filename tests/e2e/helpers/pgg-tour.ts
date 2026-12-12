import { expect, type Page } from "@playwright/test";

async function checkSpotlight(page: Page, selector: string) {
  const tour = page.locator("#tour");
  const target = tour.locator(".tour-target");
  const bubble = tour.locator(".tour-bubble");
  await expect(target).toHaveCount(1);
  await expect(tour.locator(selector + ".tour-target")).toBeVisible();
  await expect(target).toBeInViewport({ ratio: 0.99 });
  await expect(bubble).toBeInViewport({ ratio: 0.99 });
  expect(
    await tour.evaluate((el) => {
      const mask = getComputedStyle(el, "::before");
      const a = el.querySelector(".tour-target")!.getBoundingClientRect();
      const b = el.querySelector(".tour-bubble")!.getBoundingClientRect();
      return (
        mask.position === "fixed" &&
        mask.backgroundColor.startsWith("rgba(") &&
        (a.right < b.left ||
          a.left > b.right ||
          a.bottom < b.top ||
          a.top > b.bottom)
      );
    }),
  ).toBe(true);
}

export async function takeTour(
  page: Page,
  options: {
    answer?: number;
    feedback?: number;
    override?: string;
    senior?: boolean;
    resume?: boolean;
  } = {},
) {
  const tour = page.locator("#tour");
  const next = tour.locator("#tourNext");
  await expect(tour.getByRole("heading", { name: "実験説明" })).toBeVisible();
  await expect(
    page.locator("#agree, #picker, #practiceNext, #clockValue, #checkQuiz"),
  ).toHaveCount(0);
  await expect(next).toBeDisabled();
  await expect(tour.locator(".session-overview")).toBeVisible();
  await checkSpotlight(page, ".decision-workspace #tourPicker");
  await expect(tour.locator("#tourPicker button")).toHaveCount(21);
  await tour.locator('button[value="0"]').click();
  await expect(tour.locator("#tourSplit strong")).toHaveText(["20 点", "0 点"]);
  await tour.locator('button[value="6"]').click();
  await expect(tour.locator("#tourSplit strong")).toHaveText(["14 点", "6 点"]);
  await next.click();
  await checkSpotlight(page, ".result-columns .group-result");
  await expect(tour.locator(".member-row")).toHaveCount(5);
  await expect(tour.locator(".member-row.mine")).toContainText("6 点");
  await expect(tour.locator(".group-stats dd").first()).toHaveText("22 点");
  await next.click();
  if (options.resume) {
    await page.keyboard.press("Escape");
    await expect(tour.locator(".tour-target, .tour-bubble")).toHaveCount(0);
    await tour.locator("#tourResume").click();
    await checkSpotlight(page, ".result-columns .result-score");
    await page.reload();
    await expect(tour).toHaveAttribute("data-focus", "score");
    await tour.locator("#tourBack").click();
    await tour.locator("#tourBack").click();
    await expect(tour.locator('[aria-pressed="true"]')).toHaveText("6");
    await next.click();
    await next.click();
  }
  await checkSpotlight(page, ".result-columns .result-score");
  await expect(tour.locator(".score-formula")).toHaveText(
    "20 − 6 ＋ 0.4 × 22 ＝ 22.8",
  );
  await next.click();
  await checkSpotlight(page, ".session-status .round-clock");
  await expect(tour.locator(".decision-workspace")).toHaveAttribute(
    "inert",
    "",
  );
  if (options.answer)
    await expect(tour.locator(".tour-timing")).toContainText(
      "配分は各回" + options.answer + "秒",
    );
  if (options.feedback)
    await expect(tour.locator(".tour-timing")).toContainText(
      "結果表示は" + options.feedback + "秒",
    );
  if (options.override)
    await expect(tour.locator(".tour-timing")).toContainText(options.override);
  await next.click();
  await checkSpotlight(page, ".session-line h1");
  const done = tour.locator("#finishTour");
  await expect(done).toHaveText(options.senior ? "理解問題へ" : "練習を始める");
  await done.click();
  await expect(tour).toHaveCount(0);
}
