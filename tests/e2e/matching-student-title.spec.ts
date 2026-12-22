import { seniorQuiz } from "../../src/experiments/pgg/server/paired-content";
import {
  assignParticipantPlan,
  buildRoundPlan,
  getScheduleCounts,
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

async function expectActionOnRight(button: Locator) {
  await expect(button).toBeVisible();
  const gap = await button.evaluate((el) => {
    const card = el.closest("section")!;
    const style = getComputedStyle(card);
    const rightEdge =
      card.getBoundingClientRect().right -
      parseFloat(style.paddingRight) -
      parseFloat(style.borderRightWidth);
    return Math.abs(rightEdge - el.getBoundingClientRect().right);
  });
  expect(gap).toBeLessThanOrEqual(1);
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

async function enterActivity(page: Page, title: string) {
  const heading = page.getByRole("heading", { name: title, exact: true });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveCSS("text-align", "center");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "この内容で確定する" }),
  ).toHaveCount(0);
  const next = page.getByRole("button", { name: "次へ", exact: true });
  await expectActionOnRight(next);
  const box = await heading.boundingBox();
  const progress = await page.getByRole("progressbar").boundingBox();
  const button = await next.boundingBox();
  expect(box!.width).toBeLessThan(progress!.width);
  expect(
    Math.abs(box!.x + box!.width / 2 - (progress!.x + progress!.width / 2)),
  ).toBeLessThanOrEqual(1);
  expect(button!.y).toBeGreaterThan(box!.y + box!.height);
  expect(
    Math.abs(button!.x + button!.width - (box!.x + box!.width)),
  ).toBeLessThanOrEqual(1);
  await next.click();
}

async function followGuide(page: Page, titles: string[]) {
  const dialog = page.getByRole("dialog");
  for (const [index, title] of titles.entries()) {
    await expect(dialog).toHaveAccessibleName(title);
    await expect(
      dialog.getByText(`${index + 1} / ${titles.length}`),
    ).toBeVisible();
    await dialog
      .getByRole("button", {
        name: index === titles.length - 1 ? "完了" : "次へ",
        exact: true,
      })
      .click();
  }
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "画面ガイド" })).toBeFocused();
}

async function passQuizP1Ja(
  page: Page,
  completedPractice: number,
  checkAllHints = false,
) {
  const answers = [0, 1, 1, 0, 0, 1];
  await expectActionOnRight(
    page.getByRole("button", { name: "回答を確認する" }),
  );
  const counts = [3, 2, 3, 2, 3, 2];
  const hints = [
    "そのままあなたの得点",
    "もう一度応募することはできません",
    "枠は1人分",
    "空いていても必ず断ります",
    "全員が受け入れ対象",
    "第1希望から順に応募",
  ];
  for (const [i, correct] of answers.entries()) {
    await expect(
      page.getByText(`問 ${i + 1} / 6`, { exact: true }),
    ).toBeVisible();
    const choices = page.getByRole("radio");
    await expect(choices).toHaveCount(counts[i]);
    if (i === 0 || checkAllHints) {
      await choices.nth((correct + 1) % counts[i]).check();
      await page.getByRole("button", { name: "回答を確認する" }).click();
      await expect(page.locator("main").getByRole("alert")).toContainText(
        hints[i],
      );
      await expect(page.getByRole("progressbar")).toHaveAttribute(
        "value",
        String(completedPractice + i),
      );
    }
    await choices.nth(correct).check();
    await page.getByRole("button", { name: "回答を確認する" }).click();
  }
}

