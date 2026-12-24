import { startMatching } from "./helpers/safe-start";
import { approveStart } from "./helpers/safe-start";
import { expect, test, type Page } from "@playwright/test";
import { signInTeacher } from "./helpers/teacher-login";

async function expectHiringLimits(page: Page, capacities: number[]) {
  const limits = page.getByRole("table", {
    name: "1グループあたりの企業別定員",
  });
  await expect(limits.getByRole("columnheader")).toHaveText([
    "企業",
    ...capacities.map((_, i) => String.fromCharCode(65 + i)),
  ]);
  await expect(limits.getByRole("rowheader")).toHaveText([
    "企業区分",
    "定員（人）",
  ]);
  await expect(limits.locator("tbody tr").last().getByRole("cell")).toHaveText(
    capacities.map(String),
  );
}

async function checkCompanyTable(page: Page, count: number) {
  const table = page.getByRole("region", { name: "企業別得点と採用枠" });
  const panel = page.locator("section").filter({ has: table });
  await expect(panel.getByRole("heading")).toHaveCount(1);
  await expect(panel.getByRole("heading")).toHaveText(
    /^あなたは応募者 \d+です$/,
  );
  await expect(panel).not.toContainText("グループ 1");
  await expect(panel).not.toContainText("未採用者は順に応募します");
  await expect(table.locator("tbody tr")).toHaveCount(count);

  for (const [width, height] of [
    [1832, 1178],
    [1280, 720],
    [390, 844],
    [320, 740],
  ]) {
    await page.setViewportSize({ width, height });
    const geometry = await table.evaluate((region) => {
      const bounds = region.getBoundingClientRect();
      const rows = region.querySelectorAll("tbody tr");
      return {
        headerVisible:
          region.querySelector("thead")!.getBoundingClientRect().top >=
          bounds.top,
        tenthBottom: rows[9].getBoundingClientRect().bottom - bounds.top,
        visibleBottom: region.clientTop + region.clientHeight,
        scrollTop: region.scrollTop,
        scrollRange: region.scrollHeight - region.clientHeight,
        horizontalRange: region.scrollWidth - region.clientWidth,
      };
    });
    expect(geometry.scrollTop).toBe(0);
    expect(geometry.headerVisible).toBe(true);
    expect(geometry.tenthBottom).toBeLessThanOrEqual(
      geometry.visibleBottom + 1,
    );
    expect(geometry.horizontalRange).toBe(0);
    await expect(
      table.getByRole("rowheader", { name: "J", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    if (width < 768) {
      const ranking = page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name: "志望順位" }) });
      const leftCard = await panel.boundingBox();
      const rankingCard = await ranking.boundingBox();
      expect(rankingCard!.y).toBeGreaterThanOrEqual(
        leftCard!.y + leftCard!.height,
      );
    }
    if (count === 10) expect(geometry.scrollRange).toBe(0);
    else expect(geometry.scrollRange).toBeGreaterThan(0);
  }
}

test("company capacities scroll across within the teacher panel", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByLabel("1グループの応募者数").fill("150");
  await page
    .getByRole("spinbutton", { name: "企業数", exact: true })
    .fill("150");
  const region = page.getByRole("region", {
    name: "1グループあたりの企業別定員",
  });
  await expect(region.getByRole("cell")).toHaveCount(300);
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const layout = await region.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
      const bounds = el.getBoundingClientRect();
      const label = el.querySelector("tbody th")!.getBoundingClientRect();
      const last = el.querySelector("td:last-child")!.getBoundingClientRect();
      return {
        scroll: el.scrollLeft,
        firstLeft: label.left - bounds.left,
        lastRight: bounds.right - last.right,
        panelRight: bounds.right,
      };
    });
    expect(layout.scroll).toBeGreaterThan(0);
    expect(Math.abs(layout.firstLeft)).toBeLessThanOrEqual(1);
    expect(Math.abs(layout.lastRight)).toBeLessThanOrEqual(1);
    expect(layout.panelRight).toBeLessThanOrEqual(width);
  }
});

