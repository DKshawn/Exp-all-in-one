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
    const roundsSetup =
      variant === "robot" && (await control.getAttribute("name")) === "variant";
    if (roundsSetup) {
      const descriptions = {
        ja: /^均等、\s*応募者が10%多い.*応募先は5社/,
        "zh-CN": /^均等、\s*应聘者多 10%.*每人限报 5 家/,
        en: /^Balanced,\s*10% more applicants.*5 firms per applicant/,
      };
      await expect(
        page.locator('input[name="roundsPerStructure"]'),
      ).toHaveAccessibleDescription(descriptions[language]);
    }
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNameToFit(control);
      if (roundsSetup) {
        const names = page.locator('[id$="-structures"] > span');
        await expect(names).toHaveCount(3);
        for (const market of await names.all()) await expectNameToFit(market);
      }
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
    await expect(heading).toHaveText("実験選択");
    await selector.selectOption(variant);
    await expect(page.locator('select[name="treatment"]')).toHaveCount(0);
    await checkNames(page, selector, variant, true);
    await page.locator('input[name="password"]').fill("matching-review");
    await page
      .getByRole("button", { name: "Create room", exact: true })
      .click();
    await page.waitForURL("**/room/*");
    await expect(page.locator(".demo-panel")).toHaveCount(0);
    if (variant === "chen")
      await expect(
        page.getByRole("heading", { name: "Experiment settings" }),
      ).toBeVisible();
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
    await expect(heading).toHaveText("Experiment selection");
    await expect(page.locator(".demo-panel")).toHaveCount(0);
    await checkNames(page, selector, variant, true);
    const panel = page.getByRole("region", { name: "Demo controls" });
    if (variant === "robot") {
      await page.getByRole("button", { name: "Start demo" }).click();
      await expectStudentPage(page);
      await expect(panel).toBeVisible();
      await panel.getByRole("button", { name: "View teacher" }).click();
    } else {
      await page.getByRole("button", { name: "Create demo" }).click();
      await expect(
        page.getByRole("heading", { name: "Experiment settings" }),
      ).toBeVisible();
    }
    await checkNames(page, heading, variant);
    await page.setViewportSize({ width: 320, height: 900 });
    for (const [language, panelName, name, back] of [
      ["ja", "デモ操作", "学生画面を見る", "実験選択に戻る"],
      ["zh-CN", "演示调试面板", "查看学生页面", "返回实验选择"],
      [
        "en",
        "Demo controls",
        "View student screen",
        "Back to experiment selection",
      ],
    ]) {
      await page.locator('select[name="language"]').selectOption(language);
      const localPanel = page.getByRole("region", { name: panelName });
      await expect(localPanel).toHaveCSS("border-top-style", "solid");
      for (const label of [name, back]) {
        const button = localPanel.getByRole("button", {
          name: label,
          exact: true,
        });
        await expect(button).toBeVisible();
        await expectNameToFit(button);
      }
    }
    await panel.getByRole("button", { name: "View student screen" }).click();
    await expectStudentPage(page);
    await panel
      .getByRole("button", { name: "Back to experiment selection" })
      .click();
    await expect(heading).toHaveText("Experiment selection");
    await expect(selector).toHaveValue(variant);
    await expect(panel).toHaveCount(0);
  });
}

async function expectStudentPage(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matching");
  await expect(page.locator("main")).not.toContainText(/Kojima|Chen–Sönmez/);
}

async function expectRoundProgress(page: Page, round: number, total: number) {
  const bar = page.getByRole("progressbar", {
    name: `ラウンド ${round} / ${total}`,
    exact: true,
  });
  await expect(bar).toBeVisible();
  await expect(bar).toHaveJSProperty("position", round / total);
}