async function expectCompletionScreen(page: Page, demo = false) {
  await expect(
    page.getByRole("heading", {
      name: demo ? "デモが終了しました" : "実験が終了しました",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("実験にご参加いただき、ありがとうございました。"),
  ).toBeVisible();
  const notice = page.getByText(
    "この画面のまま、担当教員の案内をお待ちください。",
    { exact: true },
  );
  await expect(notice).toBeVisible();
  await expect(notice).toHaveCSS("font-weight", "700");
}

async function passQuizP2Ja(page: Page, context: "job" | "neutral") {
  await expect(page.getByText("問 1 / 1", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("group", { name: /1位：E（評価点76）、2位：B（評価点90）/ }),
  ).toBeVisible();
  const choices = page.getByRole("radio");
  await expect(choices).toHaveCount(2);
  const submit = page.getByRole("button", { name: "回答を確認する" });
  const job = context === "job";
  await page
    .getByRole("radio", {
      name: job ? "Bを採用して90点を得る。" : "Bと組になり90点を得る。",
    })
    .check();
  await submit.click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    job
      ? "あなたが設定した順位が最終的な採用基準になります。"
      : "あなたが設定した順位で、最終的に誰と組になるかが決まります。",
  );
  await page
    .getByRole("radio", {
      name: job ? "Eを採用して76点を得る。" : "Eと組になり76点を得る。",
    })
    .check();
  await submit.click();
}

async function completeLineRoundJa(page: Page, cutIndex = 5, extraCuts = 0) {
  const confirm = page.getByRole("button", { name: "この内容で確定する" });
  await expectActionOnRight(confirm);
  await expect(page.getByText("線引き方式", { exact: true })).toBeVisible();
  // Must have NO initial value (confirm disabled before clicking a line)
  await expect(confirm).toBeDisabled();
  const slots = page.locator("button[aria-pressed]");
  await expect(slots.first()).toHaveText("▲ 全員を断る");
  await expect(slots.nth(1)).toHaveText("ここに線を引く");
  await expect(slots.last()).toHaveText("▼ 全員を順位に入れる");
  await slots.nth(cutIndex).click();
  await expect(slots.nth(cutIndex)).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("status").filter({ hasText: /人を順位に入れ/ }),
  ).toHaveCount(0);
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
  await expectActionOnRight(confirm);
  await expect(confirm).toBeDisabled();
  await expect(page.getByText(/^(リスト作成方式|整列済みリスト)$/)).toHaveCount(
    0,
  );
  const instructions = page.getByRole("paragraph").filter({
    has: page.getByText("リスト方式", { exact: true }),
  });
  await expect(instructions.locator("span:first-child")).toHaveText(
    "リスト方式",
  );
  await expect(instructions).toHaveText(
    "リスト方式 受入可能な応募者を、受入可能欄に1位から順番にいれてください。受け入れできない応募者については、お断り欄にいれてください。",
  );
  for (const name of ["応募者の候補", "受入可能欄", "お断り欄"]) {
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  }
  await expect(
    page.getByText("基準点を置く位置を決定してください。"),
  ).toHaveCount(0);
  const acceptBtns = page.getByRole("button", { name: "受入可", exact: true });
  const declineBtns = page.getByRole("button", { name: "断る", exact: true });
  const acceptCount = Math.min(6, totalCards - 2);
  for (let i = 0; i < acceptCount; i++) {
    await acceptBtns.first().click();
  }
  await expect(
    page.getByText(/受入可能欄:.*お断り欄:.*未振り分け:/),
  ).toHaveCount(0);
  await expect(confirm).toBeDisabled();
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
  await expectActionOnRight(confirm);
  await confirm.click();
}

test("full 12/9 live room flow introduces the 6+1 quiz and covers T/L/LS formats, unmatched feedback, and payment", async ({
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
      data: { studentId: "Student", nickname: "Classmate", pin: "4321" },
    }),
  ).toBeOK();

  // Keep one participant unfinished so the teacher can close the room explicitly.
  await expect(
    await request.post(api + "/join", {
      data: { studentId: "Peer", nickname: "Classmate", pin: "1234" },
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

  await enterActivity(page, "次は第1期の練習です");
  const progress = page.getByRole("progressbar", { name: "実験全体の進捗" });
  await expect(progress).toHaveAttribute("max", "16");
  await expect(progress).toHaveAttribute("value", "0");
  await expectStudentPage(page);

  // Period 1 practice (8 cards, Line format)
  const market = page.getByRole("region", { name: "市場情報" });
  const whoListed = page.getByRole("complementary", {
    name: "自社をリストに入れた人",
  });
  await expect(whoListed.getByText("8人全員")).toBeVisible();
  await expect(market.getByRole("term")).toHaveText([
    "企業数",
    "応募者数",
    "就職希望リストの上限",
  ]);
  await expect(market.getByRole("definition")).toHaveText([
    "8社",
    "8人",
    "8社",
  ]);
  await expect(market.getByText(/円$/)).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "第1期 練習ラウンド" }),
  ).toBeVisible();
  await completeLineRoundJa(page, 4, 255);
  await expect(
    page.getByRole("heading", { name: "練習ラウンドの結果" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "あなたは65～74点の間に基準点を設置し、結果、74点の応募者を採用できました。",
      { exact: true },
    ),
  ).toBeVisible();
  const enterQuiz = page.getByRole("button", { name: "確認テストへ進む" });
  await expectActionOnRight(enterQuiz);
  await enterQuiz.click();
  await enterActivity(page, "次は第1期の確認テストです");
  await expect(progress).toHaveAttribute("value", "1");
  await passQuizP1Ja(page, 1);

  // Period 1: 3 blocks x 1 round (T format)
  const plan = buildRoundPlan(robotBank, {
    ...assignParticipantPlan(0, "T_first"),
    schedule: "quick",
  });
  for (let r = 1; r <= 3; r++) {
    const { n, k } = robotBank.markets[plan[r - 1].marketId];
    await expect(whoListed.locator("strong")).toHaveText(
      n === 10 ? "10人全員" : "10人",
    );
    await expect(market.getByRole("definition")).toHaveText([
      `${n}社`,
      `${n}人`,
      `${k}社`,
    ]);
    await expect(market.locator("dd strong")).toHaveText([
      String(n),
      String(n),
      String(k),
    ]);
    await expect(
      page.getByRole("button", { name: "次へ", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText(/^企業 (10|2000)・応募者/)).toHaveCount(0);
    await expect(page.getByText(/^志望リスト 10$/)).toHaveCount(0);
    await expect(
      page.getByText(
        "あなたの会社を就職希望リストに入れている応募者（候補）は、次の10人です。あなたの会社は、候補がちょうど10人になる企業の中から選ばれています。",
        { exact: true },
      ),
    ).toHaveCount(plan[r - 1].marketType === "large_1x" ? 1 : 0);
    await expect(market.getByText("線引き方式")).toHaveCount(0);
    await expect(
      page.getByRole("paragraph").filter({
        has: page.getByText("線引き方式", { exact: true }),
      }),
    ).toHaveText("線引き方式 採用の基準点をどこに置くか選んでください。");
    await expect(progress).toHaveAttribute("value", String(6 + r));
    await expect(page.getByText(/ブロック内|第\d期 · ブロック/)).toHaveCount(0);
    const prompt = page
      .getByRole("status")
      .filter({ hasText: "基準点を置く位置を決定してください。" });
    if (r === 1) {
      await expect(prompt).toBeVisible({ timeout: 17_000 });
      await page.reload();
      await expect(prompt).toBeVisible({ timeout: 6_000 });
      await expect(progress).toHaveAttribute("value", "7");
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
    await completeLineRoundJa(page, r === 1 ? 0 : 5, r === 1 ? 255 : 0);
    const { event } = (await submitted).postDataJSON();
    expect(event.moveCount).toBe(r === 1 ? 256 : 1);
    expect(event.actionLog).toHaveLength(r === 1 ? 250 : 1);
    if (r === 1) expect(event.rtMs).toBeGreaterThanOrEqual(10_000);
    else expect(event.rtMs).toBeLessThan(10_000);
    await expect(
      page.getByRole("heading", { name: `ラウンド ${r} の結果` }),
    ).toBeVisible();
    await expect(page.getByText(/^1点＝\d+円$/)).toHaveCount(0);
    await expect(page.getByRole("listitem")).toHaveCount(0);
    if (r === 1) {
      const all = robotBank.markets[plan[0].marketId].cfPayoffs[0];
      await expect(page.getByRole("definition")).toHaveText("0点");
      await expectActionOnRight(page.getByRole("button", { name: "次へ進む" }));
      const chart = page.getByRole("figure", {
        name: "別の人数を断った場合の得点",
      });
      await expect(chart.getByRole("button")).toHaveCount(11);
      await expect(chart.getByRole("button").first()).toHaveAttribute(
        "aria-label",
        `全員を受け入れる（0人断る） ${all}点`,
      );
      await expect(chart.locator('[aria-current="true"]')).toHaveAttribute(
        "aria-label",
        "今回の選択: 全員を断る（10人断る） 0点",
      );
      await expect(chart.getByTestId("step-chart-readout")).toHaveText(
        "今回の選択：全員を断る（10人断る） · 0点",
      );
      const selected = chart.getByRole("button", { name: /^今回の選択:/ });
      const zeroMark = selected.locator("line");
      expect(await zeroMark.getAttribute("y1")).toBe(
        await zeroMark.getAttribute("y2"),
      );
      const callout = chart.getByText("今回 0点", { exact: true });
      await callout.scrollIntoViewIfNeeded();
      const box = await callout.boundingBox();
      await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await expect(selected).toHaveAttribute("aria-pressed", "true");
      await selected.press("Escape");
      await expect(selected).toHaveAttribute("aria-pressed", "false");
      await chart.getByRole("button").first().click();
      await expect(chart.getByTestId("step-chart-readout")).toHaveText(
        `全員を受け入れる（0人断る） · ${all}点`,
      );
      await expect(
        page.getByText("あなたは全員を断り、結果、誰も採用できませんでした。", {
          exact: true,
        }),
      ).toBeVisible();
    }
    await page.getByRole("button", { name: "次へ進む" }).click();
  }

  // Period 2 starts with list practice before the single ranking question.
  await expect(
    page.getByRole("heading", { name: "第2期：入力方式の切り替え" }),
  ).toBeVisible();
  await expect(page.getByText("次は第2期の練習です。")).toBeVisible();
  await page.getByRole("button", { name: "ガイド付きで練習" }).click();
  await followGuide(page, [
    "市場情報",
    "候補の範囲",
    "カードの振り分け",
    "順位の確認",
    "回答の確定",
  ]);
  await expect(progress).toHaveAttribute("value", "10");
  await expect(market.getByRole("definition")).toHaveText([
    "8社",
    "8人",
    "8社",
  ]);
  await expect(
    page.getByRole("heading", { name: "第2期 練習ラウンド" }),
  ).toBeVisible();
  await completeListRoundJa(page, 8);
  await expect(
    page.getByRole("heading", { name: "練習ラウンドの結果" }),
  ).toBeVisible();
  await enterQuiz.click();
  await expect(
    page.getByRole("heading", { name: "次は第2期の確認テストです" }),
  ).toBeVisible();
  await page.reload();
  await enterActivity(page, "次は第2期の確認テストです");
  await expect(progress).toHaveAttribute("value", "11");
  await passQuizP2Ja(page, "job");

  // Period 2: 4 rounds (small_1x has 1 L + 1 LS = 2 rounds, large_1x = 1, small_3x = 1)
  for (let r = 4; r <= 7; r++) {
    await expect(
      page.getByRole("button", { name: "この内容で確定する" }),
    ).toBeVisible();
    await expect(progress).toHaveAttribute("value", String(8 + r));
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
    await expect(page.getByRole("listitem")).toHaveCount(0);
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
    await page.getByRole("button", { name: "次へ進む" }).click();
  }

  const csv = await request.get(api + "/matching/export?session=teacher");
  await expect(csv).toBeOK();
  const [columns, ...records] = parseCsv(await csv.text());
  const paid = records.filter(
    (row) => row[columns.indexOf("selected_for_payment")] === "1",
  );
  expect(paid).toHaveLength(1);
  const payout = paid[0][columns.indexOf("paid_yen")];
  expect(payout).toMatch(/^\d+$/);
  const dashboard = await request.get(api + "/matching?session=teacher");
  await expect(dashboard).toBeOK();
  expect((await dashboard.json()).progress).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ paidYen: Number(payout) }),
    ]),
  );
  await expectCompletionScreen(page);
  await expect(page.getByText("この実験の報酬")).toHaveCount(0);
  await expect(page.getByText("そのラウンドの得点")).toHaveCount(0);
  const finished = await page.request.get(api + "/matching?session=student");
  await expect(finished).toBeOK();
  expect((await finished.json()).participant).not.toHaveProperty("summary");
  await page.reload();
  await expectCompletionScreen(page);
  await page.screenshot({
    path: test.info().outputPath("formal.png"),
    fullPage: true,
    style: "nextjs-portal{display:none!important}",
  });
  await expectStudentPage(page);
});

