import { expect, test, type Page } from "@playwright/test";
import {
  INFORMATION_LEVELS,
  type InformationLevel,
} from "../../src/experiments/matching/information";
import {
  designFor,
  PRACTICE_PRIORITY,
  prioritiesFor,
} from "../../src/experiments/matching/design";
import { signInTeacher } from "./helpers/teacher-login";

const priorityTitle = "企業の優先順位（応募者番号）";
const preferencesTitle = "応募者の得点順（企業）";

test("the full-information demo settles with the priorities shown before submission", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.getByRole("button", { name: "デモを作成" }).click();
  const applicant = page.getByRole("combobox", { name: "応募者", exact: true });
  await expect(page.getByLabel("デモ入室人数")).toBeVisible();
  await expect(applicant).toHaveCount(0);
  await page.getByRole("button", { name: "応募者画面を見る" }).click();
  await expect(applicant).toHaveCount(0);
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await page
    .getByRole("combobox", { name: "グループ分け" })
    .selectOption("count");
  await page
    .getByRole("spinbutton", { name: "グループ数", exact: true })
    .fill("2");
  const start = page.getByRole("button", { name: "グループ分けして開始" });
  await expect(start).toBeDisabled();
  await expect(page.getByRole("status")).toContainText(
    "各グループに学生が1人以上",
  );
  await page.getByLabel("デモ入室人数").fill("200");
  await page
    .getByRole("spinbutton", { name: "グループ数", exact: true })
    .fill("1");
  await page.getByRole("spinbutton", { name: "企業数", exact: true }).fill("7");
  await page.getByRole("radio", { name: "完全情報" }).check();
  await start.click();
  await expect(applicant.getByRole("option")).toHaveCount(200);
  const priorityTable = page.getByRole("table", { name: priorityTitle });
  const firstCompany = priorityTable.locator("tbody td:first-of-type");
  await expect(firstCompany).toHaveCount(200);
  const order = await firstCompany.allTextContents();
  const references = [
    page.getByRole("region", { name: "企業別得点と採用枠" }),
    page.getByRole("region", { name: priorityTitle }),
    page.getByRole("region", { name: preferencesTitle }),
  ];
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "順位を提出" }) });
  for (const width of [1280, 768, 320]) {
    await page.setViewportSize({ width, height: 740 });
    const decision = (await form.boundingBox())!;
    for (const region of references) {
      const box = (await region.boundingBox())!;
      if (width >= 768)
        expect(box.x + box.width).toBeLessThanOrEqual(decision.x);
      else expect(box.y + box.height).toBeLessThanOrEqual(decision.y);
    }
  }
  await page.setViewportSize({ width: 1280, height: 740 });
  await applicant.selectOption("200");
  await expect(firstCompany).toHaveText(order);
  await page.getByRole("button", { name: "企業 A", exact: true }).click();
  await page.getByRole("button", { name: "順位を提出" }).click();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  const href = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  const [header, first] = decodeURIComponent(href!.split(",")[1])
    .trim()
    .split("\r\n")
    .map((row) => row.slice(1, -1).split('","'));
  expect(first[header.indexOf("priority_A")]).toBe(order.join(">"));
  expect(first[header.indexOf("information_level")]).toBe("full");
});

async function checkApplicant(
  page: Page,
  level: InformationLevel,
  size: number,
  lottery: number[] = [],
) {
  const design = designFor(size === 3 ? "practice" : "formal", 3, size);
  const table = page.getByRole("region", { name: "企業別得点と採用枠" });
  await expect(table).toBeVisible();
  const id = Number(
    (
      await page.getByRole("heading", { name: /^応募者 \d+$/ }).innerText()
    ).split(" ")[1],
  );
  await expect(table.getByRole("columnheader")).toHaveCount(
    level === "zero" ? 3 : 4,
  );
  for (const [i, company] of design.companies.entries()) {
    const expected = [
      company.id,
      String(design.payoffs[id - 1][i]),
      String(company.capacity),
    ];
    const preferred =
      size === 3 ? [PRACTICE_PRIORITY[i][0]] : company.priorityGroup;
    if (level === "low")
      expected.push(preferred.includes(id) ? "はい" : "いいえ");
    if (level === "partial" || level === "full")
      expected.push(
        preferred.length === 1
          ? String(preferred[0])
          : preferred[0] + "–" + preferred.at(-1),
      );
    await expect(table.locator("tbody tr").nth(i).locator("th, td")).toHaveText(
      expected,
    );
  }
  const priorities = page.getByRole("table", { name: priorityTitle });
  const preferences = page.getByRole("table", { name: preferencesTitle });
  if (level !== "full") {
    await expect(priorities).toHaveCount(0);
    await expect(preferences).toHaveCount(0);
    return;
  }
  await expect(priorities).toBeVisible();
  await expect(preferences).toBeVisible();
  await expect(priorities.getByRole("columnheader")).toHaveText([
    "順位",
    ...design.companies.map((c) => c.id),
  ]);
  await expect(preferences.getByRole("columnheader")).toHaveText([
    "応募者",
    ...design.companies.map((_, i) => i + 1 + "位"),
  ]);
  const orders = prioritiesFor(design, lottery);
  for (const [i, truth] of design.truth.entries()) {
    await expect(
      priorities.locator("tbody tr").nth(i).locator("th,td"),
    ).toHaveText([String(i + 1), ...orders.map((order) => String(order[i]))]);
    await expect(
      preferences.locator("tbody tr").nth(i).locator("th,td"),
    ).toHaveText([String(i + 1), ...truth]);
  }
}