async function finishWalkthrough(page: Page) {
  const next = page.getByRole("button", { name: "次へ", exact: true });
  const first = page.getByText("手順1（全3ステップ）", { exact: true });
  const second = page.getByText("手順2（全3ステップ）", { exact: true });
  await expect(first).toBeVisible();
  await next.click();
  await expect(second).toBeVisible();
  await page.getByRole("button", { name: "前へ", exact: true }).click();
  await expect(first).toBeVisible();
  await next.click();
  await next.click();
  const last = page.getByText("手順3（全3ステップ）", { exact: true });
  await expect(last).toBeVisible();
  await page.getByRole("button", { name: "理解度を確認" }).click();
  await expect(last).toHaveCount(0);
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
      marketParameters: { surplusPercent: 25, listLength: 2 },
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
  await finishWalkthrough(page);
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
  await expectRoundProgress(page, 1, 3);
  await expectStudentPage(page);
  const full = page.getByRole("radio", { name: /100%/ });
  const chart = page.getByRole("figure", { name: "順位と得点" });
  if (await full.count()) {
    const { participant } = await (
      await page.request.get(api + "/matching?session=student")
    ).json();
    const count = Math.min(8, participant.L);
    await expect(chart.getByRole("term")).toHaveCount(count);
    for (let i = 0; i < count; i++) {
      const rank =
        1 + Math.round((i * (participant.L - 1)) / Math.max(1, count - 1));
      const points = Number(
        ((100 * (participant.L - rank + 1)) / participant.L).toFixed(2),
      );
      await expect(chart.getByRole("term").nth(i)).toHaveText(`${rank}位`);
      await expect(chart.getByRole("definition").nth(i)).toHaveText(
        `${points}点`,
      );
    }
    await expect(chart.getByRole("spinbutton")).toHaveCount(0);
    await full.check();
    await page.getByRole("button", { name: "この範囲で提出" }).click();
  } else {
    await expect(chart).toHaveCount(0);
    await page.getByRole("button", { name: "結果を見る" }).click();
  }
  await expect(page.getByRole("heading", { name: "採用結果" })).toBeVisible();
  await expectRoundProgress(page, 1, 3);
  await expectStudentPage(page);
  const results = page.getByRole("table", { name: "採用結果" });
  const seenMarkets = new Set<string>();
  async function checkMarket() {
    const name = await page
      .locator("label[for] + span")
      .filter({ hasText: /^(均等|応募者が25%多い|応募先は2社)$/ })
      .innerText();
    seenMarkets.add(name);
    const counts = page
      .getByRole("table", { name: "市場の人数" })
      .getByRole("cell");
    await expect(counts.nth(1)).toHaveText(
      name === "応募者が25%多い" ? "13" : "10",
    );
  }
  await checkMarket();
  await expect(
    results.getByRole("rowheader", { name: /あなたの選択/ }),
  ).toBeVisible();
  await expect(
    results.getByRole("rowheader", { name: /比較用の仮定/ }),
  ).toHaveCount(0);
  for (const round of [2, 3]) {
    await page.getByRole("button", { name: "次のラウンド" }).click();
    await expectRoundProgress(page, round, 3);
    await checkMarket();
    if (await full.count()) {
      await full.check();
      await page.getByRole("button", { name: "この範囲で提出" }).click();
    } else {
      await page.getByRole("button", { name: "結果を見る" }).click();
    }
    await expect(page.getByRole("heading", { name: "採用結果" })).toBeVisible();
    await expectRoundProgress(page, round, 3);
  }
  expect(seenMarkets.size).toBe(3);
  await page.getByRole("button", { name: "終了課題へ" }).click();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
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
  const firmCount = page.getByRole("combobox", { name: "企業数 N" });
  await expect(firmCount).toHaveValue("50");
  await firmCount.selectOption({ label: "4規模に無作為割付" });
  await page
    .getByRole("spinbutton", { name: "応募者の増加率（%）" })
    .fill("12.5");
  const listLength = page.getByRole("spinbutton", {
    name: "1人あたりの応募先企業数",
  });
  await listLength.fill("11");
  await page.getByRole("button", { name: "デモを開始" }).click();
  await expect(listLength).toBeFocused();
  await listLength.fill("3");
  await page.locator('select[name="feedback"]').selectOption("both");
  const rounds = page.getByRole("spinbutton", {
    name: "各市場構造のラウンド数",
  });
  await expect(rounds).toHaveValue("1");
  await expect(page.locator("output")).toHaveText("計3ラウンド");
  await rounds.fill("2.5");
  await page.getByRole("button", { name: "デモを開始" }).click();
  await expect(rounds).toBeFocused();
  await rounds.fill("4");
  await expect(page.locator("output")).toHaveText("計12ラウンド");
  await page.getByRole("button", { name: "デモを開始" }).click();
  await expectStudentPage(page);
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await expect(
    page.getByText(
      /各市場構造4ラウンド（計12ラウンド）.*応募者が12\.5%多い、応募先は3社/,
    ),
  ).toBeVisible();
  await page.getByText("参加者の進捗", { exact: true }).click();
  const assignedSize = await page
    .getByRole("row", { name: /Demo/ })
    .getByRole("cell")
    .nth(1)
    .innerText();
  expect(["10", "50", "200", "1000"]).toContain(assignedSize);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Kojima–Pathak｜大規模マッチング理論",
  );
  await page.getByRole("button", { name: "学生画面を見る" }).click();
  await expectStudentPage(page);
  await finishWalkthrough(page);
  await page.getByRole("radio", { name: "2 人 · 0 点" }).check();
  await page.getByRole("button", { name: "回答を確認" }).click();
  await page.getByRole("radio", { name: /100%/ }).check();
  await page.getByRole("button", { name: "実験を始める" }).click();
  const cutoff = page.getByRole("radio", { name: /^25%/ });
  await expectRoundProgress(page, 1, 12);
  const marketSize = page
    .getByRole("table", { name: "市場の人数" })
    .getByRole("cell")
    .first();
  await expect(marketSize).toHaveText(assignedSize);
  const canChoose = await cutoff.count();
  if (canChoose) {
    await cutoff.check();
    await page.getByRole("button", { name: "この範囲で提出" }).click();
  } else {
    await page.getByRole("button", { name: "結果を見る" }).click();
  }
  const results = page.getByRole("table", { name: "採用結果" });
  const actual = results.getByRole("row", { name: /あなたの選択/ });
  const comparison = results.getByRole("row", { name: /比較用の仮定/ });
  await expect(actual.getByRole("rowheader")).toContainText(
    canChoose ? "25%" : "候補者なし",
  );
  await expect(actual.getByRole("cell").last()).toContainText("合計に加算");
  await expect(comparison.getByRole("rowheader")).toContainText("100%");
  await expect(comparison.getByRole("cell").last()).toContainText("加算なし");
  await expect(marketSize).toHaveText(assignedSize);
  await expectRoundProgress(page, 1, 12);
  await page.getByRole("button", { name: "次のラウンド" }).click();
  await expectRoundProgress(page, 2, 12);
});

test("classroom room creation applies the same round count to each market structure", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/teacher?experiment=matching");
  await page.locator('select[name="variant"]').selectOption("robot");
  const rounds = page.getByRole("spinbutton", {
    name: "各市場構造のラウンド数",
  });
  await expect(rounds).toHaveValue("1");
  await page.locator('input[name="password"]').fill("room-password");
  await page
    .getByRole("spinbutton", { name: "応募者の増加率（%）" })
    .fill("20");
  await page
    .getByRole("spinbutton", { name: "1人あたりの応募先企業数" })
    .fill("4");
  await rounds.fill("0");
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await expect(rounds).toBeFocused();
  await rounds.fill("20");
  await expect(page.locator("output")).toHaveText("計60ラウンド");
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await expect(
    page.getByText(
      /各市場構造20ラウンド（計60ラウンド）.*応募者が20%多い、応募先は4社/,
    ),
  ).toBeVisible();
});