test("Kojima introduces practice in a classroom and demo when only practice is enabled", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const created = await request.post("/api/matching/rooms", {
    data: {
      title: "Practice entry",
      variant: "robot",
      password: "room-password",
      schedule: "quick",
      quizEnabled: false,
      practiceEnabled: true,
      formatOrder: "T_first",
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = `/api/rooms/${code}`;
  await expect(
    await page.request.post(api + "/join", {
      data: { studentId: "Trial", nickname: "Classmate", pin: "4321" },
    }),
  ).toBeOK();
  await page.goto(`/room/${code}`);
  await expect(page.getByText(/実験が始まるまで/)).toBeVisible();
  await expect(
    await request.post(api + "/matching?session=teacher", {
      data: { action: "start" },
    }),
  ).toBeOK();
  const practice = page.getByRole("heading", { name: "第1期 練習ラウンド" });
  await expect(
    page.getByRole("heading", { name: "次は第1期の練習です" }),
  ).toBeVisible();
  await page.reload();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole("button", { name: "ガイド付きで練習" }).click();
  const guide = page.getByRole("dialog");
  await guide.getByRole("button", { name: "次へ" }).click();
  await guide.getByRole("button", { name: "前へ" }).click();
  await followGuide(page, [
    "市場情報",
    "候補の範囲",
    "線の引き方",
    "回答の確定",
  ]);
  await expect(
    page.getByRole("button", { name: "この内容で確定する" }),
  ).toBeDisabled();
  await expect(practice).toBeVisible();
  await page.reload();
  await expect(practice).toBeVisible();
  const practiceSizeBadge = page.getByText("企業 8・応募者 8人（練習用）", {
    exact: true,
  });
  await expect(practiceSizeBadge).toHaveCount(0);
  await completeLineRoundJa(page, 0);
  await expect(
    page.getByRole("heading", { name: "練習ラウンドの結果" }),
  ).toBeVisible();

  const feedback = page.getByRole("figure", {
    name: "別の人数を断った場合の得点",
  });
  await expect(feedback.getByRole("button")).toHaveCount(9);
  await expect(feedback.getByRole("button").first()).toHaveAttribute(
    "aria-label",
    "全員を受け入れる（0人断る） 40点",
  );
  await expect(feedback).toBeVisible();
  await page.getByRole("button", { name: "画面ガイド" }).click();
  await followGuide(page, ["今回の得点", "別の選択との比較"]);
  await expect(page.getByRole("listitem")).toHaveCount(0);

  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  await page.locator('select[name="quizEnabled"]').selectOption("off");
  await page.locator('select[name="practiceEnabled"]').selectOption("on");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByRole("button", { name: "実験を開始" }).click();
  await checkCutoffPractice(page);
});

async function checkCutoffPractice(page: Page, osf = false) {
  await page.getByRole("button", { name: "次へ進む" }).click();
  if (osf) await passQuizP1Ja(page, 0);
  await expect(page.getByText("練習は2ラウンドです")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "ガイド付きで練習" }),
  ).toHaveCount(0);
  const next = page.getByRole("button", { name: "次へ", exact: true });
  const heading = page.getByText("練習は2ラウンドです");
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const title = (await heading.boundingBox())!;
    const action = (await next.boundingBox())!;
    const progress = (await page.getByRole("progressbar").boundingBox())!;
    expect(Math.abs(title.x + title.width / 2 - width / 2)).toBeLessThan(2);
    expect(Math.abs(action.x + action.width / 2 - width / 2)).toBeLessThan(2);
    expect(title.y).toBeGreaterThan(progress.y + progress.height + 60);
    expect(action.y).toBeGreaterThan(title.y + title.height);
    expect(action.y + action.height).toBeLessThan(900);
  }
  await next.click();
  const guide = page.getByRole("dialog");
  for (const [i, k] of [10, 30].entries()) {
    if (i === 0) {
      await expect(guide).toBeVisible();
      await page.keyboard.press("Escape");
    } else {
      await expect(page.getByText("練習 2 / 2")).toBeVisible();
      await expect(guide).toHaveCount(0);
    }
    await expect(page.getByRole("definition")).toHaveText([
      "30社",
      "30人",
      k + "社",
    ]);
    await page.getByRole("button", { name: "画面ガイド" }).click();
    await expect(guide).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("radio", { name: "基準点 0点", exact: true }).check();
    await page.getByRole("button", { name: "この内容で確定する" }).click();
    await expect(page.getByRole("figure").getByRole("button")).toHaveCount(21);
    await page.getByRole("button", { name: "画面ガイド" }).click();
    await expect(guide).toBeVisible();
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: i ? "本番へ進む" : "次の練習へ" })
      .click();
  }
  await expect(page.getByText("ここから市場が変わります。")).toBeVisible();
}

