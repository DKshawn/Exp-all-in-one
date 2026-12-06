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
  await expect(limits.getByRole("rowheader")).toHaveText("定員（人）");
  await expect(limits.getByRole("cell")).toHaveText(capacities.map(String));
}

async function checkCompanyTable(page: Page, count: number) {
  const table = page.getByRole("region", { name: "企業別得点と採用枠" });
  const panel = page.locator("section").filter({ has: table });
  await expect(panel.getByRole("heading")).toHaveCount(1);
  await expect(panel.getByRole("heading")).toHaveText(/^応募者 \d+$/);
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
  await expect(region.getByRole("cell")).toHaveCount(150);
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
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await checkCompanyTable(page, 10);
  await page.getByRole("button", { name: "企業 J", exact: true }).click();
  await page.getByRole("button", { name: "順位を提出" }).click();
  await expect(page.getByRole("button", { name: "順位を提出" })).toHaveCount(0);
  await expect(page.locator(".matching-order")).toHaveText("J");
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await expectHiringLimits(page, capacities);
});

test("one settled group shows all three comparisons while another group is waiting", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByLabel("デモ入室人数").fill("5");
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  const groups = page.getByRole("table", { name: "グループ別の進捗と結果" });
  await expect(groups.getByRole("rowheader")).toHaveText(["1", "2"]);
  await expect(
    groups.getByRole("columnheader", { name: "アルゴリズム" }),
  ).toHaveCount(0);
  await expect(page.getByText(/全グループ共通のアルゴリズム/)).toHaveCount(0);
  await expect(
    page.getByText("完了グループ全体の学生の正直申告率 · 100% (2 / 2)"),
  ).toBeVisible();
  await expect(groups.locator("tbody tr").last()).toContainText("100% (2 / 2)");
  await expect(groups.locator("tbody tr").first()).toContainText("提出待ち");
  const algorithms = page.getByRole("table", { name: "アルゴリズム別の結果" });
  await expect(
    algorithms.getByRole("columnheader", { name: /正直/ }),
  ).toHaveCount(0);
  await expect(algorithms.getByRole("rowheader")).toHaveText([
    "Boston",
    "DA",
    "TTC",
  ]);
  const daMean = await algorithms
    .locator("tbody tr")
    .nth(1)
    .getByRole("cell")
    .first()
    .innerText();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await groups
    .getByRole("button", { name: "グループ 2 の個別の採用結果を表示" })
    .click();
  const dialog = page.getByRole("dialog", { name: "グループ 2" });
  const individual = dialog.getByRole("table", { name: "個別の採用結果" });
  await expect(individual.getByRole("rowheader")).toHaveText([
    "1",
    "2",
    "3 · ロボット",
  ]);
  await expect(
    individual
      .locator("tbody tr")
      .filter({
        has: page.getByRole("cell", { name: "A › B › C", exact: true }),
      })
      .getByRole("cell"),
  ).toHaveText(["A › B › C", "C", "10", "B", "20", "A", "30"]);
  const studentPoints = await individual
    .locator("tbody tr:nth-child(-n+2) td:nth-of-type(5)")
    .allTextContents();
  expect(daMean).toBe(
    ((Number(studentPoints[0]) + Number(studentPoints[1])) / 2).toFixed(1),
  );
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "実験を終了" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "終了する" })
    .click();
  await expect(groups.locator("tbody tr").first()).toContainText("未確定");
  await expect(groups.getByRole("button")).toHaveCount(1);
  await expect(
    algorithms.locator("tbody tr").nth(1).getByRole("cell").last(),
  ).toHaveText("1 / 1");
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
  await page.getByLabel("デモ入室人数").fill("100");
  await page
    .getByRole("combobox", { name: "グループ分け" })
    .selectOption("count");
  await page
    .getByRole("spinbutton", { name: "グループ数", exact: true })
    .fill("3");
  await page.getByRole("radio", { name: "完全情報" }).check();
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await expect(group.getByRole("option")).toHaveText(["1", "2", "3"]);
  await expect(controls.getByRole("combobox").first()).toHaveAccessibleName(
    "グループ",
  );
  await applicant.selectOption("34");
  await page.getByRole("button", { name: "企業 A", exact: true }).click();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  const csv = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  const [header, ...rows] = decodeURIComponent(csv!.split(",")[1])
    .trim()
    .split("\r\n")
    .map((line) => line.slice(1, -1).split('","'));
  const seats = rows.map((row) =>
    Object.fromEntries(header.map((key, i) => [key, row[i]])),
  );
  const matrix = page.getByRole("table", { name: "応募者別の得点表" });
  for (const number of ["2", "3"]) {
    await group.selectOption(number);
    await expect(applicant.getByRole("option")).toHaveCount(34);
    await expect(applicant).toHaveValue("1");
    await applicant.selectOption("34");
    const members = seats.filter((seat) => seat.market === number);
    const seat = members[33];
    await expect(matrix.locator("tbody td:first-of-type")).toHaveText(
      members.map((s) => s.points_A),
    );
    const companyInfo = page.getByRole("region", {
      name: "企業別得点と採用枠",
    });
    await expect(companyInfo.locator("tbody tr td:first-of-type")).toHaveText(
      ["A", "B", "C"].map((c) => seat["points_" + c]),
    );
    const draw = page.locator("details").filter({ hasText: "共通抽選順" });
    if (!(await draw.locator("p").isVisible()))
      await draw.locator("summary").click();
    await expect(draw.locator("p")).toHaveText(
      members[0].lottery.split(">").join(", "),
    );
    const outcomes = page.getByRole("table", {
      name: "アルゴリズム別の採用結果",
    });
    for (const [i, m] of ["boston", "da", "ttc"].entries()) {
      await expect(
        outcomes.locator("tbody tr").nth(i).getByRole("cell"),
      ).toHaveText([seat[m + "_company"] || "未採用", seat[m + "_points"]]);
    }
  }
  await page.setViewportSize({ width: 320, height: 740 });
  for (const [language, groupLabel, applicantLabel] of [
    ["en", "Group", "Applicant"],
    ["zh-CN", "组别", "应聘者"],
    ["ja", "グループ", "応募者"],
  ]) {
    await page.locator('select[name="language"]').selectOption(language);
    const selectors = page.locator(".demo-options select");
    await expect(selectors.first()).toHaveAccessibleName(groupLabel);
    await expect(selectors.last()).toHaveAccessibleName(applicantLabel);
    await expect(selectors.first()).toBeInViewport();
    await expect(selectors.last()).toBeInViewport();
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
    page.getByRole("table", { name: "アルゴリズム別の採用結果" }),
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
      data: { nickname: "Student", pin: "4321" },
    }),
  ).toBeOK();
  await page.goto("/room/" + code + "?entry=teacher");
  await expect(
    page.getByRole("table", { name: "グループ分けの予定" }).getByRole("cell"),
  ).toHaveText(["1", "150", "149"]);
  await expectHiringLimits(page, [12, 13, 25, 25, 25, 25, 25]);
  await expect(
    await page.request.post(api + "/matching?session=teacher", {
      data: {
        action: "start",
        grouping: { by: "size", value: 15, companyCount: 15 },
      },
    }),
  ).toBeOK();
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
