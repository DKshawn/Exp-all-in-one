import { approveStart } from "./helpers/safe-start";
import { expect, test, type Page } from "@playwright/test";
import { enterTeacherPage } from "./helpers/teacher-login";
import { expectEndButton } from "./helpers/end-experiment";

async function expectToolbarBelowHeader(page: Page) {
  const header = page.locator(".study-shell > header");
  const toolbar = page.getByRole("region", { name: "ひとりデモの操作" });
  for (const width of [1366, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(header).toBeVisible();
    await expect(toolbar).toBeVisible();
    // Read both rectangles in the same frame after the viewport resize.
    await expect
      .poll(() =>
        toolbar.evaluate((el) => {
          const header = el.closest(".study-shell")!.querySelector("header")!;
          return (
            el.getBoundingClientRect().top -
            header.getBoundingClientRect().bottom
          );
        }),
      )
      .toBeGreaterThanOrEqual(-1);
  }
  await page.setViewportSize({ width: 1366, height: 900 });
}

test("DA demo settings use the demo palette and toolbar follows the header", async ({
  page,
}) => {
  await page.goto("/demo");
  await enterTeacherPage(page);
  const dialog = page.getByRole("dialog", { name: "実験の詳細設定" });
  await expect(async () => {
    if (!(await dialog.isVisible()))
      await page
        .getByRole("button", { name: "作成前に詳細を設定" })
        .click({ timeout: 2000 });
    await expect(dialog).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 12000 });
  await expect(
    dialog.locator('.study-setup-step-toggle[aria-expanded="true"]'),
  ).toHaveCSS("background-color", "rgb(255, 243, 207)");
  await dialog.getByRole("button", { name: "確定して次へ" }).click();
  await dialog.getByRole("button", { name: "確定して次へ" }).click();
  await dialog
    .getByRole("combobox", { name: "供需プリセット" })
    .selectOption("overlap");
  await expect(
    dialog.locator(".study-equilibrium-comparison tbody tr").last(),
  ).toHaveCSS("background-color", "rgb(255, 243, 207)");
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
  await page.getByRole("button", { name: "ルーム作成", exact: true }).click();
  await expectToolbarBelowHeader(page);
  await expect(
    page.locator('.study-setup-step-toggle[aria-expanded="true"]'),
  ).toHaveCSS("background-color", "rgb(255, 243, 207)");
  await page.getByRole("button", { name: "学生画面を見る" }).click();
  await expectToolbarBelowHeader(page);
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await page.getByRole("button", { name: "確定して次へ", exact: true }).click();
  await page.getByRole("button", { name: "確定して次へ", exact: true }).click();
  await page.getByRole("spinbutton", { name: "入室受付時間（秒）" }).fill("5");
  await page.getByRole("button", { name: "締切タイマーを開始" }).click();
  await expect(page.getByRole("button", { name: "実験を開始" })).toBeEnabled();
  approveStart(page);
  await page.getByRole("button", { name: "実験を開始" }).click();
  await page.getByRole("button", { name: "開始を取り消す" }).click();
  approveStart(page);
  await page.getByRole("button", { name: "実験を開始" }).click();
  await expectToolbarBelowHeader(page);
  const roster = page.getByRole("region", { name: /^学生の割り当て/ });
  const openRoster = roster.getByRole("button", { name: "割り当てを表示" });
  await expect(openRoster).toHaveAttribute("aria-expanded", "false");
  await expect(roster.locator(".study-roster-content")).toBeHidden();
  await openRoster.click();
  const closeRoster = roster.getByRole("button", {
    name: "割り当てを折りたたむ",
  });
  await expect(closeRoster).toHaveAttribute("aria-expanded", "true");
  await expect(roster.locator(".study-roster-content")).toBeVisible();
  await closeRoster.click();
  await expect(roster.locator(".study-roster-content")).toBeHidden();
  await expectEndButton(page);
  await expect(
    page.locator('.study-market-progress [aria-current="step"]').first(),
  ).toHaveCSS("background-color", "rgb(244, 203, 81)");
  await page.getByRole("button", { name: "学生画面を見る" }).click();
  await expectToolbarBelowHeader(page);
  await expect(page.locator('.round-display [aria-current="step"]')).toHaveCSS(
    "background-color",
    "rgb(244, 203, 81)",
  );
  await expect(
    page.getByRole("button", { name: "実験を終了", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await page.getByRole("button", { name: "実験を終了", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "終了する" })
    .click();
  await expect(
    page.getByRole("button", { name: "実験を終了", exact: true }),
  ).toHaveCount(0);
});

test("DA size preview keeps the demo toolbar outside the simulated screen", async ({
  page,
}) => {
  await page.goto("/demo/preview");
  await enterTeacherPage(page);
  const frame = page.frameLocator('iframe[title="操作できるひとりデモ"]');
  await frame.getByRole("button", { name: "ルーム作成", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "ひとりデモの操作" }),
  ).toBeVisible();
  await expect(
    frame.getByRole("region", { name: "ひとりデモの操作" }),
  ).toHaveCount(0);
  await expect(frame.locator(".study-shell > header")).toBeVisible();
});
