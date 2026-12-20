import { expect, type Page } from "@playwright/test";

export async function createPggRoom(page: Page) {
  // First access can initialize the local database and compile the room route.
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/pgg/rooms",
      { timeout: 45000 },
    ),
    page.getByRole("button", { name: "ルームを作成" }).click(),
  ]);
  expect(created.ok()).toBe(true);
  // Navigation can discard the POST body before Playwright gets to read it.
  await expect(page).toHaveURL(/\/room\/[A-Z2-9]{6}\?entry=teacher$/, {
    timeout: 45000,
  });
  await expect(page.getByText("出席表 CSV", { exact: true })).toBeVisible();
  return new URL(page.url()).pathname.split("/").pop()!;
}

export async function checkCountdownColor(
  page: Page,
  selector = "#clockValue",
) {
  await expect(page.locator(selector)).toHaveCSS("color", "rgb(186, 64, 84)");
}

export async function checkStudentEntry(
  page: Page,
  code: string,
  student: { studentId: string; nickname: string; pin: string },
) {
  await expect(page.locator('[name="code"]')).toHaveValue(code);
  await expect(page.locator("#ticket,#agree,.reading,#no")).toHaveCount(0);
  for (const [key, value] of Object.entries(student))
    await page.locator('[name="' + key + '"]').fill(value);
  await expect(page.getByRole("button", { name: "入室する" })).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
export async function checkPrePicker(page: Page, field: string) {
  const current = page.locator(".score-field[aria-current=true]");
  await expect(current).toHaveId(field);
  await expect(current).toHaveCSS("background-color", "rgb(35, 128, 101)");
  const panel = page.locator("#prePicker");
  await expect(panel).toHaveCount(1);
  await expect(panel.locator("button")).toHaveText(
    Array.from({ length: 21 }, (_, n) => String(n)),
  );
  await expect(page.locator(".grid-dialog")).toHaveCount(0);
  await expect
    .poll(() =>
      current.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        const picker = document.getElementById("prePicker")!;
        const box = picker.getBoundingClientRect();
        const mobile = innerWidth <= 760;
        const keys = [...picker.querySelectorAll("button")];
        return {
          placement: mobile
            ? el.nextElementSibling === picker &&
              Math.abs(box.top - bounds.bottom) < 2
            : box.left > bounds.right &&
              getComputedStyle(picker).position === "sticky",
          fits:
            document.documentElement.scrollWidth <= innerWidth &&
            el.scrollWidth <= el.clientWidth &&
            box.right <= innerWidth &&
            box.left >= 0,
          touch: keys.every((k) => k.offsetHeight >= 44 && k.offsetWidth >= 44),
        };
      }),
    )
    .toEqual({ placement: true, fits: true, touch: true });
}

export async function checkScoreLayout(page: Page) {
  const formula = page.locator(".score-formula");
  await expect(formula.locator(".score-labels > span")).toHaveText([
    "あなたの得点",
    "個人口座への振込",
    "グループ口座の合計",
  ]);
  await expect(formula.locator(".score-operator")).toHaveText(["=", "+", "×"]);
  await expect
    .poll(() =>
      formula.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        const cells = (row: string) =>
          Array.from(el.querySelectorAll(row + " > *"), (cell) =>
            cell.getBoundingClientRect(),
          );
        const values = cells(".score-values");
        const labels = cells(".score-labels");
        const amounts = [values[0], values[2], values[6]];
        const center = (box: DOMRect) => box.x + box.width / 2;
        return {
          centered: [1, 3, 5].every(
            (i) =>
              Math.abs(
                center(values[i]) -
                  (values[i - 1].right + values[i + 1].left) / 2,
              ) < 1,
          ),
          aligned: labels.every(
            (box, i) => Math.abs(center(box) - center(amounts[i])) < 1,
          ),
          twoRows:
            Math.max(...values.map((box) => box.bottom)) <=
            Math.min(...labels.map((box) => box.top)),
          fits: [values, labels].every((row) =>
            row.every(
              (box, i) =>
                box.left >= bounds.left - 2 &&
                box.right <= bounds.right + 2 &&
                (i === 0 || box.left >= row[i - 1].right),
            ),
          ),
        };
      }),
    )
    .toEqual({
      centered: true,
      aligned: true,
      twoRows: true,
      fits: true,
    });
}