test("Kojima demo retains the configured seat and switches market and answer together", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  for (const field of ["quizEnabled", "practiceEnabled"])
    await page.locator(`select[name="${field}"]`).selectOption("off");
  const seat = page.getByRole("spinbutton", { name: "操作する参加者番号" });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await seat.fill("11");
  await click("デモを作成");
  const attendance = page.getByRole("spinbutton", { name: "デモ入室人数" });
  await expect(attendance).toHaveValue("11");
  await attendance.fill("4");
  await attendance.fill("40");
  await click("実験を開始");
  await click("次へ進む");
  await click("次へ進む");
  await expect(seat).toHaveValue("11");
  const info = page.getByRole("definition");
  await expect(info).toHaveText(["2000社", "2000人", "100社"]);
  const choice = page.getByRole("radio", { name: "基準点 35点", exact: true });
  await choice.check();
  await seat.fill("1");
  await expect(info).toHaveText(["10社", "10人", "10社"]);
  await expect(choice).not.toBeChecked();
  await seat.fill("11");
  await expect(info).toHaveText(["2000社", "2000人", "100社"]);
  await choice.check();
  await click("この内容で確定する");
  await expect(page.getByRole("figure")).toBeVisible();
  await seat.fill("41");
  await seat.fill("11");
  await expect(page.getByRole("main")).toContainText("基準点を35点に設定");
  await click("教員画面を見る");
  await expect(
    page.getByRole("row").filter({ hasText: "Demo 11" }),
  ).toContainText("S11");
});

