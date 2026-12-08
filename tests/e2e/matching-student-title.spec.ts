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
    const robotSetup =
      variant === "robot" && (await control.getAttribute("name")) === "variant";
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNameToFit(control);
      if (robotSetup) {
        const checks = page.locator('input[name="structures"] + span');
        await expect(checks).toHaveCount(3);
        for (const market of await checks.all()) await expectNameToFit(market);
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
      await page.getByRole("button", { name: "Create demo" }).click();
      await page.getByRole("button", { name: "Start experiment" }).click();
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
  await expect(page.getByText("手順 1 / 5", { exact: true })).toBeVisible();
  await next.click();
  await expect(page.getByText("手順 2 / 5", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "前へ", exact: true }).click();
  await expect(page.getByText("手順 1 / 5", { exact: true })).toBeVisible();
  for (let i = 0; i < 4; i++) await next.click();
  const last = page.getByText("手順 5 / 5", { exact: true });
  await expect(last).toBeVisible();
  await page.getByRole("button", { name: "理解度を確認" }).click();
  await expect(last).toHaveCount(0);
}

async function passQuizJa(
  page: Page,
  {
    hasShort = true,
    human = false,
    testWrongFirst = false,
  }: { hasShort?: boolean; human?: boolean; testWrongFirst?: boolean } = {},
) {
  const answers = [1, 2, 0, hasShort ? 1 : 2, human ? 1 : 0];
  for (let i = 0; i < answers.length; i++) {
    await expect(
      page.getByText(`質問 ${i + 1} / 5`, { exact: true }),
    ).toBeVisible();
    const radios = page.locator(`input[name="quiz-${i}"]`);
    if (testWrongFirst && i === 0) {
      await radios.nth((answers[i] + 1) % 3).check();
      await page.getByRole("button", { name: "回答を確認" }).click();
      await expect(page.getByText(/^ヒント：/)).toBeVisible();
    }
    await radios.nth(answers[i]).check();
    await page.getByRole("button", { name: "回答を確認" }).click();
  }
}

async function completePracticeJa(page: Page, count = 3) {
  for (let i = 1; i <= count; i++) {
    await expect(
      page.getByText(`練習 ${i} / ${count}`, { exact: true }),
    ).toBeVisible();
    const radio = page.getByRole("radio", { name: /100%/ });
    if (await radio.count()) {
      await radio.check();
      await page.getByRole("button", { name: "練習を実行" }).click();
    } else {
      await page.getByRole("button", { name: "結果を見る" }).click();
    }
    await expect(page.getByRole("table", { name: "練習の結果" })).toBeVisible();
    await page
      .getByRole("button", {
        name: /^(次の練習へ|本番ラウンドへ|準備完了（本番へ）)$/,
      })
      .click();
  }
}

async function enterDecisionIfIntro(
  page: Page,
  round?: number,
  total?: number,
) {
  const startStage = page.getByRole("button", { name: "この段階を開始" });
  const bar =
    round && total
      ? page.getByRole("progressbar", {
          name: `ラウンド ${round} / ${total}`,
          exact: true,
        })
      : page.getByRole("progressbar");
  await expect(startStage.or(bar)).toBeVisible();
  if (await startStage.isVisible()) {
    await startStage.click();
  }
}