test("the demo shows companies A through J without scrolling the table", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await expect(page.locator('select[name="treatment"]')).toHaveCount(0);
  await page.getByRole("button", { name: "デモを作成" }).click();
  await expectHiringLimits(page, [1, 1, 1]);
  const preview = page.getByRole("table", { name: "グループ分けの予定" });
  await page.getByLabel("デモ入室人数").fill("50");
  await expect(preview.getByRole("columnheader")).toHaveText([
    "グループ数",
    "1グループの応募者数",
    "ロボット総数",
  ]);
  await expect(preview.getByRole("cell")).toHaveText(["17", "3", "1"]);
  const grouping = page.getByRole("combobox", { name: "グループ分け" });
  await grouping.selectOption({ label: "グループ数を指定" });
  await expect(preview.getByRole("cell")).toHaveText(["1", "50", "0"]);
  await page.getByLabel("デモ入室人数").fill("1");
  await expect(
    page.getByRole("spinbutton", { name: "グループ数" }),
  ).toBeVisible();
  await grouping.selectOption({ label: "1グループの人数を指定" });
  await page.getByLabel("1グループの応募者数").fill("15");
  await page
    .getByRole("spinbutton", { name: "企業数", exact: true })
    .fill("10");
  const capacities = [1, 1, 1, 2, 1, 2, 2, 1, 2, 2];
  await expectHiringLimits(page, capacities);
  approveStart(page);
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await checkCompanyTable(page, 10);
  await page.getByRole("button", { name: "企業 J", exact: true }).click();
  await page.getByRole("button", { name: "順位を提出" }).click();
  await expect(
    page.getByRole("heading", { name: "ラウンド 2 / 3 · DA" }),
  ).toBeVisible();
  await expect(page.locator(".matching-order")).toHaveText("—");
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await expectHiringLimits(page, capacities);
});