for (const level of INFORMATION_LEVELS) {
  test(`demo practice discloses ${level} information`, async ({ page }) => {
    await signInTeacher(page.request);
    await page.goto("/matching/demo");
    await page.getByRole("button", { name: "デモを作成" }).click();
    const table = page.getByRole("table", { name: "情報公開の範囲" });
    await expect(table.getByRole("radio")).toHaveCount(4);
    await expect(table.getByRole("radio", { name: "部分情報" })).toBeChecked();
    const choice = table.locator(`input[value="${level}"]`);
    const scope = table
      .getByRole("row")
      .filter({ has: page.locator(`input[value="${level}"]`) })
      .getByRole("cell");
    await expect(choice).toHaveAccessibleDescription(await scope.innerText());
    await scope.click();
    await expect(choice).toBeChecked();
    await page.getByRole("button", { name: "グループ分けして開始" }).click();
    await page
      .getByRole("combobox", { name: "応募者", exact: true })
      .selectOption("2");
    await checkApplicant(page, level, 3);
    await page.getByRole("button", { name: "企業 A", exact: true }).click();
    await page.getByRole("button", { name: "順位を提出" }).click();
    await expect(page.locator(".matching-order")).toHaveText("A");
    const outcomes = page.getByRole("table", {
      name: "アルゴリズム別の採用結果",
    });
    await expect(outcomes.getByRole("rowheader")).toHaveText([
      "Boston",
      "DA",
      "TTC",
    ]);
  });

  test(`live room applies ${level} information at start`, async ({ page }) => {
    const size = level === "partial" ? 200 : 6;
    await signInTeacher(page.request);
    const created = await page.request.post("/api/matching/rooms", {
      data: {
        title: "Information",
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
        data: { nickname: "Student", pin: "1234" },
      }),
    ).toBeOK();
    await page.goto("/room/" + code + "?entry=teacher");
    const setting = page.getByRole("group", { name: "情報公開の範囲" });
    await expect(
      setting.getByRole("radio", { name: "部分情報" }),
    ).toBeChecked();
    await page
      .getByRole("spinbutton", { name: "企業数", exact: true })
      .fill("3");
    await page.getByLabel("1グループの応募者数").fill(String(size));
    const choice = setting.locator(`input[value="${level}"]`);
    await choice.check();
    const settingsCard = page
      .locator("section.matching-card")
      .filter({ has: setting });
    await expect(settingsCard.getByRole("button")).toHaveText(
      "グループ分けして開始",
    );
    await expect(settingsCard.getByRole("link")).toHaveCount(0);
    await page.getByRole("button", { name: "グループ分けして開始" }).click();
    await expect(setting).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "進行状況" })).toBeVisible();
    const state = await (
      await page.request.get(api + "/matching?session=student")
    ).json();
    expect(state.informationLevel).toBe(level);
    expect(state).not.toHaveProperty("mechanism");
    if (level === "full") expect(state.publishedLottery).toHaveLength(6);
    else expect(state).not.toHaveProperty("publishedLottery");
    for (const c of state.companies) {
      expect(Object.keys(c).sort()).toEqual(
        [
          "id",
          "points",
          "capacity",
          ...(level === "zero"
            ? []
            : level === "low"
              ? ["preferred"]
              : ["priorityIds"]),
        ].sort(),
      );
    }
    await page.goto("/room/" + code);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkApplicant(page, level, size, state.publishedLottery);
    await page.getByRole("button", { name: "企業 A", exact: true }).click();
    await page.getByRole("button", { name: "順位を提出" }).click();
    await expect(page.locator(".matching-order")).toHaveText("A");
    const outcomes = page.getByRole("table", {
      name: "アルゴリズム別の採用結果",
    });
    await expect(outcomes.getByRole("rowheader")).toHaveText([
      "Boston",
      "DA",
      "TTC",
    ]);
    const result = (
      await (await page.request.get(api + "/matching?session=student")).json()
    ).result;
    expect(result).not.toHaveProperty("points");
    for (const [i, m] of ["boston", "da", "ttc"].entries()) {
      const { company, points } = result.outcomes[m];
      await expect(
        outcomes.locator("tbody tr").nth(i).getByRole("cell"),
      ).toHaveText([company ?? "未採用", String(points)]);
    }
    const teacher = await (
      await page.request.get(api + "/matching?session=teacher")
    ).json();
    if (level === "full")
      expect(teacher.markets[0].result.lottery).toEqual(state.publishedLottery);
    const csv = await (
      await page.request.get(api + "/matching/export?session=teacher")
    ).text();
    const [header, ...rows] = csv
      .trim()
      .split("\r\n")
      .map((row) => row.slice(1, -1).split('","'));
    expect(header).not.toContain("points");
    const own = rows.find(
      (row) => row[header.indexOf("applicant")] === String(state.applicant),
    )!;
    for (const m of ["boston", "da", "ttc"]) {
      expect(own[header.indexOf(m + "_company")]).toBe(
        result.outcomes[m].company ?? "",
      );
      expect(own[header.indexOf(m + "_points")]).toBe(
        String(result.outcomes[m].points),
      );
    }
    expect(rows.map((r) => r[header.indexOf("information_level")])).toEqual(
      Array(size).fill(level),
    );
  });
}