test("Kojima live cutoff practice opens the guide only in round one", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const created = await request.post("/api/matching/rooms", {
    data: {
      title: "Cutoff guide",
      variant: "robot",
      password: "room-password",
      schedule: "short",
      quizEnabled: false,
      practiceEnabled: true,
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = `/api/rooms/${code}`;
  await expect(
    await page.request.post(api + "/join", {
      data: { studentId: "Guide", nickname: "Trial", pin: "1234" },
    }),
  ).toBeOK();
  await expect(
    await request.post(api + "/matching?session=teacher", {
      data: { action: "start" },
    }),
  ).toBeOK();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/room/" + code);
  await checkCutoffPractice(page);
});

test("L0426 separates a 71-point tied choice from the reference rankings", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const created = await request.post("/api/matching/rooms", {
    data: {
      title: "Tie at the cutoff",
      password: "test-room",
      variant: "robot",
      schedule: "classroom20",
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
        schedule: "classroom20",
        thresholdDesign: false,
      })[0].marketId === "L0426",
  );
  expect(seat).toBeDefined();
  for (let i = 0; i <= seat!; i++) {
    const client = i === seat ? page.request : request;
    const nickname = "Tie" + i;
    await expect(
      await client.post(api + "/join", {
        data: { studentId: nickname, nickname: "Classmate", pin: "1234" },
      }),
    ).toBeOK();
  }
  await expect(
    await request.post(api + "/matching?session=teacher", {
      data: { action: "start" },
    }),
  ).toBeOK();
  await page.goto("/room/" + code);
  // Round 1 is L0426 (n=2000, tied 71-pt candidates J and H). Include G, E, F, H (skipping tied J).
  await expect(
    page.getByText(
      "あなたの会社を就職希望リストに入れている応募者（候補）は、次の10人です。あなたの会社は、候補がちょうど10人になる企業の中から選ばれています。",
      { exact: true },
    ),
  ).toBeVisible();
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
    await card.getByRole("button", { name: "受入可" }).click();
  }
  for (let i = 0; i < 6; i++)
    await page
      .getByRole("button", { name: "断る", exact: true })
      .first()
      .click();
  await page.getByRole("button", { name: "この内容で確定する" }).click();
  await expect(
    page.getByText(
      "あなたは71点の応募者の一部を受け入れ、結果、71点の応募者を採用できました。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText("順位に入れた候補：")).toHaveCount(0);
  const chart = page.getByRole("figure", {
    name: "別の人数を断った場合の得点",
  });
  await expect(chart.getByRole("button")).toHaveCount(11);
  await expect(
    chart.locator('[role="button"][aria-current="true"]'),
  ).toHaveCount(0);
  const actual = chart.getByTestId("step-chart-actual");
  await expect(actual).toHaveAttribute("aria-current", "true");
  await expect(actual).toContainText("提出したリスト");
  await expect(actual).toContainText("71点");
  await expect(page.getByRole("listitem")).toHaveCount(0);
});

async function expectCutoffTable(page: Page, listLength: number, n = 2000) {
  const table = page.getByRole("table", { name: `応募者${n}人の評価点の分布` });
  await expect(table.getByRole("columnheader")).toHaveText([
    "評価点",
    listLength < n ? `全体（${n}人）` : "人数",
  ]);
  await expect(table.getByRole("rowheader")).toHaveCount(20);
  await expect(table.getByRole("radio")).toHaveCount(21);
  return table;
}

test("the short-list cutoff room reveals the number who listed the firm only after submission", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const created = await request.post("/api/matching/rooms", {
    data: {
      title: "Short-list candidate count",
      password: "test-room",
      variant: "robot",
      schedule: "short",
      formatOrder: "T_first",
      quizEnabled: false,
      practiceEnabled: false,
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code;
  // The fifth arrival starts in L10.
  const index = 4;
  const [first] = buildRoundPlan(robotBank, {
    ...assignParticipantPlan(index, "T_first", true),
    schedule: "short",
    thresholdDesign: true,
  });
  expect(first.marketType).toBe("L10");
  const count = robotBank.threshold!.markets[first.marketId].candidateCount;
  expect(count).toBeDefined();
  for (let i = 0; i <= index; i++) {
    const client = i === index ? page.request : request;
    await expect(
      await client.post(api + "/join", {
        data: { studentId: "Cutoff" + i, nickname: "Classmate", pin: "1234" },
      }),
    ).toBeOK();
  }
  await expect(
    await request.post(api + "/matching?session=teacher", {
      data: { action: "start" },
    }),
  ).toBeOK();
  await page.goto("/room/" + code);
  await page.getByRole("button", { name: "次へ進む" }).click();
  await expect(page.getByText("ここから市場が変わります。")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "次へ進む" }).click();
  const countNote = page.getByText(
    `このラウンドで、あなたの会社を就職希望リストに入れていた応募者は${count}人でした。`,
    { exact: true },
  );
  await expectCutoffTable(page, 10);
  await expect(countNote).toHaveCount(0);
  const market = page.getByRole("region", { name: "市場情報" });
  await expect(market.getByRole("definition")).toHaveText([
    "2000社",
    "2000人",
    "10社",
  ]);
  const listing = page.getByRole("complementary", {
    name: "自社をリストに入れた人",
  });
  await expect(listing.locator("strong")).toHaveText("人数・該当者は不明");
  await expect(page.getByText(/候補がちょうど/)).toHaveCount(0);
  await page.getByRole("radio", { name: "全員を断る", exact: true }).check();
  await expect(page.getByRole("button", { name: "画面ガイド" })).toHaveCount(0);
  await expect(countNote).toHaveCount(0);
  await expect(
    page.getByRole("radio", { name: "全員を断る", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "この内容で確定する" }).click();
  await expect(countNote).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  const chart = page.getByRole("figure", {
    name: "別の基準点を選んだ場合の得点",
  });
  await expect(chart.getByRole("button")).toHaveCount(21);
  await expect(chart.getByRole("button").first()).toHaveAttribute(
    "aria-label",
    /^基準点 0点（全員を受け入れる） \d+点$/,
  );
  await expect(
    chart.locator('[role="button"][aria-current="true"]'),
  ).toHaveAttribute("aria-label", "今回の選択: 全員を断る 0点");
  await page.setViewportSize({ width: 320, height: 720 });
  const svg = chart.locator("svg");
  await expect(svg).toBeVisible();
  await expect(svg.getByRole("button")).toHaveCount(21);
  await expect
    .poll(() =>
      svg.evaluate(
        (el) => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth,
      ),
    )
    .toBe(true);
  await svg.getByRole("button").nth(10).click();
  await expect(chart.getByTestId("step-chart-readout")).toContainText(
    "基準点 50点以上",
  );
  await page.reload();
  await expect(countNote).toBeVisible();
  await page.getByRole("button", { name: "次へ進む" }).click();
  await expectCutoffTable(page, 10);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  const summary = page.getByRole("status").filter({ hasText: "未選択" });
  await expect(summary).toBeVisible();
  await page.getByRole("radio", { name: "基準点 70点", exact: true }).check();
  await expect(listing).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(listing).toBeInViewport({ ratio: 1 });
  await expect(listing.locator("strong")).toHaveText("人数・該当者は不明");
  await expect(
    page.getByRole("radio", { name: "基準点 0点", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("status").filter({ hasText: "基準点 70点以上" }),
  ).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "この内容で確定する" }),
  ).toBeInViewport();
  await expect(countNote).toHaveCount(0);
});

test("the short neutral demo shows all nine cutoff markets", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  await page.locator('select[name="schedule"]').selectOption("short");
  await page.locator('select[name="context"]').selectOption("neutral");
  await page.locator('select[name="quizEnabled"]').selectOption("off");
  await page.locator('select[name="practiceEnabled"]').selectOption("off");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByRole("button", { name: "実験を開始" }).click();

  const { perBlock } = getScheduleCounts("short");
  const next = page.getByRole("button", { name: "次へ進む" });
  const confirm = page.getByRole("button", { name: "この内容で確定する" });
  await next.click();
  const listing = page.getByRole("complementary", {
    name: "あなたをリストに入れた人",
  });
  const market = page.getByRole("region", { name: "市場情報" });
  for (const [n, listLength] of [
    [10, 10],
    [20, 10],
    [2000, 2000],
    [50, 10],
    [2000, 200],
    [200, 10],
    [2000, 100],
    [2000, 10],
    [2000, 50],
  ]) {
    await expect(page.getByText("ここから市場が変わります。")).toBeVisible();
    await next.click();
    const condition =
      listLength === n
        ? "全員の申込リストにあなたが含まれています。"
        : `各応募者は無作為に選んだ${listLength}人の受け手を申込リストに記入します。誰があなたをリストに入れているかは分かりません。`;
    await expect(market.getByText(condition)).toBeVisible();
    const table = await expectCutoffTable(page, listLength, n);
    const unknown = listLength < n;
    await expect(page.getByRole("button", { name: "画面ガイド" })).toHaveCount(
      0,
    );
    await expect(listing.locator("strong")).toHaveText(
      unknown ? "人数・該当者は不明" : `${n}人全員`,
    );
    await expect(
      listing.getByText(unknown ? "?" : "✓", { exact: true }),
    ).toBeVisible();
    const bar = table.getByRole("row", { name: /^95–100/ }).locator("i");
    const fill = unknown ? /repeating-linear-gradient/ : "none";
    await expect(bar).toHaveCSS("background-image", fill);
    await page.emulateMedia({ forcedColors: "active" });
    await expect(bar).toHaveCSS("background-image", fill);
    await expect(bar).toHaveCSS(
      "border-top-style",
      unknown ? "dashed" : "solid",
    );
    expect(
      await bar.evaluate(
        (el) =>
          getComputedStyle(el).borderTopColor !==
          getComputedStyle(el.closest("td")!).backgroundColor,
      ),
    ).toBe(true);
    await page.emulateMedia({ forcedColors: "none" });
    {
      for (let round = 0; round < perBlock; round++) {
        await table
          .getByRole("radio", { name: "基準点 50点", exact: true })
          .check();
        await confirm.click();
        await next.click();
      }
    }
  }
});

test("classroom setup presets and solo demo support neutral wording, multi-peer CSV, and single-line fit", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/teacher?experiment=matching");
  await page.locator('select[name="variant"]').selectOption("robot");

  // Verify presets update fields cleanly
  await page.getByRole("button", { name: "短縮（27回）" }).click();
  await expect(page.locator('select[name="schedule"]')).toHaveValue("short");
  await expect(page.locator('input[name="baseYenPerPoint"]')).toHaveValue("30");
  await expect(page.locator('select[name="schedule"] option')).toHaveCount(2);
  await page.getByRole("button", { name: "中立語版" }).click();
  await expect(page.locator('select[name="context"]')).toHaveValue("neutral");
  await expect(page.locator('select[name="schedule"]')).toHaveValue("full");
  const payment = page.locator('input[name="showPayment"]');
  await expect(payment).not.toBeChecked();
  await payment.check();
  await page.getByRole("button", { name: "中立語版" }).click();
  await expect(payment).toBeChecked();
  await page.locator('input[name="password"]').fill("room-password");
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await page.waitForURL("**/room/*");
  await expect(page.getByText("中立語")).toBeVisible();

  const code = new URL(page.url()).pathname.split("/").pop();
  const room = await page.request.get(
    `/api/rooms/${code}/matching?session=teacher`,
  );
  await expect(room).toBeOK();
  expect((await room.json()).config.showPayment).toBe(true);

  // Solo demo with 3 participants, neutral wording, with the quiz enabled
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  await page.locator('select[name="context"]').selectOption("neutral");
  await page.locator('select[name="quizEnabled"]').selectOption("on");
  await page.locator('select[name="practiceEnabled"]').selectOption("off");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByRole("spinbutton", { name: "デモ入室人数" }).fill("3");
  await page.getByRole("button", { name: "実験を開始" }).click();
  const next = page.getByRole("button", { name: "次へ進む" });
  await next.click();
  await passQuizP1Ja(page, 0, true);
  await next.click();
  const market = page.getByRole("region", { name: "市場情報" });
  await expect(market.getByRole("term")).toHaveText([
    "受け手の数",
    "応募者数",
    "申込リストの上限",
  ]);
  const marketSize = market.getByRole("definition").first();
  await expect(marketSize).toHaveText(/^(10|2000)人$/);
  await expect(market.getByRole("definition").nth(1)).toHaveText(
    (await marketSize.textContent()) ?? "",
  );
  await expect(market.getByRole("definition").last()).toHaveText("10人");
  const confirm = page.getByRole("button", { name: "この内容で確定する" });
  for (let i = 0; i < 4; i++) {
    await page.getByRole("radio", { name: "基準点 50点", exact: true }).check();
    await confirm.click();
    await next.click();
  }
  await expect(page.getByText("ここから市場が変わります。")).toBeVisible();
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await expect(page.getByRole("row").filter({ hasText: /自動/ })).toHaveCount(
    2,
  );
  const csvHref = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  expect(csvHref).toContain("kojima-cutoff-36");
});

test("Kojima demo shows the reminder per round and submits more than 250 operations", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.locator('select[name="variant"]').selectOption("robot");
  await page.locator('select[name="quizEnabled"]').selectOption("off");
  await page.locator('select[name="practiceEnabled"]').selectOption("off");
  await page.locator('input[name="softPromptSec"]').fill("10");
  const payment = page.locator('input[name="showPayment"]');
  await expect(payment).not.toBeChecked();
  await payment.check();
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByRole("button", { name: "実験を開始" }).click();
  const next = page.getByRole("button", { name: "次へ進む" });
  await next.click();
  await next.click();
  const reminder = page
    .getByRole("status")
    .filter({ hasText: "基準点を置く位置を決定してください。" });
  await expect(reminder).toBeVisible({ timeout: 17_000 });
  const progress = page.getByRole("progressbar", { name: "実験全体の進捗" });
  await expect(progress).toHaveAttribute("max", "36");
  await expect(progress).toHaveAttribute("value", "0");
  for (const width of [320, 1221]) {
    await page.setViewportSize({ width, height: 900 });
    await expectActionOnRight(
      page.getByRole("button", { name: "この内容で確定する" }),
    );
    const centeredAndCompact = await reminder.evaluate((element) => {
      const panel = element.closest("section")!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(element);
      const style = getComputedStyle(element);
      const padding =
        parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      return (
        Math.abs(box.left + box.right - panel.left - panel.right) < 2 &&
        box.left >= panel.left &&
        box.right <= panel.right &&
        text.getClientRects().length === 1 &&
        Math.abs(
          element.clientWidth - padding - text.getBoundingClientRect().width,
        ) < 2
      );
    });
    expect(centeredAndCompact).toBe(true);
  }
  await expect(reminder).toHaveCSS("animation-iteration-count", "3", {
    pseudo: "after",
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(reminder).toHaveCSS("animation-name", "none", {
    pseudo: "after",
  });
  await page.getByRole("table").evaluate((table) => {
    const choices = table.querySelectorAll("input");
    for (let i = 0; i < 255; i++) choices[i % 2].click();
  });
  const confirm = page.getByRole("button", { name: "この内容で確定する" });
  await confirm.click();
  await expect(page.getByRole("definition")).toHaveText("0点");
  await expect(page.getByRole("figure").getByRole("button")).toHaveCount(21);
  await page.setViewportSize({ width: 320, height: 900 });
  for (let round = 2; round <= 36; round++) {
    await next.click();
    if (round % 4 === 1) await next.click();
    await expect(progress).toHaveAttribute("value", String(round - 1));
    await expect(reminder).toHaveCount(0);
    await page.getByRole("radio", { name: "基準点 0点", exact: true }).check();
    await confirm.click();
    await expect(page.getByRole("figure").getByRole("button")).toHaveCount(21);
  }
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  const href = await page
    .getByRole("link", { name: "CSVを保存" })
    .getAttribute("href");
  const [headers, ...rows] = parseCsv(
    decodeURIComponent(href!.slice(href!.indexOf(",") + 1)),
  );
  expect(rows[0][headers.indexOf("move_count")]).toBe("255");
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
  await page.getByRole("button", { name: "次へ進む" }).click();
  await expectCompletionScreen(page, true);
  await expect(page.getByText("この実験の報酬")).toBeVisible();
  await expect(
    page.getByText(yen.toLocaleString() + " 円", { exact: true }),
  ).toBeVisible();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath("demo-" + width + ".png"),
      fullPage: true,
      style: "nextjs-portal{display:none!important}",
    });
  }
});

