import { expect, test, type Locator, type Page } from "@playwright/test";
import { signInTeacher } from "./helpers/teacher-login";
import {
  MATCHING_VARIANT_LABELS,
  type MatchingVariant,
} from "@/experiments/matching/variant-labels";

async function expectNameToFit(control: Locator) {
  const space = await control.evaluate((el) => {
    const s = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const text =
      el instanceof HTMLSelectElement
        ? el.selectedOptions[0].text
        : el.textContent!;
    const width =
      ctx.measureText(text).width +
      parseFloat(s.paddingInlineStart) +
      parseFloat(s.paddingInlineEnd) +
      (el instanceof HTMLSelectElement ? 18 : 0);
    const available = Math.min(el.clientWidth, el.parentElement!.clientWidth);
    return { remaining: available - width, text, viewport: window.innerWidth };
  });
  expect(space.remaining, JSON.stringify(space)).toBeGreaterThanOrEqual(-1);
}

async function checkNames(
  page: Page,
  control: Locator,
  variant: MatchingVariant,
  select = false,
) {
  for (const language of ["ja", "zh-CN", "en"] as const) {
    await page.locator('select[name="language"]').selectOption(language);
    const name = MATCHING_VARIANT_LABELS[language][variant];
    if (select)
      await expect(control.locator("option:checked")).toHaveText(name);
    else await expect(control).toHaveText(name);
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNameToFit(control);
    }
  }
}

for (const variant of ["chen", "robot"] as const) {
  test(`the ${variant} name follows the teacher's language in setup, rooms and demo`, async ({
    page,
  }) => {
    await signInTeacher(page.request);
    const selector = page.locator('select[name="variant"]');
    const heading = page.getByRole("heading", { level: 1 });
    await page.goto("/teacher?experiment=matching");
    await selector.selectOption(variant);
    await checkNames(page, selector, variant, true);
    await page.locator('input[name="password"]').fill("matching-review");
    await page
      .getByRole("button", { name: "Create room", exact: true })
      .click();
    await page.waitForURL("**/room/*");
    await checkNames(page, heading, variant);

    await page.goto("/teacher");
    const filter = page.locator(".teacher-room-experiment-filter select");
    await filter.selectOption(`matching:${variant}`);
    await checkNames(page, filter, variant, true);
    await checkNames(
      page,
      page
        .locator('.teacher-room-experiment[data-experiment="matching"]')
        .first(),
      variant,
    );

    await page.goto("/matching/demo");
    await selector.selectOption(variant);
    await checkNames(page, selector, variant, true);
    if (variant === "robot") {
      await page.getByRole("button", { name: "Start demo" }).click();
      await expectStudentPage(page);
      await page.getByRole("button", { name: "View teacher" }).click();
    } else {
      await page.getByRole("button", { name: "Create demo" }).click();
    }
    await checkNames(page, heading, variant);
    await page
      .getByRole("button", {
        name: variant === "robot" ? "View firm" : "View applicant",
      })
      .click();
    await expectStudentPage(page);
  });
}

async function expectStudentPage(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matching");
  await expect(page.locator("main")).not.toContainText(/Kojima|Chen–Sönmez/);
}

test("the live student page keeps the study name out of every stage", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const room = await request.post("/api/matching/rooms", {
    data: {
      title: "Kojima seminar",
      variant: "robot",
      password: "room-password",
      size: 10,
      feedback: false,
    },
  });
  await expect(room).toBeOK();
  const { code } = await room.json();
  const api = `/api/rooms/${code}`;
  await expect(
    await page.request.post(api + "/join", {
      data: { nickname: "Student", pin: "4321" },
    }),
  ).toBeOK();
  await page.goto(`/room/${code}`);
  await expect(page.getByRole("heading", { name: "開始待ち" })).toBeVisible();
  await expectStudentPage(page);
  const command = (action: string) =>
    request.post(api + "/matching?session=teacher", { data: { action } });
  await expect(await command("start")).toBeOK();
  await expect(
    page.getByRole("heading", { name: "企業の採用範囲" }),
  ).toBeVisible();
  await expectStudentPage(page);
  for (const label of ["次へ", "次へ", "理解度を確認"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
  }
  await expect(
    page.getByRole("heading", { name: "理解度の確認" }),
  ).toBeVisible();
  await expectStudentPage(page);
  await page.getByRole("radio", { name: "2 人 · 0 点" }).check();
  await page.getByRole("button", { name: "回答を確認" }).click();
  await expect(page.getByRole("heading", { name: "練習" })).toBeVisible();
  await expectStudentPage(page);
  await page.getByRole("radio", { name: /100%/ }).check();
  await page.getByRole("button", { name: "実験を始める" }).click();
  await expect(page.getByText(/ラウンド 1 \/ 60/)).toBeVisible();
  await expectStudentPage(page);
  const full = page.getByRole("radio", { name: /100%/ });
  if (await full.count()) {
    await full.check();
    await page.getByRole("button", { name: "この範囲で提出" }).click();
  } else {
    await page.getByRole("button", { name: "結果を見る" }).click();
  }
  await expect(page.getByRole("heading", { name: "採用結果" })).toBeVisible();
  await expectStudentPage(page);
  await expect(await command("finish")).toBeOK();
  await expect(page.getByRole("heading", { name: "実験終了" })).toBeVisible();
  await expectStudentPage(page);
});

test("switching the demo back to the firm restores the student heading", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  await page.getByRole("button", { name: "デモを開始" }).click();
  await expectStudentPage(page);
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Kojima–Pathak｜大規模マッチング理論",
  );
  await page.getByRole("button", { name: "企業画面を見る" }).click();
  await expectStudentPage(page);
});
