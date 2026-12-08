import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { enterTeacherPage, signInTeacher } from "./helpers/teacher-login";
import { memoDefaults } from "../../src/experiments/evolution/settings";

const labels = {
  en: {
    stag: "Stag",
    hare: "Hare",
    payoff: "Points against one opponent",
    share: "Prior group hare share",
    choice: "My choice",
  },
  ja: {
    stag: "鹿",
    hare: "兎",
    payoff: "相手1人あたりの点数",
    share: "前回の兎の割合",
    choice: "自分の選択",
  },
  "zh-CN": {
    stag: "鹿",
    hare: "兔",
    payoff: "对单个对手的得分",
    share: "上轮组选兔比例",
    choice: "我的选择",
  },
} as const;

async function checkStudentViewport(
  page: Page,
  testInfo: TestInfo,
  entry: string,
) {
  const metrics = [];
  const language = page.getByRole("banner").getByRole("combobox");
  for (const lang of ["ja", "zh-CN", "en"] as const) {
    await language.selectOption(lang);
    const names = labels[lang];
    const payoff = page.getByRole("table", { name: names.payoff });
    const account = page.locator(".ev-memo-student > .ev-account");
    const stag = page.getByRole("button", { name: names.stag, exact: true });
    const hare = page.getByRole("button", { name: names.hare, exact: true });
    const headings = page.locator(".ev-memo-student .ev-panel h2");
    await expect(headings).toContainText([names.choice]);
    await expect(payoff.locator("td")).toHaveText(["4", "0", "3", "3"]);
    await expect(page.locator(".ev-memo-feedback")).toHaveCount(0);
    await expect(
      page.getByRole("progressbar", { name: names.share }),
    ).toHaveCount(0);

    for (const width of [320, 390, 1440]) {
      const height = width === 1440 ? 900 : 740;
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      const bounds = await Promise.all(
        [stag, hare, payoff].map(async (locator) => {
          await expect(
            locator,
            `${entry} ${lang} ${width}×${height}`,
          ).toBeInViewport({ ratio: 1 });
          return (await locator.boundingBox())!;
        }),
      );
      const bottoms = bounds.map(({ y, height }) => Math.ceil(y + height));
      expect(bottoms[0]).toBeLessThan(bounds[2].y);
      expect(Math.max(...bottoms)).toBeLessThanOrEqual(height);
      const choices = (await page.locator(".ev-memo-choice").boundingBox())!;
      const accountBox = (await account.boundingBox())!;
      const accountGap = accountBox.y - (choices.y + choices.height);
      expect(accountGap).toBeGreaterThan(0);
      const frame = page.locator(".ev-memo-options");
      const lock = page.locator(".ev-memo-choice-lock");
      const frameBox = (await frame.boundingBox())!;
      const lockBox = (await lock.boundingBox())!;
      expect(lockBox.width).toBe(24);
      expect(lockBox.x + lockBox.width / 2).toBeCloseTo(
        frameBox.x + frameBox.width / 2,
      );
      expect(lockBox.y + lockBox.height / 2).toBeCloseTo(
        frameBox.y + frameBox.height / 2,
      );
      expect(bounds[0].x + bounds[0].width).toBeLessThan(lockBox.x);
      expect(lockBox.x + lockBox.width).toBeLessThan(bounds[1].x);
      await expect(frame).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
      if (entry === "demo") {
        const toolbar = page.locator(".ev-demo-bar");
        await expect(toolbar).toBeInViewport({ ratio: 1 });
        const bar = (await toolbar.boundingBox())!;
        const heading = (await page
          .getByRole("main")
          .getByRole("heading", { level: 1 })
          .boundingBox())!;
        expect(bar.y + bar.height).toBeLessThan(heading.y);
        const rows = new Set();
        for (const control of await toolbar.getByRole("button").all()) {
          await expect(control).toBeInViewport({ ratio: 1 });
          rows.add(Math.round((await control.boundingBox())!.y));
        }
        expect(rows.size).toBe(1);
      }
      const overflow = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth > innerWidth,
        labels: Array.from(
          document.querySelectorAll(
            ".ev-memo-student h2, .ev-memo-student th, .ev-memo-student caption, .ev-memo-student button, .ev-demo-bar button, .ev-memo-round-payoff, .ev-memo-choice-status",
          ),
        )
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.textContent),
      }));
      expect(overflow).toEqual({ page: false, labels: [] });
      metrics.push({
        lang,
        width,
        height,
        choices: Math.max(...bottoms.slice(0, 2)),
        payoff: bottoms[2],
        account: Math.ceil(accountBox.y + accountBox.height),
        accountGap,
      });
      if (lang === "en")
        await page.screenshot({
          path: testInfo.outputPath(`${entry}-${width}.png`),
          animations: "disabled",
        });
    }
  }
  await testInfo.attach("first-fold", {
    body: JSON.stringify(metrics, null, 2),
    contentType: "application/json",
  });
  console.log(entry, JSON.stringify(metrics));
}

