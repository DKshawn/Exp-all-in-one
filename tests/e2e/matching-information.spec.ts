import { expect, test, type Page } from "@playwright/test";
import {
  INFORMATION_LEVELS,
  formatApplicantNumbers,
  type InformationLevel,
} from "../../src/experiments/matching/information";
import {
  designFor,
  assignRoles,
  type Design,
  prioritiesFor,
} from "../../src/experiments/matching/design";
import { signInTeacher } from "./helpers/teacher-login";

const matrixTitle = "応募者別の得点表";

async function demoDesign(page: Page, size: number, companies: number) {
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  const href = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  const [header, ...rows] = decodeURIComponent(href!.split(",")[1])
    .trim()
    .split("\r\n")
    .map((row) => row.slice(1, -1).split('","'));
  const roles = rows
    .filter((row) => row[header.indexOf("market")] === "1")
    .map((row) => Number(row[header.indexOf("role_id")]));
  expect(roles.toSorted((a, b) => a - b)).toEqual(
    Array.from({ length: size }, (_, i) => i + 1),
  );
  await page.getByRole("button", { name: "応募者画面を見る" }).click();
  return assignRoles(
    designFor(size === 3 ? "practice" : "formal", companies, size),
    roles,
  );
}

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
  const matrix = page.getByRole("table", { name: matrixTitle });
  const matrixRegion = page.getByRole("region", { name: matrixTitle });
  const payoffCard = page
    .locator("section.matching-card")
    .filter({ has: matrix });
  const cardOverflow = () =>
    payoffCard.evaluate((el) => el.scrollHeight - el.clientHeight);
  const firstCompany = matrix.locator("tbody td:first-of-type");
  await expect(firstCompany).toHaveCount(200);
  const displayed = await firstCompany.allTextContents();
  const design = await demoDesign(page, 200, 7);
  expect(displayed).toEqual(design.payoffs.map((row) => String(row[0])));
  const draw = page.getByRole("region", { name: "共通抽選順" });
  await expect(draw).toBeVisible();
  const lottery = (await draw.innerText()).split(" > ").map(Number);
  const [order] = prioritiesFor(design, lottery);
  await expect(firstCompany.locator("strong")).toHaveCount(
    design.companies[0].capacity,
  );
  const references = [
    page.getByRole("region", { name: "企業別得点と採用枠" }),
    matrixRegion,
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
    const reachedBottom = await matrixRegion.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return (
        el.scrollTop > 0 &&
        el.scrollHeight - el.clientHeight - el.scrollTop <= 1
      );
    });
    expect(reachedBottom).toBe(true);
    await expect(draw).toBeVisible();
    const fits = await draw.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return (
        el.scrollHeight - el.clientHeight - el.scrollTop <= 1 &&
        el.scrollWidth <= el.clientWidth
      );
    });
    expect(fits).toBe(true);
    expect(await cardOverflow()).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1280, height: 740 });
  await applicant.selectOption("200");
  await expect(firstCompany).toHaveText(displayed);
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
  design: Design,
  lottery: number[] = [],
) {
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
    const preferred = company.priorityGroup;
    if (level === "low")
      expected.push(preferred.includes(id) ? "はい" : "いいえ");
    if (level === "partial" || level === "full")
      expected.push(formatApplicantNumbers(preferred));
    await expect(table.locator("tbody tr").nth(i).locator("th, td")).toHaveText(
      expected,
    );
  }
  const matrix = page.getByRole("table", { name: matrixTitle });
  const draw = page.getByRole("region", { name: "共通抽選順" });
  if (level !== "full") {
    await expect(matrix).toHaveCount(0);
    await expect(draw).toHaveCount(0);
    return;
  }
  await expect(
    matrix.getByRole("columnheader", { name: "応募者", exact: true }),
  ).toHaveCount(1);
  for (const company of design.companies) {
    await expect(
      matrix.getByRole("columnheader", { name: company.id, exact: true }),
    ).toHaveAccessibleDescription("企業");
  }
  await expect(matrix.getByRole("rowheader")).toHaveText(
    design.payoffs.map((_, i) => String(i + 1)),
  );
  const plainCell = matrix.locator("td:not(:has(strong))").first();
  const plainBackground = await plainCell.evaluate(
    (cell) => getComputedStyle(cell).backgroundColor,
  );
  await expect(matrix.locator("td:has(strong)").first()).not.toHaveCSS(
    "background-color",
    plainBackground,
  );
  for (const [row, values] of design.payoffs.entries()) {
    const cells = matrix.locator("tbody tr").nth(row).getByRole("cell");
    await expect(cells).toHaveText(values.map(String));
    for (const [col, company] of design.companies.entries()) {
      const preferred = company.priorityGroup;
      const cell = cells.nth(col);
      const isPriority = preferred.includes(row + 1);
      await expect(cell.locator("strong")).toHaveCount(isPriority ? 1 : 0);
      if (isPriority)
        await expect(cell).toHaveAccessibleName(`${values[col]}点（優先）`);
    }
  }
  if (design.practicePriority) {
    await expect(draw).toHaveCount(0);
    const order = page.locator("details").filter({ hasText: "企業の優先順位" });
    await order.locator("summary").click();
    await expect(order.locator("p")).toHaveText(
      design.companies.map(
        (c, i) => c.id + "　" + design.practicePriority![i].join(" › "),
      ),
    );
  } else {
    await expect(draw).toBeVisible();
    await expect(draw).toHaveText(lottery.join(" > "));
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
    await checkApplicant(page, level, await demoDesign(page, 3, 3));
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
    const size = level === "partial" ? 200 : 8;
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
    if (level === "full") expect(state.publishedLottery).toHaveLength(size);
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
    expect(state).not.toHaveProperty("roleOrder");
    expect(state).not.toHaveProperty("role_order");
    if (level !== "full") expect(state).not.toHaveProperty("fullInformation");
    const allocation = await (
      await page.request.get(api + "/matching?session=teacher")
    ).json();
    const design = assignRoles(
      designFor("formal", 3, size),
      allocation.markets[0].roleOrder,
    );
    if (level === "full") {
      const poll = await page.waitForResponse((response) =>
        response.url().includes("knownPayoffTable="),
      );
      expect(await poll.json()).not.toHaveProperty("fullInformation");
    }
    await checkApplicant(page, level, design, state.publishedLottery);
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