test("classmates submit in live rooms and simulated classmates submit automatically in the solo demo", async ({
  page,
  browser,
  baseURL,
}) => {
  await signInTeacher(page.request);
  const setup = async () => {
    await page.locator('select[name="variant"]').selectOption("robot");
    const mode = page.locator('select[name="companyMode"]');
    await expect(mode).toHaveValue("robot");
    await mode.selectOption("human");
    await page.setViewportSize({ width: 320, height: 860 });
    for (const language of ["en", "zh-CN", "ja"]) {
      await page.locator('select[name="language"]').selectOption(language);
      await expectNameToFit(mode);
    }
    await page.locator('input[name="humanGroupSize"]').fill("2");
    await page.locator('input[name="humanGroupSize"]').blur();
    await expect(page.locator('input[name="listLength"]')).toHaveValue("2");
    await page.locator('select[name="feedbackMode"]').selectOption("both");
    await page.locator('input[name="roundTimeLimitSec"]').fill("0");
    await page.locator('select[name="practiceEnabled"]').selectOption("off");
  };
  const submitCutoff = async (student: Page) => {
    await enterDecisionIfIntro(student);
    await expect(student.getByRole("progressbar")).toBeVisible();
    const cutoff50 = student.getByRole("radio", { name: /50%/ });
    const cutoff100 = student.getByRole("radio", { name: /100%/ });
    if (await cutoff50.count()) {
      await cutoff50.check();
      await student.getByRole("button", { name: "この範囲で提出" }).click();
    } else if (await cutoff100.count()) {
      await cutoff100.check();
      await student.getByRole("button", { name: "この範囲で提出" }).click();
    } else {
      await student.getByRole("button", { name: "確認して進む" }).click();
    }
  };
  const onboardHuman = async (student: Page) => {
    await expectStudentPage(student);
    await expect(student.getByText(/応募者はロボット/)).toBeVisible();
    await finishWalkthrough(student);
    await passQuizJa(student, { hasShort: true, human: true });
  };

  await page.goto("/teacher?experiment=matching");
  await setup();
  await page.locator('input[name="password"]').fill("human-company-room");
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await page.waitForURL("**/room/*");
  const code = new URL(page.url()).pathname.split("/").pop();
  const contexts = await Promise.all(
    [0, 1].map(() => browser.newContext({ baseURL })),
  );
  try {
    const students = await Promise.all(
      contexts.map(async (context, i) => {
        await expect(
          await context.request.post(`/api/rooms/${code}/join`, {
            data: { nickname: `Firm${i + 1}`, pin: "1234" },
          }),
        ).toBeOK();
        const student = await context.newPage();
        await student.goto(`/room/${code}`);
        return student;
      }),
    );
    await page.getByRole("button", { name: "グループ分けして開始" }).click();
    await onboardHuman(students[0]);
    await expect(
      students[0].getByText(/同じグループの準備完了：1 \/ 2 社/),
    ).toBeVisible();
    await onboardHuman(students[1]);
    // Both students simultaneously enter Round 1
    await submitCutoff(students[0]);
    await expect(students[0].getByText(/提出済みです/)).toBeVisible();
    await students[0].reload();
    await expect(students[0].getByText(/提出済みです/)).toBeVisible();
    await submitCutoff(students[1]);
    for (const student of students)
      await expect(
        student.getByRole("table", { name: "採用結果" }),
      ).toBeVisible();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }

  // Solo demo in student-run mode with grouping preview & degeneracy warning
  await page.goto("/matching/demo");
  await setup();
  await page.locator('input[name="humanGroupSize"]').fill("10");
  await page.locator('input[name="listLength"]').fill("5");
  await page.getByRole("button", { name: "デモを作成" }).click();
  const attendance = page.getByRole("spinbutton", { name: "デモ入室人数" });
  await expect(attendance).toHaveValue("1");
  await attendance.fill("0");
  await expect(
    page.getByRole("button", { name: "グループ分けして開始" }),
  ).toBeDisabled();
  await attendance.fill("23");
  const preview = page.getByRole("table", { name: "グループ分けの予定" });
  await expect(preview.getByRole("cell")).toHaveText(["2", "10", "1", "3"]);
  // Smallest group (3) < listLength (5) -> short-list degeneracy warning shown
  await expect(page.getByText(/最小グループ（3人）/)).toBeVisible();
  const grouping = page.locator('select[name="grouping"]');
  await grouping.selectOption("count");
  await page.getByRole("spinbutton", { name: "グループ数" }).fill("3");
  await expect(preview.getByRole("cell")).toHaveText(["2", "8", "1", "7"]);
  for (const lang of ["en", "zh-CN", "ja"]) {
    await page.locator('select[name="language"]').selectOption(lang);
    await expectNameToFit(grouping);
    for (const heading of await page.locator("main table th").all())
      await expectNameToFit(heading);
  }
  await grouping.selectOption("size");
  await attendance.fill("13");
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await expect(page.getByText(/他社は自動で範囲を選び/)).toBeVisible();
  await finishWalkthrough(page);
  await passQuizJa(page, { hasShort: true, human: true });
  await submitCutoff(page);
  for (const round of [1, 2, 3]) {
    await expect(page.getByRole("table", { name: "採用結果" })).toBeVisible();
    await expectRoundProgress(page, round, 3);
    await expect(
      page.getByText("グループ 1 · 企業 1", { exact: true }),
    ).toBeVisible();
    if (round < 3) {
      await page.getByRole("button", { name: "次のラウンド" }).click();
      await enterDecisionIfIntro(page, round + 1, 3);
      await submitCutoff(page);
    }
  }
  await expect(
    page.locator("caption").filter({ hasText: "他社の選択は同じ" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "終了課題へ" }).click();
  await page.getByRole("radio", { name: /選択肢 3/ }).check();
  await page.getByRole("button", { name: "選択して終了" }).click();
  await expect(page.getByRole("heading", { name: "実験終了" })).toBeVisible();
  await expect(page.getByText("最終得点")).toBeVisible();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await page.getByText("参加者の進捗", { exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: /自動/ })).toHaveCount(
    12,
  );
  const csv = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  const rows = decodeURIComponent(csv!.slice(csv!.indexOf(",") + 1))
    .trim()
    .split("\r\n")
    .slice(1);
  expect(rows).toHaveLength(39);
  expect(rows.filter((row) => row.includes('"自動 10"'))).toHaveLength(3);
});