async function studentLayout(page: Page) {
  const sizes = [];
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    sizes.push(
      await page.locator(".ev-memo-student").evaluate((main) =>
        [
          ...main.querySelectorAll(
            ".ev-memo-choice, .ev-memo-feedback, .ev-account",
          ),
        ].map((panel) => {
          const { y, height } = panel.getBoundingClientRect();
          return [Math.round(y + scrollY), Math.round(height)];
        }),
      ),
    );
  }
  return sizes;
}

async function expectTeacherStats(page: Page, round: number, counts: string[]) {
  const results = page.getByRole("table", { name: "Round results" });
  await expect(results.getByRole("columnheader")).toHaveText([
    "Round",
    "Eligible",
    "Submitted",
    "Timeouts",
    "Settled players",
    "Choice shares",
    "Stag → Hare",
    "Hare → Stag",
    "Total payoff",
  ]);
  const row = results.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: String(round), exact: true }),
  });
  await expect(
    row.getByRole("cell").and(row.locator("td:nth-child(-n+5)")),
  ).toHaveText(counts);
  return row;
}

async function checkTeacherViewport(page: Page) {
  const region = page.getByRole("region", { name: "Round results" });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(region).toBeVisible();
    const fits = await region.evaluate(
      (table) =>
        document.documentElement.scrollWidth === innerWidth &&
        table.getBoundingClientRect().right <= innerWidth &&
        Array.from(table.querySelectorAll("th")).every(
          (header) => header.scrollWidth <= header.clientWidth + 1,
        ),
    );
    expect(fits, `Teacher results at ${width}px`).toBe(true);
    const keepsRoundVisible = await region.evaluate((viewport) => {
      const round = viewport.querySelector("tbody th");
      if (!round || viewport.scrollWidth <= viewport.clientWidth) return true;
      const before = round.getBoundingClientRect().left;
      viewport.scrollLeft = viewport.scrollWidth;
      const after = round.getBoundingClientRect().left;
      viewport.scrollLeft = 0;
      return Math.abs(after - before) <= 1;
    });
    expect(keepsRoundVisible).toBe(true);
  }
}