export async function checkExchangeTable(page: Page, reveal: boolean) {
  const table = page.locator(".exchange-table");
  if (await page.locator("#forecastSubmit").count())
    await expect(page.locator("#forecastSubmit")).toBeInViewport({
      ratio: 0.99,
    });
  await expect(table.locator("tbody tr")).toHaveCount(6);
  await expect(table.locator('[data-change="out"]')).toHaveCount(
    reveal ? 1 : 0,
  );
  await expect(table.locator('[data-change="in"] td')).toBeEmpty();
  await expect(table.locator('tbody tr:not([data-change="in"]) td')).toHaveText(
    Array(5).fill(/^\d+点$/),
  );
  expect(
    await table.evaluate((el) => {
      const bounds = el.getBoundingClientRect();
      return (
        el.scrollWidth <= el.clientWidth &&
        [...el.querySelectorAll("th,td")].every((cell) => {
          const box = cell.getBoundingClientRect();
          return (
            box.left >= bounds.left &&
            box.right <= bounds.right &&
            cell.scrollWidth <= cell.clientWidth
          );
        })
      );
    }),
  ).toBe(true);
}

export async function checkMemberNames(page: Page) {
  const labels = page.locator(".member-row .member-id");
  await expect(labels).toHaveCount(5);
  await expect(page.locator(".member-row.mine .member-id")).toHaveText(
    "あなた",
  );
  expect(
    (
      await page.locator(".member-row:not(.mine) .member-id").allTextContents()
    ).sort(),
  ).toEqual(["メンバーA", "メンバーB", "メンバーC", "メンバーD"]);
  const clipped = await labels.evaluateAll((items) =>
    items
      .filter((item) => {
        const box = item.parentElement!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(item);
        const text = range.getBoundingClientRect();
        return (
          text.left < box.left - 1 ||
          text.right > box.right + 1 ||
          text.height > parseFloat(getComputedStyle(item).lineHeight) + 1
        );
      })
      .map((item) => item.textContent),
  );
  expect(clipped).toEqual([]);
}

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
    variableTime?: boolean;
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
  await expect(tour.locator(".tour-head span")).toHaveText("1 / 4");
  await expect(tour.locator(".tour-head progress")).toHaveAttribute("max", "4");
  await expect(tour.locator(".tour-copy")).toContainText("制限時間");
  await expect(tour.locator(".tour-copy")).not.toContainText(
    /選び直せます|送信されません/,
  );
  if (options.answer) {
    await expect(tour.locator("#exampleClockValue")).toHaveText(
      options.answer + " 秒",
    );
    await expect(tour.locator("#tourDescription")).toContainText(
      (options.variableTime ? "第1回は" : "各回") + options.answer + "秒",
    );
  }
  await expect(tour.locator(".session-overview")).toBeVisible();
  await checkSpotlight(page, ".decision-workspace #tourPicker");
  await checkCountdownColor(page, "#exampleClockValue");
  await expect(tour.locator("#tourPicker button")).toHaveCount(21);
  await tour.locator('button[value="0"]').click();
  await expect(tour.locator("#tourSplit strong")).toHaveText(["20 点", "0 点"]);
  await tour.locator('button[value="6"]').click();
  await expect(tour.locator("#tourSplit strong")).toHaveText(["14 点", "6 点"]);
  await next.click();
  await checkSpotlight(page, ".result-columns .group-result");
  await expect(tour.locator("#tourTitle")).toHaveText("全員の配分を確認する");
  await expect(tour.locator("#tourDescription")).toContainText(
    "同じグループのメンバー全員",
  );
  if (options.feedback)
    await expect(tour.locator("#exampleClockValue")).toHaveText(
      options.feedback + " 秒",
    );
  await expect(tour.locator(".chart-caption")).toHaveText(
    "同じグループのメンバーが、グループ口座に振り込んだ点数一覧",
  );
  await checkMemberNames(page);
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
  await expect(tour.locator("#tourTitle")).toHaveText("得点の確認");
  await expect(tour.locator(".tour-formula")).toHaveText(
    "(個人口座への振込)+0.4 × (グループ口座への振込額の合計)",
  );
  await expect(tour.locator(".score-values")).toHaveText(
    "22.8点 = (14点) + 0.4 × (22点)",
  );
  await checkScoreLayout(page);
  await next.click();
  await checkSpotlight(page, ".session-line h1");
  await expect(tour.locator(".tour-head span")).toHaveText("4 / 4");
  await expect(tour.locator(".tour-copy")).not.toContainText(
    /組|理解問題|事前課題|本番 24回|1点2円/,
  );
  await expect(tour.locator(".decision-workspace")).toHaveAttribute(
    "inert",
    "",
  );
  const done = tour.locator("#finishTour");
  await expect(done).toHaveText(options.senior ? "理解問題へ" : "練習を始める");
  await done.click();
  await expect(tour).toHaveCount(0);
}