test("the live student page keeps the study name out of every stage and shows full v2 onboarding", async ({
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
  await expect(page.getByRole("heading", { name: "役割と得点" })).toBeVisible();
  await expectStudentPage(page);
  await finishWalkthrough(page);
  await expect(
    page.getByRole("heading", { name: "理解度の確認" }),
  ).toBeVisible();
  await expectStudentPage(page);
  await passQuizJa(page, {
    hasShort: true,
    human: false,
    testWrongFirst: true,
  });
  await completePracticeJa(page, 3);
  await expectStudentPage(page);
  await enterDecisionIfIntro(page);
  await expectRoundProgress(page, 1, 3);
  await expectStudentPage(page);

  const full = page.getByRole("radio", { name: /100%/ });
  const chart = page.getByRole("figure", { name: "順位と得点" });
  if (await full.count()) {
    await expect(chart).toBeVisible();
    await full.check();
    await page.getByRole("button", { name: "この範囲で提出" }).click();
  } else {
    await expect(chart).toHaveCount(0);
    await page.getByRole("button", { name: "確認して進む" }).click();
  }
  await expect(page.getByRole("heading", { name: "採用結果" })).toBeVisible();
  await expectRoundProgress(page, 1, 3);
  await expectStudentPage(page);
  const results = page.getByRole("table", { name: "採用結果" });
  const seenMarkets = new Set<string>();
  async function checkMarket() {
    const name = await page
      .locator("span")
      .filter({
        hasText:
          /^(人数均等・全社応募|応募者\+25%・全社応募|人数均等・応募先2社)$/,
      })
      .first()
      .innerText();
    seenMarkets.add(name);
    const counts = page
      .getByRole("table", { name: "市場の人数" })
      .getByRole("cell");
    await expect(counts.nth(1)).toHaveText(
      name === "応募者+25%・全社応募" ? "13" : "10",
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
    await enterDecisionIfIntro(page, round, 3);
    await expectRoundProgress(page, round, 3);
    await checkMarket();
    if (await full.count()) {
      await full.check();
      await page.getByRole("button", { name: "この範囲で提出" }).click();
    } else {
      await page.getByRole("button", { name: "確認して進む" }).click();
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

test("switching the demo back to the firm restores the student heading and cutoff chart updates at N=1000", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  const firmCount = page.getByRole("combobox", { name: "企業数 N" });
  await expect(firmCount).toHaveValue("50");
  await firmCount.selectOption("1000");
  await page
    .getByRole("spinbutton", { name: "応募者の増加率（%）" })
    .fill("12.5");
  const listLength = page.getByRole("spinbutton", {
    name: "1人あたりの応募先企業数",
  });
  await listLength.fill("3");
  await page.locator('select[name="feedbackMode"]').selectOption("both");
  await page.locator('select[name="practiceEnabled"]').selectOption("off");
  const rounds = page.getByRole("spinbutton", {
    name: "各市場構造のラウンド数",
  });
  await expect(rounds).toHaveValue("1");
  await expect(page.locator("output")).toHaveText("計3ラウンド");
  await rounds.fill("2.5");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await expect(rounds).toBeFocused();
  await rounds.fill("4");
  await expect(page.locator("output")).toHaveText("計12ラウンド");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByRole("button", { name: "実験を開始" }).click();
  await expectStudentPage(page);
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await expect(
    page.getByText(
      /各市場構造4ラウンド（計12ラウンド）.*応募者\+12\.5%・全社応募、人数均等・応募先3社/,
    ),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Kojima–Pathak｜大規模マッチング理論",
  );
  await page.getByRole("button", { name: "学生画面を見る" }).click();
  await expectStudentPage(page);
  await finishWalkthrough(page);
  await passQuizJa(page, { hasShort: true, human: false });
  await enterDecisionIfIntro(page);
  await expectRoundProgress(page, 1, 12);

  // Verify cutoff-linked score chart updates dynamically when selecting 5%
  const cutoff5 = page.getByRole("radio", { name: /^5%/ });
  const canChoose = await cutoff5.count();
  if (canChoose) {
    await cutoff5.check();
    const chart = page.getByRole("figure", { name: "順位と得点" });
    await expect(chart).toBeVisible();
    await expect(page.getByText(/受け入れ：1〜/)).toBeVisible();
    await page.getByRole("button", { name: "この範囲で提出" }).click();
  } else {
    await page.getByRole("button", { name: "確認して進む" }).click();
  }
  const results = page.getByRole("table", { name: "採用結果" });
  const actual = results.getByRole("row", { name: /あなたの選択/ });
  await expect(actual.getByRole("rowheader")).toContainText(
    canChoose ? "5%" : "候補者なし",
  );
  await expectRoundProgress(page, 1, 12);
  await page.getByRole("button", { name: "次のラウンド" }).click();
  await expectRoundProgress(page, 2, 12);
  // Stage history appears from round 2
  await expect(page.getByText(/この段階の履歴（1回/)).toBeVisible();
});

test("classroom room creation supports presets, single-structure selection and round counts", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/teacher?experiment=matching");
  await page.locator('select[name="variant"]').selectOption("robot");
  // Test Human Balanced (30) preset sets 1 structure x 30 rounds = 30 total and 20s timer
  await page.getByRole("button", { name: "全員人間・均等 (30)" }).click();
  await expect(page.locator('select[name="companyMode"]')).toHaveValue("human");
  await expect(page.locator('input[name="roundsPerStructure"]')).toHaveValue(
    "30",
  );
  await expect(page.locator("output")).toHaveText("計30ラウンド");
  await expect(page.locator('input[name="roundTimeLimitSec"]')).toHaveValue(
    "20",
  );

  // Switch back to Robot study (3x20) preset -> 60 rounds total
  await page.getByRole("button", { name: "ロボット研究 (3×20)" }).click();
  await expect(page.locator('select[name="companyMode"]')).toHaveValue("robot");
  await expect(page.locator('input[name="roundsPerStructure"]')).toHaveValue(
    "20",
  );
  await expect(page.locator("output")).toHaveText("計60ラウンド");
  await page.locator('input[name="password"]').fill("room-password");
  await page
    .getByRole("spinbutton", { name: "応募者の増加率（%）" })
    .fill("20");
  await page
    .getByRole("spinbutton", { name: "1人あたりの応募先企業数" })
    .fill("4");
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await expect(
    page.getByText(
      /各市場構造20ラウンド（計60ラウンド）.*応募者\+20%・全社応募、人数均等・応募先4社/,
    ),
  ).toBeVisible();
});