test("OSF Matching locks the live plan and pays one independent demo bonus", async ({
  page,
  browser,
}) => {
  await signInTeacher(page.request);
  for (const live of [true, false]) {
    await page.goto(live ? "/teacher?experiment=matching" : "/matching/demo");
    await page.locator("[name=variant]").selectOption("robot");
    await page.locator("[name=paymentPlan]").selectOption("osf-v1");
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNameToFit(page.locator("[name=paymentPlan]"));
    }
    const student = live
      ? await browser.newPage({ baseURL: new URL(page.url()).origin })
      : page;
    if (live) {
      await page.locator("[name=password]").fill("room-password");
      await page.getByRole("button", { name: "ルームを作成" }).click();
      await page.waitForURL("**/room/*");
      const code = new URL(page.url()).pathname.split("/").pop();
      const state = await (
        await page.request.get(`/api/rooms/${code}/matching?session=teacher`)
      ).json();
      expect(state.config).toMatchObject({
        paymentPlan: "osf-v1",
        schedule: "full",
        baseYenPerPoint: 8,
        practiceEnabled: true,
        quizEnabled: true,
      });
      await expect(page.getByText("1点＝8円")).toBeVisible();
      const api = "/api/rooms/" + code;
      await expect(
        await student.request.post(api + "/join", {
          data: { studentId: "0012345", nickname: "OSF" },
        }),
      ).toBeOK();
      await expect(
        await page.request.post(api + "/matching?session=teacher", {
          data: { action: "start" },
        }),
      ).toBeOK();
      await student.goto("/room/" + code);
    } else {
      await page.getByRole("button", { name: "デモを作成" }).click();
      await page.getByRole("button", { name: "実験を開始" }).click();
    }
    await finishOsf(student);
    await expect(
      student.getByText("切り上げ前").filter({ visible: true }),
    ).toBeVisible();
    const originalSize = student.viewportSize()!;
    const rounds = student
      .getByRole("list", { name: "ラウンドの進行" })
      .locator("li span");
    await expect(rounds).toHaveCount(36);
    for (const width of [320, 390, 430, 1100]) {
      await student.setViewportSize({ width, height: 900 });
      const positions = await rounds.evaluateAll((nodes) =>
        nodes.map((node) => {
          const { left, top } = node.getBoundingClientRect();
          return { left, top };
        }),
      );
      const columns = positions.filter(
        (p) => p.top === positions[0].top,
      ).length;
      for (const [i, p] of positions.entries()) {
        expect(Math.abs(p.left - positions[i % columns].left)).toBeLessThan(1);
      }
    }
    await student.setViewportSize(originalSize);
    if (live) await student.close();
    else await page.getByRole("button", { name: "教員画面を見る" }).click();
    await page.getByText("支払一覧", { exact: true }).click();
    const sheet = page
      .locator("details")
      .filter({ has: page.getByText("支払一覧", { exact: true }) });
    await expect(page.locator("[name=otherPayments]")).toHaveCount(0);
    await expect(sheet.locator("th")).toHaveText([
      "参加者",
      "Matching",
      "参加報酬",
      "合計",
    ]);
    const button = page.getByRole("button", { name: "支払CSVを保存" });
    const fee = page.locator("[name=participationFee]");
    await fee.fill("-1");
    await expect(button).toBeDisabled();
    await fee.fill("1920");
    await expect(button).toBeEnabled();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNameToFit(button);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    const waiting = page.waitForEvent("download");
    await button.click();
    const download = await waiting;
    const [headers, row] = parseCsv(
      await (
        await import("node:fs/promises")
      ).readFile(await download.path(), "utf8"),
    );
    const value = (key: string) => Number(row[headers.indexOf(key)]);
    expect(headers).not.toContain("other_yen");
    expect(row).toHaveLength(headers.length);
    expect(value("participation_yen")).toBe(1920);
    expect(value("raw_matching_yen")).toBe(value("points") * 8);
    expect(value("matching_units")).toBe(
      Math.ceil((value("points") * 8 * 12) / 1280),
    );
    expect(value("total_yen")).toBe(
      1920 + Math.round((value("matching_units") * 1280) / 12),
    );
  }
});