test("memo v3 demo shows the payoff table, fixed start, and one-click revision", async ({
  page,
}, testInfo) => {
  // A swap index of 1 leaves the human (first seat) at index 0.
  await page.addInitScript(() => {
    const original = Crypto.prototype.getRandomValues;
    Crypto.prototype.getRandomValues = function <
      T extends Parameters<typeof original>[0],
    >(this: Crypto, array: T): T {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = document.body?.dataset.demoDraw === "0" ? 0 : 1;
        return array;
      }
      return original.call(this, array) as T;
    };
  });
  await page.goto("/evolution/demo");
  await enterTeacherPage(page);
  await page.clock.install();
  const mode = page.getByRole("combobox", { name: "Game", exact: true });
  const language = page.getByRole("banner").getByRole("combobox");
  await expect(async () => {
    await language.selectOption("en");
    await expect(mode).toHaveValue("coordination", { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(
    page.getByRole("table", { name: "Payoff matrix" }),
  ).toBeVisible();
  await mode.selectOption({ label: "Stag Hunt: Neighbors" });
  await expect(mode).toHaveValue("neighbors");
  await expect(page.getByLabel("Decision time (s)")).toHaveCount(0);
  await expect(page.getByText(/150 seats · 120 rounds/)).toBeVisible();
  await expect(page.getByLabel("Block order")).toHaveCount(0);
  await mode.selectOption("memo");
  await expect(page.getByText(/120 rounds × 3/)).toBeVisible();
  await expect(page.getByLabel("Decision time (s)")).toHaveValue("5");
  await expect(
    page.getByText("Only those selected can change their choice"),
  ).toBeVisible();
  await language.selectOption("ja");
  await expect(page.getByText("参加者の中から20%")).toBeVisible();
  await language.selectOption("en");
  await expect(
    page.getByText("Your score for the round is the average of those points."),
  ).toBeVisible();
  await page.getByLabel("Block order").selectOption("large-first");
  await page.getByLabel("Starting condition allocation").selectOption("hare");
  await page.getByRole("button", { name: "Create demo" }).click();
  await page.getByRole("button", { name: "View student screen" }).click();
  await expect(
    page.getByRole("button", { name: "Rules", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "View teacher screen" }).click();
  await page.getByRole("button", { name: "Close admission" }).click();
  await page.getByRole("button", { name: "Confirm and start" }).click();
  await page.getByRole("button", { name: "View student screen" }).click();
  await expect(page.getByText(/Block 1\/3.*Round 1\/120/)).toBeVisible();
  const choice = page.locator(".ev-memo-choice");
  const lock = choice.locator(".ev-memo-choice-lock");
  const stag = choice.getByRole("button", { name: "Stag", exact: true });
  const hare = choice.getByRole("button", { name: "Hare", exact: true });
  await expect(choice.getByRole("status")).toHaveText(
    "Your whole group plays Hare in rounds 1–10.",
  );
  await expect(lock).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Rules", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "This round’s revision" }),
  ).toHaveCount(0);
  const mutedBorder = await stag.evaluate(
    (element) => getComputedStyle(element).borderTopColor,
  );
  const mutedColor = await stag.evaluate(
    (element) => getComputedStyle(element).color,
  );
  await expect(hare).toHaveCSS("color", mutedColor);
  await expect(page.getByText("Decisions open", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Stag", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Hare", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".ev-memo-feedback")).toHaveCount(0);
  const progressArea = page.locator(".ev-memo-overview");
  const payoff = progressArea.locator(".ev-memo-round-payoff");
  await expect(payoff).toBeEmpty();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
  const timer = progressArea.getByRole("timer", { name: "Remaining" });
  for (let step = 0; step < 22 && (await timer.innerText()) !== "00:01"; step++)
    await page.clock.runFor(250);
  await expect(timer).toHaveText("00:01");
  await expect(payoff).toBeEmpty();
  for (let step = 0; step < 5 && !(await payoff.locator("b").count()); step++)
    await page.clock.runFor(250);
  await expect(timer).toHaveText("00:00");
  await expect(
    progressArea.getByRole("heading", { name: "Round feedback" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "View teacher screen" }).click();
  await expect(page.getByRole("timer", { name: "Remaining" })).toHaveText(
    "00:00",
  );
  await page.getByRole("button", { name: "View student screen" }).click();

  const originalViewport = page.viewportSize()!;
  for (const [lang, expected] of [
    ["ja", "ブロック 1 · ラウンド 1 あなたの選択は兎、得点 3"],
    ["zh-CN", "区块 1 · 轮次 1 你的选择是兔，得点 3"],
    ["en", "Block 1 · Round 1 Your choice was Hare, payoff 3"],
  ] as const) {
    await language.selectOption(lang);
    await expect(payoff).toHaveText(expected);
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 740 });
      await expect(payoff).toBeInViewport({ ratio: 1 });
      const hint = (await payoff.boundingBox())!;
      const timer = (await progressArea.locator(".timers").boundingBox())!;
      expect(hint.y).toBeGreaterThan(timer.y + timer.height);
      const progress = (await progressArea
        .locator(".session-bar")
        .boundingBox())!;
      expect(hint.x + hint.width / 2).toBeCloseTo(
        progress.x + progress.width / 2,
        0,
      );
    }
  }
  await page.setViewportSize(originalViewport);
  await page.clock.runFor(1000);
  await expect(page.getByText(/Round 2\/120/)).toBeVisible();
  await expect(timer).toHaveText("00:05");
  await expect(payoff).toHaveText(
    "Block 1 · Round 1 Your choice was Hare, payoff 3",
  );
  await page.clock.resume();
  const initialLayout = await studentLayout(page);
  await page.clock.fastForward(24000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.locator(".ev-memo-feedback")).toHaveCount(0);
  expect(await studentLayout(page)).toEqual(initialLayout);
  await expect(payoff).toHaveText(
    "Block 1 · Round 5 Your choice was Hare, payoff 3",
  );
  await checkStudentViewport(page, testInfo, "demo");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.getByRole("button", { name: "Advance 30 s" }).click();
  await expect(page.getByText(/Round 11\/120/)).toBeVisible();
  await expect(choice.getByRole("status")).toHaveText(
    "You can revise your choice this round.",
  );
  await expect(stag).toBeEnabled();
  await expect(stag).not.toHaveCSS("border-top-color", mutedBorder);
  await expect(stag).not.toHaveCSS("color", mutedColor);
  await expect(hare).not.toHaveCSS("color", mutedColor);
  await expect(lock).toHaveCount(0);
  await expect(choice.locator(".ev-memo-options")).toHaveCSS(
    "border-top-color",
    "rgba(0, 0, 0, 0)",
  );
  expect(await studentLayout(page)).toEqual(initialLayout);
  const prompt = choice.getByRole("status");
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(prompt).toBeInViewport({ ratio: 1 });
    const box = (await prompt.boundingBox())!;
    expect(box.y + box.height).toBeLessThan((await stag.boundingBox())!.y);
    const card = (await choice.boundingBox())!;
    expect(box.x + box.width / 2).toBeCloseTo(card.x + card.width / 2, 0);
    await expect(prompt).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
  await page.setViewportSize({ width: 390, height: 740 });
  const border = choice.locator(".ev-memo-revision-border");
  await expect(prompt).toHaveCSS("color", "rgb(35, 128, 101)");
  await expect(border).toHaveCSS("animation-iteration-count", "3");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(border).toHaveCSS("animation-name", "none");
  await expect(prompt).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await choice.screenshot({
    path: testInfo.outputPath("demo-eligible-390.png"),
    animations: "disabled",
  });
  await stag.click();
  await expect(choice.getByRole("status")).toHaveText("Choice received.");
  await expect(payoff).toHaveText(
    "Block 1 · Round 10 Your choice was Hare, payoff 3",
  );
  await expect(lock).toBeVisible();
  expect(await studentLayout(page)).toEqual(initialLayout);
  await expect(
    page.getByRole("button", { name: "Stag", exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => {
    document.body.dataset.demoDraw = "0";
  });
  await page.clock.fastForward(6000);
  await expect(page.getByText(/Round 12\/120/)).toBeVisible();
  await expect(payoff).toHaveText(
    /Block 1 · Round 11 Your choice was Stag, payoff \d/,
  );
  await expect(
    choice.getByText("Not selected. Previous choice carries over."),
  ).toBeVisible();
  expect(await studentLayout(page)).toEqual(initialLayout);
  await expect(
    page.getByRole("button", { name: "Hare", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "View teacher screen" }).click();
  await expect(page.getByText("Pair outcomes", { exact: true })).toHaveCount(0);
  const row = await expectTeacherStats(page, 11, [
    "30/150",
    "30",
    "0",
    "150/150",
  ]);
  await expect(row.getByRole("meter")).toHaveCount(2);
  await expect(row.getByRole("cell").nth(5)).toHaveText("—");
  await expect(row.getByRole("cell").nth(6)).toHaveText("0.7% (1/150)");
  for (const [lang, headers] of [
    ["ja", ["鹿 → 兎", "兎 → 鹿"]],
    ["zh-CN", ["鹿 → 兔", "兔 → 鹿"]],
  ] as const) {
    await language.selectOption(lang);
    for (const name of headers)
      await expect(
        page.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
  }
  await language.selectOption("en");
  await expectTeacherStats(page, 1, ["0/150", "0", "0", "150/150"]);

  await page.getByRole("button", { name: "View student screen" }).click();
  await page.clock.fastForward((121 - 12) * 6000);
  await expect(page.getByText(/Block 2\/3.*Round 1\/120/)).toBeVisible();
  await expect(page.locator(".ev-memo-feedback")).toHaveCount(0);
  await expect(page.locator(".ev-memo-feedback figure")).toHaveCount(0);
  await expect(payoff).toHaveText(
    /Block 1 · Round 120 Your choice was (Hare|Stag), payoff \d/,
  );
  expect(await studentLayout(page)).toEqual(initialLayout);
  await page.clock.fastForward(25 * 6000);
  await expect(page.getByText(/Block 2\/3.*Round 26\/120/)).toBeVisible();
  await expect(payoff).toHaveText(
    /Block 2 · Round 25 Your choice was (Hare|Stag), payoff \d/,
  );
  await page.getByRole("button", { name: "View teacher screen" }).click();
  await page
    .getByRole("combobox", { name: "Group", exact: true })
    .selectOption("5");
  await expect(
    page.getByRole("table", { name: "Round results" }).getByRole("row"),
  ).toHaveCount(22);
  await checkTeacherViewport(page);
});

test("memo v3 demo validates free-form durations and restores the locked setting", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/evolution/demo");
  const language = page.getByRole("banner").getByRole("combobox");
  await language.selectOption("en");
  const mode = page.getByRole("combobox", { name: "Game", exact: true });
  await mode.selectOption("memo");
  const duration = page.getByRole("spinbutton", { name: "Decision time (s)" });
  const scoring = page.getByRole("combobox", { name: "Scoring method" });
  const history = page.getByRole("combobox", { name: "History chart" });
  await expect(scoring).toHaveValue("group-average");
  await expect(history).toHaveValue("hide");
  await scoring.selectOption("random-pair");
  await history.selectOption("show");
  const alert = page.locator(".ev-setup").getByRole("alert");
  const create = page.getByRole("button", { name: "Create demo" });
  await expect(duration).toHaveValue("5");
  for (const [value, error] of [
    ["", "Enter a decision time."],
    ["0", "Decision time must be greater than zero."],
    ["-1.5", "Decision time must be greater than zero."],
    ["1.500000000000000001", /cannot be timed exactly/],
    ["1e20", /cannot be timed exactly/],
  ] as const) {
    await duration.fill(value);
    await create.click();
    await expect(duration).toBeFocused();
    await expect(duration).toHaveAttribute("aria-invalid", "true");
    await expect(alert).toHaveText(error);
  }
  await duration.fill("");
  await duration.press("e");
  await create.click();
  await expect(alert).toHaveText(
    "Enter the decision time as a number of seconds.",
  );
  await duration.fill("7");
  await page.getByLabel("Block order").selectOption("large-first");
  await page.getByLabel("Starting condition allocation").selectOption("hare");
  await expect(duration).toHaveValue("7");
  for (const [lang, name] of [
    ["ja", "回答時間（秒）"],
    ["zh-CN", "作答时间（秒）"],
    ["en", "Decision time (s)"],
  ] as const) {
    await language.selectOption(lang);
    const field = page.getByRole("spinbutton", { name });
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 740 });
      expect(
        await field.evaluate((input) => {
          const label = (input as HTMLInputElement).labels![0];
          return (
            label.scrollWidth <= label.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth
          );
        }),
      ).toBe(true);
    }
  }
  await create.click();
  await expect(
    page.getByText(
      /Decision time \(s\) 7.*Random pair within the group.*History chart Show/,
    ),
  ).toBeVisible();
  await expect(duration).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByText(
      /Decision time \(s\) 7.*Random pair within the group.*History chart Show/,
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to setup" }).click();
  await expect(duration).toHaveValue("7");
  await expect(scoring).toHaveValue("random-pair");
  await expect(history).toHaveValue("show");
  await duration.fill("1.5");
  await page.clock.install();
  await create.click();
  await expect(
    page.getByText(/Decision time \(s\) 1.5.*Random pair within the group/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close admission" }).click();
  await page.getByRole("button", { name: "Confirm and start" }).click();
  await expect(page.locator(".timers progress")).toHaveAttribute("max", "1.5");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /JSON/ }).click(),
  ]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const output = JSON.parse(Buffer.concat(chunks).toString());
  expect(output.settings.memoAnswerSeconds).toBe("1.5");
  expect(output.settings.feedbackSeconds).toBe(1);
  expect(output.settings.memoScoring).toBe("random-pair");
  expect(output.settings.memoShowHistory).toBe(true);
  expect(output.rows[0].opponent).toBeTruthy();
  expect(output.rows[0].deadline - output.rows[0].openedAt).toBe(1500);
  await page.getByRole("button", { name: "View student screen" }).click();
  await page.clock.fastForward(2500);
  const chart = page.locator(".ev-memo-feedback");
  await expect(chart.getByRole("img", { name: /Round 1:/ })).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Prior group hare share" }),
  ).toHaveCount(0);
});

