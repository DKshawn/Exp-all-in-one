import {
  assignParticipantPlan,
  buildRoundPlan,
} from "@/experiments/matching/robot/bank";
import { robotBank } from "@/experiments/matching/server/robot-bank";
import { parseCsv } from "../helpers/parse-csv";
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

async function expectStudentPage(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matching");
  await expect(page.locator("main")).not.toContainText(/Kojima|Chen–Sönmez/);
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

async function finishWalkthroughJa(page: Page) {
  await expect(page.getByText("1 / 4", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "次へ", exact: true }).click();
  await expect(page.getByText("2 / 4", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "次へ", exact: true }).click();
  await expect(page.getByText("3 / 4", { exact: true })).toBeVisible();
  // Verify interactive 4x4 example shows 35 / 90 / 0
  await expect(page.getByText("結果：P3が確定 → 35点")).toBeVisible();
  await page.getByRole("button", { name: "P3を断る", exact: true }).click();
  await expect(page.getByText("結果：P1が確定 → 90点")).toBeVisible();
  await page.getByRole("button", { name: "2人とも断る", exact: true }).click();
  await expect(page.getByText("結果：誰も確定せず → 0点")).toBeVisible();
  await page.getByRole("button", { name: "次へ", exact: true }).click();
  await expect(page.getByText("4 / 4", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "確認テスト（9問）へ進む" }).click();
}

async function passQuizP1Ja(page: Page, period1Format: "T" | "L") {
  // Correct answers for Q1..Q9: Q1=0, Q2=1, Q3=1, Q4=1, Q5=[35,90,0], Q6=0, Q7=1, Q8=1, Q9=(T:0, L:1)
  const choiceAnswers: Record<number, number> = {
    1: 0,
    2: 1,
    3: 1,
    4: 1,
    6: 0,
    7: 1,
    8: 1,
    9: period1Format === "T" ? 0 : 1,
  };
  for (let q = 1; q <= 9; q++) {
    await expect(page.getByText(`問 ${q} / 9`, { exact: true })).toBeVisible();
    if (q === 5) {
      const inputs = page.locator('input[inputmode="numeric"]');
      await expect(inputs).toHaveCount(3);
      await inputs.nth(0).fill("35");
      await inputs.nth(1).fill("90");
      await inputs.nth(2).fill("0");
      await page.getByRole("button", { name: "回答を確認する" }).click();
    } else {
      const radios = page.locator(`input[name="quiz-${q}"]`);
      if (q === 1) {
        // Test wrong answer feedback once
        await radios.nth(2).check();
        await page.getByRole("button", { name: "回答を確認する" }).click();
        await expect(page.locator("main").getByRole("alert")).toContainText(
          "もう一度確認",
        );
      }
      await radios.nth(choiceAnswers[q]).check();
      await page.getByRole("button", { name: "回答を確認する" }).click();
    }
  }
}

async function passQuizP2Ja(page: Page, period2Format: "T" | "L") {
  const answers = [period2Format === "T" ? 0 : 1, 0];
  for (let i = 0; i < 2; i++) {
    await expect(
      page.getByText(`問 ${i + 1} / 2`, { exact: true }),
    ).toBeVisible();
    await page
      .locator(`input[name="quiz-${10 + i}"]`)
      .nth(answers[i])
      .check();
    await page.getByRole("button", { name: "回答を確認する" }).click();
  }
}

async function completeLineRoundJa(page: Page, cutIndex = 5, extraCuts = 0) {
  const confirm = page.getByRole("button", { name: "この内容で確定する" });
  // Must have NO initial value (confirm disabled before clicking a line)
  await expect(confirm).toBeDisabled();
  const slots = page.locator("button[aria-pressed]");
  await slots.nth(cutIndex).click();
  if (extraCuts) {
    await slots.nth(cutIndex).evaluate((button, count) => {
      for (let i = 0; i < count; i++) (button as HTMLButtonElement).click();
    }, extraCuts);
  }
  await expect(confirm).toBeEnabled();
  await confirm.click();
}

async function completeListRoundJa(
  page: Page,
  totalCards: number,
  extraMoves = 0,
) {
  const confirm = page.getByRole("button", { name: "この内容で確定する" });
  await expect(confirm).toBeDisabled();
  const acceptBtns = page.getByRole("button", { name: "順位へ", exact: true });
  const declineBtns = page.getByRole("button", { name: "断る", exact: true });
  const acceptCount = Math.min(6, totalCards - 2);
  for (let i = 0; i < acceptCount; i++) {
    await acceptBtns.first().click();
  }
  for (let i = acceptCount; i < totalCards; i++) {
    await declineBtns.first().click();
  }
  if (extraMoves) {
    // Alternate the top two cards, allowing React to render each new ranking.
    await page
      .getByRole("button", { name: "下へ" })
      .first()
      .evaluate(async (button, count) => {
        const panel = button.closest("section")!;
        for (let i = 0; i < count; i++) {
          panel
            .querySelector<HTMLButtonElement>(
              'button[aria-label="下へ"]:enabled',
            )!
            .click();
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }, extraMoves);
  }
  await expect(confirm).toBeEnabled();
  await confirm.click();
}

test("full 12/9 live room flow covers 4x4 walkthrough, 9+2 quiz with Q5 numeric inputs, T/L/LS formats, 11-bar chart, and payment", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const room = await request.post("/api/matching/rooms", {
    data: {
      title: "Kojima Dec 9 E2E",
      variant: "robot",
      password: "room-password",
      schedule: "quick",
      context: "job",
      formatOrder: "T_first",
      baseYenPerPoint: 20,
      softPromptSec: 10,
      quizEnabled: true,
      practiceEnabled: true,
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

  // Keep one participant unfinished so the teacher can close the room explicitly.
  await expect(
    await request.post(api + "/join", {
      data: { nickname: "Peer", pin: "1234" },
    }),
  ).toBeOK();
  await page.goto(`/room/${code}`);
  await expect(page.getByText(/実験が始まるまで/)).toBeVisible();
  const guestDemo = await page.request.get("/matching/demo");
  expect(new URL(guestDemo.url()).pathname).toBe("/teacher/login");
  const marketIds = Object.keys(robotBank.markets);
  expect(marketIds).toHaveLength(280);
  const privateMarketId = new RegExp(marketIds.join("|"));
  const teacherDemo = await request.get("/matching/demo");
  await expect(teacherDemo).toBeOK();
  expect(privateMarketId.test(await teacherDemo.text())).toBe(true);
  expect((await guestDemo.text()).match(privateMarketId)?.[0]).toBeUndefined();
  const scripts = await page
    .locator("script[src]")
    .evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLScriptElement).src),
    );
  expect(scripts.length).toBeGreaterThan(0);
  const publicPayloads = await Promise.all(
    [page.url(), ...scripts].map(async (url) => {
      const payload = await page.request.get(url);
      await expect(payload).toBeOK();
      return payload.text();
    }),
  );
  for (const payload of publicPayloads)
    expect(payload.match(privateMarketId)?.[0]).toBeUndefined();
  await expectStudentPage(page);

  await expect(
    await request.post(api + "/matching?session=teacher", {
      data: { action: "start" },
    }),
  ).toBeOK();

  await expect(
    page.getByRole("heading", { name: "1. 市場と役割" }),
  ).toBeVisible();
  await expectStudentPage(page);
  await finishWalkthroughJa(page);
  await passQuizP1Ja(page, "T");

  // Period 1 practice (8 cards, Line format)
  await expect(
    page.getByRole("heading", { name: "第1期 練習ラウンド" }),
  ).toBeVisible();
  await completeLineRoundJa(page, 5, 255);
  await expect(
    page.getByRole("heading", { name: "練習ラウンドの結果" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "本番へ進む" }).click();

  // Period 1: 3 blocks x 1 round (T format)
  for (let r = 1; r <= 3; r++) {
    await page.getByRole("button", { name: "このブロックを始める" }).click();
    await expect(page.getByRole("progressbar")).toBeVisible();
    const prompt = page
      .getByRole("status")
      .filter({ hasText: "決定してください" });
    if (r === 1) {
      await expect(prompt).toBeVisible({ timeout: 17_000 });
      await page.reload();
      await expect(prompt).toBeVisible({ timeout: 6_000 });
    } else {
      await expect(prompt).toHaveCount(0);
    }
    if (r === 1) {
      const state = await page.request.get(api + "/matching?session=student");
      await expect(state).toBeOK();
      const response = await state.json();
      expect(privateMarketId.test(JSON.stringify(response))).toBe(false);
      const participant = response.participant;
      expect(participant.stage).toBe("decision");
      expect(participant.result).toBeNull();
      expect(participant.decision.candidates).toHaveLength(10);
      expect(Object.keys(participant.decision.candidates[0]).sort()).toEqual([
        "id",
        "value",
      ]);
      expect(
        JSON.stringify(participant).match(
          /"(bankId|seed|cfPayoffs|cfMatchedIds|paidRound|marketId)"/,
        )?.[0],
      ).toBeUndefined();
    }
    const submitted = page.waitForRequest(
      (req) =>
        req.method() === "POST" &&
        req.url().includes("/matching") &&
        req.postDataJSON()?.event?.type === "submit_decision",
    );
    await completeLineRoundJa(page, 5, r === 1 ? 255 : 0);
    const { event } = (await submitted).postDataJSON();
    expect(event.moveCount).toBe(r === 1 ? 256 : 1);
    expect(event.actionLog).toHaveLength(r === 1 ? 250 : 1);
    if (r === 1) expect(event.rtMs).toBeGreaterThanOrEqual(10_000);
    else expect(event.rtMs).toBeLessThan(10_000);
    await expect(
      page.getByRole("heading", { name: `ラウンド ${r} の結果` }),
    ).toBeVisible();
    // 11-bar counterfactual chart always shown, aligned top-to-bottom with decision screen (0 included at top, 10 at bottom)
    const bars = page.getByRole("listitem");
    await expect(bars).toHaveCount(11);
    await expect(bars.nth(5)).toHaveAttribute("aria-current", "true");
    await expect(bars.first()).toContainText("全員断る（0人）");
    await expect(bars.last()).toContainText("全員入れる（10人）");
    await page.getByRole("button", { name: "次へ進む" }).click();
  }

  // Period 2 switch -> 2-question quiz -> practice (8 cards, List format)
  await expect(
    page.getByRole("heading", { name: "第2期：入力方式の切り替え" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "第2期の確認テスト（2問）へ" })
    .click();
  await passQuizP2Ja(page, "L");

  await expect(
    page.getByRole("heading", { name: "第2期 練習ラウンド" }),
  ).toBeVisible();
  await completeListRoundJa(page, 8);
  await expect(
    page.getByRole("heading", { name: "練習ラウンドの結果" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "本番へ進む" }).click();

  // Period 2: 4 rounds (small_1x has 1 L + 1 LS = 2 rounds, large_1x = 1, small_3x = 1)
  for (let r = 4; r <= 7; r++) {
    const startBlock = page.getByRole("button", {
      name: "このブロックを始める",
    });
    const confirmBtn = page.getByRole("button", { name: "この内容で確定する" });
    await expect(startBlock.or(confirmBtn)).toBeVisible();
    if (await startBlock.isVisible()) {
      await startBlock.click();
    }
    const submitted = page.waitForRequest(
      (req) =>
        req.method() === "POST" &&
        req.url().includes("/matching") &&
        req.postDataJSON()?.event?.type === "submit_decision",
    );
    await completeListRoundJa(page, 10, r <= 5 ? 251 : 0);
    const { event } = (await submitted).postDataJSON();
    expect(event.moveCount).toBe(r <= 5 ? 261 : 10);
    expect(event.actionLog).toHaveLength(r <= 5 ? 250 : 10);
    await expect(
      page.getByRole("heading", { name: `ラウンド ${r} の結果` }),
    ).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(11);
    if (r === 7) {
      await expect(
        await request.post(api + "/matching?session=teacher", {
          data: { action: "finish" },
        }),
      ).toBeOK();
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "ラウンド 7 の結果" }),
      ).toBeVisible();
    }
    await page
      .getByRole("button", { name: r === 7 ? "支払い結果を見る" : "次へ進む" })
      .click();
  }

  // Finish / Payment screen
  await expect(
    page.getByRole("heading", { name: "実験完了・成績報酬" }),
  ).toBeVisible();
  await expect(page.getByText("10 / 11")).toBeVisible();
  await expectStudentPage(page);
});

test("L0426 shows 71 actual points alongside the zero-point reference for a tied cutoff choice", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const created = await request.post("/api/matching/rooms", {
    data: {
      title: "Tie at the cutoff",
      password: "test-room",
      variant: "robot",
      schedule: "full",
      formatOrder: "L_first",
      quizEnabled: false,
      practiceEnabled: false,
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code;
  const seat = Array.from({ length: 120 }, (_, i) => i).find(
    (i) =>
      buildRoundPlan(robotBank, {
        ...assignParticipantPlan(i, "L_first"),
        schedule: "full",
      })[0].marketId === "L0426",
  );
  expect(seat).toBeDefined();
  for (let i = 0; i <= seat!; i++) {
    const client = i === seat ? page.request : request;
    const nickname = "Tie" + i;
    await expect(
      await client.post(api + "/join", { data: { nickname, pin: "1234" } }),
    ).toBeOK();
  }
  await expect(
    await request.post(api + "/matching?session=teacher", {
      data: { action: "start" },
    }),
  ).toBeOK();
  await page.goto("/room/" + code);
  for (let i = 1; i < 4; i++)
    await page.getByRole("button", { name: "次へ", exact: true }).click();
  await page.getByRole("button", { name: "本番へ進む" }).click();
  await page.getByRole("button", { name: "このブロックを始める" }).click();
  // Round 1 is L0426 (n=2000, tied 71-pt candidates J and H). Include G, E, F, H (skipping tied J).
  for (const [id, pts] of [
    ["G", "95 点"],
    ["E", "89 点"],
    ["F", "88 点"],
    ["H", "71 点"],
  ] as const) {
    const card = page
      .locator('[draggable="true"]')
      .filter({ has: page.getByText(id, { exact: true }) });
    await expect(card).toContainText(pts);
    await card.getByRole("button", { name: "順位へ" }).click();
  }
  for (let i = 0; i < 6; i++)
    await page
      .getByRole("button", { name: "断る", exact: true })
      .first()
      .click();
  await page.getByRole("button", { name: "この内容で確定する" }).click();
  const actual = page
    .getByText("今回の提出（実際）", { exact: true })
    .locator("..");
  await expect(actual).toContainText("71点");
  await expect(
    page.getByRole("listitem").nth(4).getByText("0点", { exact: true }),
  ).toBeVisible();
  await expect(page.locator('[role="listitem"][aria-current]')).toHaveCount(0);
});

test("classroom setup presets and solo demo support neutral wording, multi-peer CSV, and single-line fit", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/teacher?experiment=matching");
  await page.locator('select[name="variant"]').selectOption("robot");

  // Verify presets update fields cleanly
  await page.getByRole("button", { name: "短縮（20回）" }).click();
  await expect(page.locator('select[name="schedule"]')).toHaveValue("short");
  await page.getByRole("button", { name: "中立語版" }).click();
  await expect(page.locator('select[name="context"]')).toHaveValue("neutral");
  await expect(page.locator('select[name="schedule"]')).toHaveValue("full");
  await page.locator('input[name="password"]').fill("room-password");
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await page.waitForURL("**/room/*");
  await expect(page.getByText("中立語")).toBeVisible();

  // Solo demo with 3 participants, neutral wording, skipping quiz/practice for rapid verification
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  await page.locator('select[name="context"]').selectOption("neutral");
  await page.locator('select[name="quizEnabled"]').selectOption("off");
  await page.locator('select[name="practiceEnabled"]').selectOption("off");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByRole("spinbutton", { name: "デモ入室人数" }).fill("3");
  await page.getByRole("button", { name: "実験を開始" }).click();
  await expect(page.getByText(/受け手と応募者/)).toBeVisible();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await expect(page.getByRole("row").filter({ hasText: /自動/ })).toHaveCount(
    2,
  );
  const csvHref = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  expect(csvHref).toContain("kojima-list-effort-v3");
});

test("Kojima demo shows the reminder per round and submits more than 250 operations", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  await page.locator('select[name="formatOrder"]').selectOption("T_first");
  await page.locator('select[name="quizEnabled"]').selectOption("off");
  await page.locator('select[name="practiceEnabled"]').selectOption("off");
  await page.locator('input[name="softPromptSec"]').fill("10");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByRole("button", { name: "実験を開始" }).click();
  for (let slide = 1; slide < 4; slide++) {
    await page.getByRole("button", { name: "次へ", exact: true }).click();
  }
  await page.getByRole("button", { name: "本番へ進む" }).click();
  const open = page.getByRole("button", { name: "このブロックを始める" });
  await open.click();
  const reminder = page
    .getByRole("status")
    .filter({ hasText: "決定してください" });
  await expect(reminder).toBeVisible({ timeout: 17_000 });
  await completeLineRoundJa(page, 5, 255);
  await expect(
    page.getByRole("heading", { name: "ラウンド 1 の結果" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "次へ進む" }).click();
  await open.click();
  await expect(reminder).toHaveCount(0);
  await completeLineRoundJa(page);
  await expect(
    page.getByRole("heading", { name: "ラウンド 2 の結果" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "次へ進む" }).click();
  await open.click();
  await completeLineRoundJa(page);
  await page.getByRole("button", { name: "次へ進む" }).click();
  await page.getByRole("button", { name: "第2期の本番へ進む" }).click();
  for (let round = 4; round <= 7; round++) {
    const confirm = page.getByRole("button", { name: "この内容で確定する" });
    await expect(open.or(confirm)).toBeVisible();
    if (await open.isVisible()) await open.click();
    await completeListRoundJa(page, 10);
    if (round < 7) await page.getByRole("button", { name: "次へ進む" }).click();
  }
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  const href = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  const [headers, ...rows] = parseCsv(
    decodeURIComponent(href!.slice(href!.indexOf(",") + 1)),
  );
  const selected = rows.filter(
    (row) => row[headers.indexOf("selected_for_payment")] === "1",
  );
  expect(selected).toHaveLength(1);
  const yen = Number(selected[0][headers.indexOf("paid_yen")]);
  expect(yen).toBe(
    Number(selected[0][headers.indexOf("payoff")]) *
      Number(selected[0][headers.indexOf("yen_per_point")]),
  );
  expect(Number.isFinite(yen)).toBe(true);
  await page.getByRole("button", { name: "学生画面を見る" }).click();
  await page.getByRole("button", { name: "支払い結果を見る" }).click();
  await expect(
    page.getByRole("heading", { name: "実験完了・成績報酬" }),
  ).toBeVisible();
  await expect(
    page.getByText(yen.toLocaleString() + " 円", { exact: true }),
  ).toBeVisible();
});