async function finishOsf(student: Page) {
  await expect(student.getByText(/1点8円.*107円/)).toBeVisible();
  await checkCutoffPractice(student, true);
  const next = student.getByRole("button", { name: "次へ進む" });
  for (let i = 0; i < 36; i++) {
    if (i % 4 === 0) await next.click();
    await student
      .getByRole("radio", { name: "基準点 0点", exact: true })
      .check();
    const guide = student.getByRole("button", { name: "画面ガイド" });
    await expect(guide).toHaveCount(0);
    await student.getByRole("button", { name: "この内容で確定する" }).click();
    await expect(next).toBeVisible();
    await expect(guide).toHaveCount(0);
    await next.click();
  }
}

async function expectOnlySeriesReceipt(student: Page) {
  const bill = student.getByTestId("series-receipt");
  await expect(bill).toContainText("1,920");
  await expect(bill.locator("dt")).toHaveText([
    "PGG成果報酬",
    "Matching成果報酬",
    "参加報酬（90分）",
    "合計",
  ]);
  await expect(
    student
      .getByText(/事後説明|Matchingの内訳|抽選されたラウンド|切り上げ前/)
      .filter({ visible: true }),
  ).toHaveCount(0);
  return bill;
}

test("Pilot to OSF series saves a single payment per human after one admission", async ({
  page,
  browser,
}) => {
  await signInTeacher(page.request);
  await page.goto("/teacher?series=pgg.senior-pilot,matching.robot");
  await page.locator("[name=size]").fill("10");
  await page.getByText("準備・回別設定", { exact: true }).click();
  for (const name of [
    "countdownSeconds",
    "answerSeconds",
    "feedbackSeconds",
    "forecastSeconds",
    "noticeSeconds",
  ])
    await page.locator(`[name="${name}"]`).fill("1");
  await page.getByRole("button", { name: "次の実験を設定" }).click();
  await page.locator("[name=paymentPlan]").selectOption("osf-v1");
  await page.getByRole("button", { name: "共通設定へ" }).click();
  await page.locator("[name=password]:visible").fill("series-test-password");
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/rooms/series") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "一括作成" }).click();
  const created = await response;
  expect(created.ok()).toBe(true);
  await page.waitForURL("**/room/*");
  const code = new URL(page.url()).pathname.split("/").pop()!;
  await page.goto("about:blank");
  let student = await browser.newPage({
    baseURL: new URL(created.url()).origin,
  });
  const api = "/api/rooms/" + code;
  const series = api + "/series?session=teacher";
  const pay = series + "&export=payments";
  const { steps } = await (
    await page.request.get(series + "&export=csv")
  ).json();
  await expect(
    await student.request.post(api + "/join", {
      data: { studentId: "0012345", nickname: "OSF" },
    }),
  ).toBeOK();
  expect(
    (
      await student.request.get(api + "/series?session=student&export=payments")
    ).status(),
  ).toBe(403);
  expect((await student.request.get(pay)).status()).toBe(401);
  const pgg = async (teacher: boolean, op: string, body = {}) => {
    const r = await (teacher ? page : student).request.post(
      api + "/pgg?session=" + (teacher ? "teacher" : "student"),
      { data: { op, ...body } },
    );
    await expect(r).toBeOK();
    return r.json();
  };
  await pgg(false, "finishTour");
  const { questions } = await pgg(false, "state");
  await pgg(false, "quiz", {
    quiz: seniorQuiz.map(({ correct, options }, i) =>
      options ? questions[i].options.indexOf(options[correct]) : correct,
    ),
  });
  await pgg(false, "ready", { pre: 10, curve: Array(11).fill(10) });
  const { rev } = await pgg(true, "host");
  await pgg(true, "advance", { rev, ready: 1 });
  const seen = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const { phase, round } = await pgg(false, "state");
    if (phase === "done") break;
    if (
      (phase === "open" || phase === "forecast") &&
      !seen.has(phase + round)
    ) {
      await pgg(false, phase === "open" ? "vote" : "forecast", {
        round,
        value: 10,
      });
      seen.add(phase + round);
    }
    await new Promise((resolve) => setTimeout(resolve, 220));
  }
  await pgg(false, "survey", { skip: true });
  await pgg(true, "releaseDebrief");
  const state = await pgg(false, "state");
  expect(state.payment).toBeUndefined();
  expect(state.debrief).toBeUndefined();
  const receiptPath = api + "/series?session=student&receipt=1";
  expect(
    (await (await student.request.get(receiptPath)).json()).receipt,
  ).toBeNull();
  const data = await pgg(true, "export");
  const { payment } = data.participants.find(
    (s: { robot?: boolean }) => !s.robot,
  );
  expect(
    data.participants.filter((p: { robot?: boolean }) => p.robot),
  ).toHaveLength(9);
  expect(seen.size).toBe(30);
  expect(payment.paymentPlan).toBe("pilot-v1");
  expect(payment.yen).toBe(
    Math.round(
      (Math.ceil(
        ((payment.roundPoints / 4 + payment.preYen + payment.hits * 10) * 12) /
          1280,
      ) *
        1280) /
        12,
    ),
  );
  await student.goto("/room/" + code);
  const rejoin = async () => {
    await student.close();
    student = await browser.newPage({ baseURL: new URL(created.url()).origin });
    await student.goto("/?code=" + code + "&reentry=1");
    await student.locator("[name=studentId]").fill("0012345");
    await student
      .getByRole("button", { name: "再入室する", exact: true })
      .click();
    await student.waitForURL("**/room/" + code);
  };
  await expect(student.getByText(/この画面を閉じずに/)).toBeVisible();
  await rejoin();
  await expect(student.getByText(/この画面を閉じずに/)).toHaveCSS(
    "color",
    "rgb(186, 64, 84)",
  );
  await expect(student.locator(".payment")).toHaveCount(0);
  await page.goto("/room/" + code + "?entry=teacher");
  await page.getByRole("button", { name: "次の実験へ" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "次の実験へ" })
    .click();
  await expect(page.getByText("1点＝8円")).toBeVisible();
  expect(
    (await (await student.request.get(receiptPath)).json()).receipt,
  ).toEqual({ state: "waiting" });
  const pending = await (await page.request.get(pay)).json();
  expect(pending.report.rows[0].total_yen).toBeNull();
  expect(
    (await page.request.post(pay, { data: { minutes: 90 } })).status(),
  ).toBe(409);
  await expect(
    await page.request.post(
      "/api/rooms/" + steps[1].code + "/matching?session=teacher",
      { data: { action: "start" } },
    ),
  ).toBeOK();
  await rejoin();
  await finishOsf(student);
  const bill = await expectOnlySeriesReceipt(student);
  await expect(bill.locator("dd").first()).toHaveText(payment.yen + " 円");
  await page.getByText("合同支払一覧", { exact: true }).click();
  const save = page.getByRole("button", { name: "支払一覧を保存" });
  await expect(save).toBeEnabled();
  await page.locator("[name=attendanceMinutes]").fill("85");
  await save.click();
  await page.getByText("保存済み", { exact: true }).waitFor();
  await expect(bill).toContainText("1,813");
  await expect(bill).toContainText("報酬の合計");
  await expect(
    student.getByText(/Matchingの内訳|抽選されたラウンド/),
  ).toHaveCount(0);
  await page.reload();
  await page.getByText("合同支払一覧", { exact: true }).click();
  await expect(page.locator("[name=attendanceMinutes]")).toHaveValue("85");
  await page.locator("[name=attendanceMinutes]").fill("90");
  await save.click();
  const button = page.getByRole("button", { name: "支払CSVを保存" });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNameToFit(button);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const waiting = page.waitForEvent("download");
  await button.click();
  const download = await waiting;
  const rows = parseCsv(
    await (
      await import("node:fs/promises")
    ).readFile(await download.path(), "utf8"),
  );
  expect(rows).toHaveLength(2);
  const value = (key: string) => rows[1][rows[0].indexOf(key)];
  expect(value("participant_id")).toBe("0012345");
  expect(+value("pgg_yen")).toBe(payment.yen);
  const m = Math.round(
    (Math.ceil((+value("matching_points") * 8 * 12) / 1280) * 1280) / 12,
  );
  expect(+value("matching_yen")).toBe(m);
  expect(+value("total_yen")).toBe(1920 + payment.yen + m);
  await expect(bill.locator("dd").last()).toHaveText(
    Number(value("total_yen")).toLocaleString("ja") + " 円",
  );
  await student.close();
});