test("H5 demo reports both transitions for the complete ring", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/evolution/demo");
  await page.clock.install();
  await page.getByRole("banner").getByRole("combobox").selectOption("en");
  await page
    .getByRole("combobox", { name: "Game", exact: true })
    .selectOption("neighbors");
  await page.getByRole("button", { name: "Create demo" }).click();
  await page.getByRole("button", { name: "Close admission" }).click();
  await page.getByRole("button", { name: "Confirm and start" }).click();
  const results = page.getByRole("table", { name: "Round results" });
  await expect(
    results.getByRole("columnheader", { name: "Stag → Hare" }),
  ).toBeVisible();
  await expect(
    results.getByRole("columnheader", { name: "Hare → Stag" }),
  ).toBeVisible();
  await expect(
    results.getByRole("columnheader", { name: "Total payoff" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Group", exact: true }),
  ).toHaveCount(0);
  await page.clock.fastForward(15_000);
  const cells = results
    .getByRole("row")
    .filter({
      has: page.getByRole("rowheader", { name: "2", exact: true }),
    })
    .getByRole("cell");
  await expect(cells.filter({ hasText: "0% (0/150)" })).toHaveCount(1);
});

test("memo v3 formal teacher and student use normal entries with a 150-seat synthetic roster", async ({
  page,
  browser,
  baseURL,
  playwright,
}, testInfo) => {
  await signInTeacher(page.request);
  await page.goto("/teacher?experiment=evolution");
  await page.getByRole("banner").getByRole("combobox").selectOption("en");
  const mode = page.getByRole("combobox", { name: "Game", exact: true });
  await mode.selectOption({ label: "Stag Hunt: Neighbors" });
  await expect(mode).toHaveValue("neighbors");
  await expect(page.getByLabel("Decision time (s)")).toHaveCount(0);
  await expect(page.getByLabel("Block order")).toHaveCount(0);
  await mode.selectOption("memo");
  await expect(page.getByLabel("Decision time (s)")).toHaveValue("5");
  for (const [value, code] of [
    [undefined, "memoAnswerRequired"],
    ["", "memoAnswerRequired"],
    ["abc", "memoAnswerNumber"],
    [0, "memoAnswerNumber"],
    ["0", "memoAnswerPositive"],
    ["-1.5", "memoAnswerPositive"],
    ["1.500000000000000001", "memoAnswerPrecision"],
  ] as const) {
    const response = await page.request.post("/api/evolution/rooms", {
      data: {
        title: "Invalid",
        password: "review-password",
        settings: { ...memoDefaults(), memoAnswerSeconds: value },
      },
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).code).toBe(code);
  }
  await mode.selectOption("coordination");
  await expect(
    page.getByRole("table", { name: "Payoff matrix" }),
  ).toBeVisible();
  await expect(page.getByLabel("Feedback time (s)")).toHaveValue("8");
  await mode.selectOption("memo");
  await expect(
    page.getByText("Your score for the round is the average of those points."),
  ).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Scoring method" })
    .selectOption("random-pair");
  await page.getByLabel("Room title").fill("Synthetic Memo v3");
  await page.getByLabel("Room password").fill("review-password");
  await page.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z2-9]{6}\?entry=teacher/);
  await expect(
    page.getByRole("button", { name: "Close admission" }),
  ).toBeDisabled();
  await expect(
    page.getByText("Close admission when 150 participants have joined."),
  ).toBeVisible();
  await expect(page.getByLabel("Independent groups")).toHaveCount(0);

  const code = new URL(page.url()).pathname.split("/").pop()!;
  const studentContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 740 },
  });
  const synthetic = await playwright.request.newContext({ baseURL });
  try {
    const student = await studentContext.newPage();
    await student.goto("/?code=" + code);
    await student.locator('input[name="nickname"]').fill("Browser");
    await student.locator('input[name="pin"]').fill("1234");
    await student.getByRole("button", { name: "入室する" }).click();
    await expect(student).toHaveURL(/\/room\//);
    await student.getByRole("banner").getByRole("combobox").selectOption("en");
    await expect(
      student.getByRole("heading", { name: "Admission open" }).first(),
    ).toBeVisible();
    await expect(
      student.getByRole("button", { name: "Rules", exact: true }),
    ).toHaveCount(0);

    for (let i = 1; i < 150; i++) {
      const joined = await synthetic.post(`/api/rooms/${code}/join`, {
        data: { nickname: `Seat${i}`, pin: "1234" },
      });
      expect(
        joined.ok(),
        `Admission of synthetic seat ${i}, HTTP ${joined.status()}`,
      ).toBe(true);
      await joined.dispose();
    }
    await page.getByRole("button", { name: "Close admission" }).click();
    await page.getByRole("button", { name: "Confirm and start" }).click();
    await expect(student.getByText(/Round 1\/120/)).toBeVisible();
    const countdown = student.getByRole("timer", { name: "Remaining" });
    const initialLayout = await studentLayout(student);
    await expect(
      student.getByText(/Your whole group plays (Hare|Stag) in rounds 1–10\./),
    ).toBeVisible();
    await expect(
      student.getByText("Decisions open", { exact: true }),
    ).toHaveCount(0);
    await expect(
      student.getByRole("button", { name: "Hare", exact: true }),
    ).toBeDisabled();
    await expect(countdown).toHaveText("00:00");
    await expect(student.getByText(/Round 2\/120/)).toBeVisible();
    await expect(student.locator(".ev-memo-feedback")).toHaveCount(0);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    const outcome = student.locator(".ev-memo-round-payoff");
    await expect(outcome).toHaveText(
      /Block 1 · Round 1 Your choice was (Stag, payoff 4|Hare, payoff 3)/,
    );
    const previousOutcome = await outcome.innerText();
    await student.reload();
    await expect(outcome).toHaveText(previousOutcome);
    expect(await studentLayout(student)).toEqual(initialLayout);
    await checkStudentViewport(student, testInfo, "formal");
    await expect(
      student.getByRole("heading", { name: "Rules", exact: true }),
    ).toHaveCount(0);
    await expect(
      student.getByText("Only those selected can change their choice"),
    ).toHaveCount(0);
    const settled = await expectTeacherStats(page, 1, [
      "0/150",
      "0",
      "0",
      "150/150",
    ]);
    await expect(settled.getByRole("meter")).toHaveCount(2);
    await expect(settled.getByRole("cell").nth(5)).toHaveText("—");
    await expect(settled.getByRole("cell").nth(6)).toHaveText("—");
    await expect(
      page.getByRole("combobox", { name: "Group", exact: true }),
    ).toHaveValue("0");
    await page
      .getByRole("combobox", { name: "Group", exact: true })
      .selectOption("15");
    await expectTeacherStats(page, 1, ["0/10", "0", "0", "10/10"]);
    const output = await page.request.get(
      `/api/rooms/${code}/evolution/export?format=json`,
    );
    await expect(output).toBeOK();
    const { settings, rows } = await output.json();
    expect(settings.memoAnswerSeconds).toBe("5");
    expect(settings.memoScoring).toBe("random-pair");
    expect(settings.memoShowHistory).toBe(false);
    expect(
      rows
        .filter((row: { round: number }) => row.round === 1)
        .every(
          (row: { opponent: string; opponentChoice: number; pay: string }) =>
            row.opponent && row.opponentChoice !== null && row.pay !== null,
        ),
    ).toBe(true);
    const delivered = rows.find(
      (row: {
        round: number;
        feedbackHare: number | null;
        feedbackServedAt: number | null;
      }) =>
        row.round === 2 &&
        row.feedbackHare === null &&
        row.feedbackServedAt !== null,
    );
    expect(delivered.groupSize).toBe(10);
    expect(delivered.eligible).toBe(false);
    expect(delivered.feedbackGroupSize).toBeNull();
    await checkTeacherViewport(page);
  } finally {
    await synthetic.dispose();
    await studentContext.close();
  }
});