test("group progress and early completion distinguish finished group-rounds", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByLabel("デモ入室人数").fill("5");
  approveStart(page);
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  const groups = page.getByRole("table", { name: "グループ別の進行状況" });
  await expect(groups.getByRole("rowheader")).toHaveText(["1", "2"]);
  await expect(groups.locator("tbody tr").last().getByRole("cell")).toHaveText([
    "2 / 2",
    "1",
  ]);
  await expect(
    page.getByRole("heading", { name: "アルゴリズム別の結果" }),
  ).toHaveCount(0);
  const hires = page.getByRole("table", { name: "個別の採用結果" });
  await expect(hires.locator("tbody tr")).toHaveCount(3);
  await expect(
    hires.getByRole("cell", { name: "ロボット", exact: true }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "実験を終了" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "終了する" })
    .click();
  await expect(
    page.getByRole("heading", { name: "アルゴリズム別の結果" }),
  ).toBeVisible();
  await expect(hires.locator("tbody tr")).toHaveCount(3);
});
test("demo group and applicant selectors show each seat's own data for 100 arrivals in three groups", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.getByRole("button", { name: "デモを作成" }).click();
  const controls = page.getByRole("region", { name: "デモ操作" });
  const group = controls.getByRole("combobox", {
    name: "グループ",
    exact: true,
  });
  const applicant = controls.getByRole("combobox", {
    name: "応募者",
    exact: true,
  });
  await expect(controls.getByRole("combobox")).toHaveCount(0);
  await page.getByRole("button", { name: "学生画面を見る" }).click();
  await expect(
    page.getByRole("heading", { name: "あなたは応募者です", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await page.getByLabel("デモ入室人数").fill("100");
  await page
    .getByRole("combobox", { name: "グループ分け" })
    .selectOption("count");
  await page
    .getByRole("spinbutton", { name: "グループ数", exact: true })
    .fill("3");
  await page.getByRole("radio", { name: "他の応募者の得点を追加" }).check();
  approveStart(page);
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await expect(group.getByRole("option")).toHaveText(["1", "2", "3"]);
  await expect(controls.getByRole("combobox").first()).toHaveAccessibleName(
    "グループ",
  );
  await applicant.selectOption("34");
  await page.getByRole("button", { name: "企業 A", exact: true }).click();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  for (const number of ["2", "3"]) {
    await group.selectOption(number);
    await expect(applicant.getByRole("option")).toHaveCount(34);
    await expect(applicant).toHaveValue("1");
    await expect(
      page.getByRole("heading", { name: "あなたは応募者 1です" }),
    ).toBeVisible();
    await applicant.selectOption("34");
    const matrix = page.getByRole("table", { name: "応募者別の得点表" });
    const own = await matrix
      .locator("tbody tr")
      .last()
      .getByRole("cell")
      .allTextContents();
    await expect(
      page
        .getByRole("region", { name: "企業別得点と採用枠" })
        .locator("tbody tr td:nth-of-type(2)"),
    ).toHaveText(own);
    await expect(
      page.getByRole("heading", { name: "ラウンド 1 / 3 · Boston" }),
    ).toBeVisible();
  }
  await page.setViewportSize({ width: 320, height: 740 });
  for (const [language, groupLabel, applicantLabel, identity] of [
    ["en", "Group", "Applicant", "You are Applicant 34"],
    ["zh-CN", "组别", "应聘者", "你是应聘者 34"],
    ["ja", "グループ", "応募者", "あなたは応募者 34です"],
  ]) {
    await page.locator('select[name="language"]').selectOption(language);
    const selectors = page.locator(".demo-options select");
    await expect(selectors.first()).toHaveAccessibleName(groupLabel);
    await expect(selectors.last()).toHaveAccessibleName(applicantLabel);
    await expect(selectors.first()).toBeInViewport();
    await expect(selectors.last()).toBeInViewport();
    await expect(
      page.getByRole("heading", { name: identity, exact: true }),
    ).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  await group.selectOption("1");
  await expect(applicant).toHaveValue("34");
  await expect(page.locator(".matching-order")).toHaveText("A");
  await page.getByRole("button", { name: "順位を提出" }).click();
  await group.selectOption("2");
  await expect(applicant).toHaveValue("34");
  await expect(
    page.getByRole("heading", { name: "ラウンド 2 / 3 · DA" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "実験選択に戻る" }).click();
  await page.getByRole("button", { name: "デモを作成" }).click();
  await expect(controls.getByRole("combobox")).toHaveCount(0);
});

test("a live applicant can see ten companies and scroll to later rows", async ({
  page,
}) => {
  await signInTeacher(page.request);
  const created = await page.request.post("/api/matching/rooms", {
    data: {
      title: "Company table",
      password: "room-password",
      grouping: "attendance",
      treatment: "da",
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code;
  await expect(
    await page.request.post(api + "/join", {
      data: { studentId: "Student", nickname: "Classmate", pin: "4321" },
    }),
  ).toBeOK();
  await page.goto("/room/" + code + "?entry=teacher");
  await expect(
    page.getByRole("table", { name: "グループ分けの予定" }).getByRole("cell"),
  ).toHaveText(["1", "150", "149"]);
  await expectHiringLimits(page, [12, 13, 25, 25, 25, 25, 25]);
  await startMatching(page.request, api + "/matching?session=teacher", {
    by: "size",
    value: 15,
    companyCount: 15,
  });
  await expectHiringLimits(page, Array(15).fill(1));
  await page.goto("/room/" + code);
  await checkCompanyTable(page, 15);
  const region = page.getByRole("region", { name: "企業別得点と採用枠" });
  await region.focus();
  await region.press("End");
  await expect
    .poll(() =>
      region.evaluate(
        (el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
      ),
    )
    .toBe(true);
  await expect(
    region.getByRole("rowheader", { name: "O", exact: true }),
  ).toBeInViewport();
});