test("Demo series configures Pilot and OSF before launch and exports a simulated combined payment", async ({
  page,
}) => {
  await signInTeacher(page.request);
  let pggRooms = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/pgg/rooms")) pggRooms++;
  });
  await page.goto("/demo/series?series=pgg.senior-pilot,matching.robot");
  await expect(page.locator("#preset")).toHaveValue("senior-pilot");
  await page.locator("#presetSize").selectOption("3");
  await page.getByText("準備・回別設定", { exact: true }).click();
  await page.locator("[name=countdownSeconds]").fill("1");
  await page.getByRole("button", { name: "次の実験を設定" }).click();
  await page.locator("[name=paymentPlan]").selectOption("osf-v1");
  await expect(page.locator("[name=demoParticipant]")).toHaveValue("3");
  await page.getByRole("button", { name: "共通設定へ" }).click();
  await expect(page.locator("[name=demoAttendance]")).toHaveValue("3");
  await page.getByRole("button", { name: "前の設定" }).click();
  await expect(page.locator("[name=paymentPlan]")).toHaveValue("osf-v1");
  await page.getByRole("button", { name: "共通設定へ" }).click();
  expect(pggRooms).toBe(0);
  await page.getByRole("button", { name: "一括作成" }).click();
  await page.locator("#tourClose").click();
  await page.locator("#switchDemo").click();
  await expect(page.locator("#liveMembers")).toContainText("D000003");
  await page.locator("#switchDemo").click();
  await page.locator("#tourClose").click();
  await page.locator("#demoSkip").click();
  for (let round = 1; round <= 24; round++) {
    if ([9, 17].includes(round)) {
      await expect(page.locator(".group-notice")).toBeVisible();
      await page.locator("#next").click();
    }
    if ([8, 9, 12, 16, 17, 20].includes(round)) {
      await page.locator("#prediction").fill("10");
      await page.locator("#forecastSubmit").click();
      await expect(page.locator("#view")).toContainText("予想を送信しました");
      await page.locator("#next").click();
    }
    await page.locator('#picker button[value="10"]').click();
    await expect(page.locator("#picker button").first()).toBeDisabled();
    await page.locator("#next").click();
    await expect(page.locator(".round-results h2")).toHaveText("結果");
    await page.locator("#next").click();
  }
  await page.locator("#skipSurvey").click();
  await expect(page.getByText(/この画面を閉じずに/)).toHaveCSS(
    "color",
    "rgb(186, 64, 84)",
  );
  await expect(page.locator(".payment")).toHaveCount(0);
  await page.getByRole("button", { name: "次の実験へ" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "次の実験へ" })
    .click();
  await expect(page.getByText("1点＝8円")).toBeVisible();
  await page.getByRole("button", { name: "実験を開始" }).click();
  await finishOsf(page);
  const bill = await expectOnlySeriesReceipt(page);
  const pgg = Number(
    (await bill.locator("dd").first().innerText()).replace(/[^0-9]/g, ""),
  );
  expect(pgg).toBeGreaterThan(0);
  await page.getByRole("button", { name: "教員画面を見る" }).click();
  await page.getByText("合同支払一覧", { exact: true }).click();
  await page.getByRole("button", { name: "支払一覧を保存" }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "支払CSVを保存" }).click();
  const file = await waiting;
  const [headers, ...rows] = parseCsv(
    await (
      await import("node:fs/promises")
    ).readFile(await file.path(), "utf8"),
  );
  expect(rows).toHaveLength(3);
  expect(rows[2][headers.indexOf("participant_id")]).toBe("D000003");
  expect(+rows[2][headers.indexOf("pgg_yen")]).toBe(pgg);
  for (const row of rows)
    expect(+row[headers.indexOf("total_yen")]).toBe(
      1920 +
        Number(row[headers.indexOf("pgg_yen")]) +
        Number(row[headers.indexOf("matching_yen")]),
    );
});

test("Demo series defers other experiment launches until shared settings", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto(
    "/demo/series?series=institutions.cda,emh.exp1,evolution.coordination,judgment.33-03,matching.chen",
  );
  for (let i = 0; i < 4; i++)
    await page.getByRole("button", { name: "次の実験を設定" }).click();
  await page.getByRole("button", { name: "共通設定へ" }).click();
  await page.getByRole("button", { name: "一括作成" }).click();
  for (let i = 1; i < 5; i++) {
    await page.getByRole("button", { name: "次の実験へ" }).last().click();
    await page
      .getByRole("dialog")
      .filter({ hasText: "次のデモを開始" })
      .getByRole("button", { name: "次の実験へ" })
      .click();
  }
  await expect(page.getByRole("button", { name: "前のデモ" })).toBeVisible();
});

test("Demo series mobile selection opens both setups before creating the series", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signInTeacher(page.request);
  await page.goto("/demo/select");
  await page.getByRole("button", { name: "実験を組み合わせる" }).click();
  await page.getByRole("checkbox", { name: /先輩案 Pilot/ }).check();
  await page.getByRole("checkbox", { name: /Kojima/ }).check();
  await page.getByRole("link", { name: "組み合わせを設定" }).click();
  const checkWidth = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
  await expect(page.locator("#preset")).toHaveValue("senior-pilot");
  await checkWidth();
  await page.locator("#presetSize").selectOption("3");
  await page.getByRole("button", { name: "次の実験を設定" }).click();
  await page.locator("[name=paymentPlan]").selectOption("osf-v1");
  await checkWidth();
  await page.getByRole("button", { name: "共通設定へ" }).click();
  await expect(page.locator("[name=demoAttendance]")).toHaveValue("3");
  await checkWidth();
  await page.getByRole("button", { name: /1\. PGG/ }).click();
  await expect(page.locator("#presetSize")).toHaveValue("3");
});
