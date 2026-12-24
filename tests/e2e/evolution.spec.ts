import { approveStart } from "./helpers/safe-start";
import { test, expect, type Page } from "@playwright/test";
import { enterTeacherPage, signInTeacher } from "./helpers/teacher-login";
import { expectEndButton } from "./helpers/end-experiment";
import { expectCopiedJoinLink } from "./helpers/copy-join-link";
import { defaults } from "../../src/experiments/evolution/settings";
import type { View } from "../../src/experiments/evolution/views";

async function setDemand(page: Page, value: number) {
  const slider = page.getByRole("slider", { name: "Demand" });
  await expect(slider).toBeFocused();
  await expect(slider).toHaveAttribute("aria-valuetext", "Not selected");
  await slider.press("End");
  await expect(slider).toHaveValue("1");
  await slider.press("ArrowLeft");
  await expect(slider).toHaveValue("0.999");
  await slider.fill(String(value));
  await expect(slider).toHaveValue(String(value));
  await expect(
    page.getByRole("button", { name: "Submit demand" }),
  ).toBeEnabled();
  await page.keyboard.press("Enter");
}

async function clockPosition(page: Page, name?: string) {
  const timer = page.getByRole("timer", { name, exact: true });
  await expect(timer).toBeVisible();
  const { x, y } = (await timer.boundingBox())!;
  return { x, y };
}

async function fit(page: Page) {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Page overflow at " + width,
    ).toBe(true);
    const overflow = await page
      .locator(
        "main button:visible, main .button:visible, .ev-demo-bar button:visible, header .button:visible, .experiment-card h2:visible",
      )
      .evaluateAll((els) =>
        els
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.textContent),
      );
    expect(overflow, "Control overflow at " + width).toEqual([]);
  }
}

for (const demo of [true, false]) {
  test(`SEG ${demo ? "demo" : "formal"} setup describes numeric ranges and field errors`, async ({
    page,
  }) => {
    await signInTeacher(page.request);
    await page.goto(demo ? "/evolution/demo" : "/teacher?experiment=evolution");
    const form = page.locator(".ev-setup");
    const language = page.locator("header select").first();
    await language.selectOption("en");

    for (const [field, range] of [
      ["Independent groups", "1–32"],
      ["Rounds", "1–10,000"],
      ["Decision time (s)", "5–600"],
      ["Feedback time (s)", "3–120"],
      ...(demo ? [["Demo participants", "2–5,000"]] : []),
    ]) {
      await expect(
        form.getByRole("spinbutton", { name: field, exact: true }),
      ).toHaveAccessibleDescription(`Input range: ${range}`);
      await expect(
        form.getByText(`Input range: ${range}`, { exact: true }),
      ).toHaveCSS("color", "rgb(106, 114, 135)");
    }

    const feedback = form.getByRole("spinbutton", {
      name: "Feedback time (s)",
      exact: true,
    });
    const alert = form.getByRole("alert");
    await feedback.fill("2");
    await expect(alert).toHaveCount(0);
    await feedback.press("Tab");
    await expect(alert).toHaveText("Feedback time (s) must be at least 3.");
    await expect(feedback).toHaveAttribute("aria-invalid", "true");
    await feedback.fill("121");
    await feedback.press("Enter");
    await expect(alert).toHaveText("Feedback time (s) must be at most 120.");
    await expect(feedback).toBeFocused();
    await language.selectOption("ja");
    await expect(alert).toHaveText(
      "「結果表示（秒）」は120以下にしてください。",
    );
    await language.selectOption("zh-CN");
    await expect(alert).toHaveText("「反馈时间（秒）」不能大于 120。");
    await form
      .getByRole("spinbutton", { name: "反馈时间（秒）", exact: true })
      .fill("3");
    await expect(alert).toHaveCount(0);

    await language.selectOption("en");
    const rounds = form.getByRole("spinbutton", {
      name: "Rounds",
      exact: true,
    });
    await rounds.fill("1.5");
    await rounds.press("Tab");
    await expect(alert).toHaveText("Rounds must be a whole number.");
    await rounds.fill("");
    await rounds.press("Tab");
    await expect(alert).toHaveText("Enter a value for Rounds.");
    await rounds.fill("10000");
    await expect(alert).toHaveCount(0);

    await expect(
      form.getByText("Input format: integer, decimal, or fraction"),
    ).toBeVisible();
    await form.getByRole("combobox").first().selectOption("demand");
    const step = form.getByRole("combobox", {
      name: "Demand step",
      exact: true,
    });
    await expect(step).toHaveAccessibleDescription("");
    await expect(step.locator("option")).toHaveText([
      "0.1",
      "0.01",
      "0.005",
      "0.001",
    ]);
    await fit(page);
  });
}

test("a settled SEG pair waits for room-wide feedback and the next round", async ({
  page,
  browser,
  baseURL,
}) => {
  await signInTeacher(page.request);
  const created = await page.request.post("/api/evolution/rooms", {
    data: {
      title: "Shared round clock",
      password: "review-password",
      settings: {
        ...defaults("coordination"),
        groups: 2,
        rounds: 2,
        seconds: 10,
        feedbackSeconds: 6,
      },
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const control = `/api/rooms/${code}/evolution?session=teacher`;
  const participant = `/api/rooms/${code}/evolution?session=student`;
  const contexts = await Promise.all(
    Array.from({ length: 4 }, () =>
      browser.newContext({ baseURL, viewport: { width: 320, height: 844 } }),
    ),
  );
  try {
    for (const [i, context] of contexts.entries()) {
      await expect(
        await context.request.post(`/api/rooms/${code}/join`, {
          data: {
            studentId: `Seat ${i + 1}`,
            nickname: "Classmate",
            pin: "1234",
          },
        }),
      ).toBeOK();
    }
    await expect(
      await page.request.post(control, { data: { kind: "close" } }),
    ).toBeOK();
    async function view(context: (typeof contexts)[number]) {
      const response = await context.request.get(participant);
      await expect(response).toBeOK();
      return (await response.json()) as Extract<View, { role: "student" }>;
    }
    const groups = await Promise.all(
      contexts.map(async (context) => (await view(context)).group),
    );
    const early = contexts.filter((_, i) => groups[i] === groups[0]);
    const late = contexts.filter((_, i) => groups[i] !== groups[0]);
    expect([early.length, late.length]).toEqual([2, 2]);
    const screens = await Promise.all(
      early.map(async (context, i) => {
        await context.addInitScript(() =>
          localStorage.setItem("evolution-language", "zh-CN"),
        );
        const screen = await context.newPage();
        if (i === 1) await screen.setViewportSize({ width: 1440, height: 900 });
        await screen.goto(`/room/${code}`);
        return screen;
      }),
    );
    await expect(
      await page.request.post(control, { data: { kind: "start" } }),
    ).toBeOK();
    const clocks = await Promise.all(
      screens.map((screen) => clockPosition(screen, "剩余")),
    );
    async function submit(context: (typeof contexts)[number], choice: number) {
      await expect(
        await context.request.post(participant, {
          data: { kind: "choose", round: 1, choice },
        }),
      ).toBeOK();
    }
    await Promise.all([
      ...early.map((context) => submit(context, 0)),
      submit(late[0], 1),
    ]);
    for (const [i, screen] of screens.entries()) {
      await expect(
        screen.getByRole("heading", { name: "等待其他配对完成" }),
      ).toBeVisible();
      expect(await clockPosition(screen, "距作答截止")).toEqual(clocks[i]);
      await expect(screen.getByRole("timer", { name: "距下一轮" })).toHaveCount(
        0,
      );
      await expect(screen.locator(".ev-matrix-result")).toBeVisible();
      await expect(screen.locator(".session-phase strong")).toHaveText(
        "轮次 1/2",
      );
      expect(
        await screen.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await Promise.all(
      screens.map(async (screen, i) => {
        expect(await clockPosition(screen, "距下一轮")).toEqual(clocks[i]);
        await expect(
          screen.getByRole("heading", { name: "等待其他配对完成" }),
        ).toHaveCount(0);
        await expect(screen.locator(".session-phase strong")).toHaveText(
          "轮次 1/2",
        );
      }),
    );
    const [answered, timedOut] = await Promise.all(late.map(view));
    expect(answered.current).toMatchObject({
      choice: 1,
      status: "unmatched",
      pay: null,
    });
    expect(timedOut.current).toMatchObject({
      choice: null,
      status: "timeout",
      pay: null,
    });
    await Promise.all(
      screens.map((screen) =>
        expect(screen.locator(".session-phase strong")).toHaveText("轮次 2/2"),
      ),
    );
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("Nash demo automatically submits the latest slider value at the cutoff", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.clock.install();
  await page.goto("/evolution/demo");
  await page.getByRole("banner").getByLabel("表示言語").selectOption("en");
  await page
    .getByRole("combobox", { name: "Game", exact: true })
    .selectOption("demand");
  await page.getByLabel("Decision time (s)").fill("5");
  await page.getByRole("button", { name: "Create demo" }).click();
  await page.getByRole("button", { name: "Close admission" }).click();
  approveStart(page);
  await page.getByRole("button", { name: "Confirm and start" }).click();
  await page.getByRole("button", { name: "View student screen" }).click();
  const slider = page.getByRole("slider", { name: "Demand" });
  await slider.press("Home");
  await slider.press("ArrowRight");
  await slider.press("ArrowRight");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("0.3");
  await page
    .getByRole("button", { name: "Pause", exact: true })
    .first()
    .click();
  await expect(page.locator(".student-change")).toContainText("paused");
  await page
    .getByRole("button", { name: "Resume", exact: true })
    .first()
    .click();
  await expect(page.locator(".student-change")).toContainText("resumed");
  await expect(slider).toHaveValue("0.3");
  await expect(
    page.getByRole("heading", { name: "Submitted · waiting" }),
  ).toHaveCount(0);
  await page.clock.fastForward(6_000);
  await expect(page.locator(".ev-payoffs dd").first()).toHaveText("0.3");
  await expect(page.getByRole("slider")).toHaveCount(0);
});

test("formal Nash saves each slider draft and submits it at the server cutoff", async ({
  page,
  browser,
  baseURL,
}) => {
  await signInTeacher(page.request);
  const created = await page.request.post("/api/evolution/rooms", {
    data: {
      title: "Nash deadline",
      password: "review-password",
      settings: { ...defaults("demand"), seconds: 7, rounds: 1 },
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const route = `/api/rooms/${code}/evolution`;
  const contexts = await Promise.all([
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
  ]);
  try {
    const students = await Promise.all(
      contexts.map(async (context, index) => {
        await expect(
          await context.request.post(`/api/rooms/${code}/join`, {
            data: {
              studentId: `Nash ${index}`,
              nickname: "Classmate",
              pin: "1234",
            },
          }),
        ).toBeOK();
        const screen = await context.newPage();
        await screen.goto(`/room/${code}`);
        await screen
          .getByRole("banner")
          .getByLabel("表示言語")
          .selectOption("en");
        return screen;
      }),
    );
    for (const kind of ["close", "start"])
      await expect(
        await page.request.post(route + "?session=teacher", { data: { kind } }),
      ).toBeOK();
    await Promise.all(
      students.map(async (screen, index) => {
        const slider = screen.getByRole("slider", { name: "Demand" });
        const saved = screen.waitForResponse(
          (response) =>
            response.url().includes(route) &&
            response.request().method() === "POST",
        );
        await slider.fill(index === 0 ? "0.4" : "0.6");
        expect(await (await saved).json()).toEqual({ saved: true });
        await expect(
          screen.getByRole("heading", { name: "Submitted · waiting" }),
        ).toHaveCount(0);
      }),
    );
    const control = async (kind: string) => {
      const teacherUrl = route + "?session=teacher";
      const { revision } = await (await page.request.get(teacherUrl)).json();
      await expect(
        await page.request.post(teacherUrl, {
          data: { kind, phase: "playing", round: 1, revision },
        }),
      ).toBeOK();
    };
    await control("pause");
    await expect(students[0].locator(".student-change")).toContainText(
      "paused",
    );
    await students[0].reload();
    await expect(
      students[0].getByRole("slider", { name: "Demand" }),
    ).toHaveValue("0.4");
    await control("resume");
    await expect(students[0].locator(".student-change")).toContainText(
      "resumed",
    );
    await expect(
      students[0].getByRole("slider", { name: "Demand" }),
    ).toHaveValue("0.4");
    await expect(students[0].locator(".ev-payoffs dd").first()).toHaveText(
      "0.4",
    );
    await expect(students[1].locator(".ev-payoffs dd").first()).toHaveText(
      "0.6",
    );
    const exported = await page.request.get(route + "/export?format=json");
    await expect(exported).toBeOK();
    expect(
      (await exported.json()).rows.map(
        (row: { submissionSource: string }) => row.submissionSource,
      ),
    ).toEqual(["deadline", "deadline"]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("1000-round Nash demo starts blank and confirms a touch selection", async ({
  browser,
  baseURL,
}, info) => {
  const context = await browser.newContext({
    baseURL,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.goto("/evolution/demo");
    await enterTeacherPage(page);
    await page.getByRole("banner").getByLabel("表示言語").selectOption("en");
    await page
      .getByRole("combobox", { name: "Game", exact: true })
      .selectOption("demand");
    await expect(
      page.getByRole("combobox", { name: "Demand step" }),
    ).toHaveValue("0.1");
    await page.getByLabel("Rounds", { exact: true }).fill("1000");
    await page.getByRole("button", { name: "Create demo" }).click();
    await page.getByRole("button", { name: "Close admission" }).click();
    approveStart(page);
    await page.getByRole("button", { name: "Confirm and start" }).click();
    await page.getByRole("button", { name: "View student screen" }).click();
    await expect(page.locator(".ev-round-progress")).toHaveAttribute(
      "max",
      "1000",
    );
    await expect(page.locator(".round-step")).toHaveCount(0);
    const slider = page.getByRole("slider", { name: "Demand" });
    const submit = page.getByRole("button", { name: "Submit demand" });
    await expect(page.getByRole("spinbutton", { name: "Demand" })).toHaveCount(
      0,
    );
    await expect(slider).toHaveAttribute("step", "0.1");
    await expect(slider).toHaveAttribute("aria-valuetext", "Not selected");
    await expect(slider).toHaveCSS("--thumb-opacity", "0");
    await expect(submit).toBeDisabled();
    await slider.press("Enter");
    await expect(slider).toHaveAttribute("aria-valuetext", "Not selected");
    await expect(submit).toBeDisabled();
    await page.screenshot({ path: info.outputPath("nash-blank-phone.png") });
    await page.setViewportSize({ width: 320, height: 844 });
    expect(
      await page
        .locator(".ev-account")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    const { width, height } = (await slider.boundingBox())!;
    await slider.tap({ position: { x: 1, y: Math.floor(height / 2) } });
    await expect(slider).toHaveAttribute("aria-valuetext", "0");
    await expect(submit).toBeEnabled();
    await slider.tap({
      position: { x: Math.floor(width * 0.3), y: Math.floor(height / 2) },
    });
    await expect(slider).toHaveValue("0.3");
    await expect(slider).toHaveCSS("--thumb-opacity", "1");
    await slider.press("ArrowRight");
    await expect(slider).toHaveValue("0.4");
    await expect(page.locator(".ev-demand-current span")).toHaveText("0.4");
    await expect(slider).toHaveCSS("outline-style", "solid");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(submit).toBeDisabled();
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    await expect(slider).toHaveValue("0.4");
    await expect(submit).toBeEnabled();
    await page.screenshot({ path: info.outputPath("nash-selected-phone.png") });
    await submit.tap();
    await expect(slider).toHaveCount(0);
    await expect(page.locator(".ev-payoffs dd").first()).toHaveText("0.4");
  } finally {
    await context.close();
  }
});
for (const mode of ["coordination", "demand"] as const)
  test(
    mode +
      " runs through admission, private decisions, settlement and teacher download",
    async ({ page, browser, baseURL }, info) => {
      await page.goto("/teacher");
      await enterTeacherPage(page);
      await fit(page);
      await page
        .getByRole("link", { name: /Stochastic Evolutionary Games/ })
        .click();
      await page.getByRole("banner").getByLabel("表示言語").selectOption("en");
      await expect(page.locator("form").getByLabel("Language")).toHaveCount(0);
      await page
        .getByRole("combobox", { name: "Game", exact: true })
        .selectOption(mode);
      await page.getByLabel("Room title").fill("Review " + mode);
      await page
        .getByLabel("Rounds", { exact: true })
        .fill(mode === "demand" ? "2" : "1");
      await page.getByLabel("Decision time (s)").fill("90");
      await page.getByLabel("Feedback time (s)").fill("3");
      await page.getByLabel("Room password").fill("review-password");
      await expect(page.getByText("Preview", { exact: true })).toHaveCount(0);
      if (mode === "demand") {
        await page
          .getByRole("combobox", { name: "Demand step" })
          .selectOption("0.001");
        await page.getByLabel("Rounds", { exact: true }).fill("10000");
        await expect(
          page.getByRole("button", { name: "Create room" }),
        ).toBeEnabled();
        await page.getByLabel("Rounds", { exact: true }).fill("2");
        await expect(page.getByText("0–1", { exact: true })).toBeVisible();
      } else {
        const matrix = page.getByRole("table", { name: "Payoff matrix" });
        const validation = page.locator("form.ev-setup").getByRole("alert");
        await expect(matrix.getByRole("textbox")).toHaveCount(8);
        await page.getByLabel("Choice 1", { exact: true }).fill("Pine");
        await expect(
          matrix.getByRole("rowheader", { name: "Pine" }),
        ).toBeVisible();
        await expect(
          matrix.getByRole("columnheader", { name: "Pine" }),
        ).toBeVisible();
        const rowPay = matrix.getByLabel("Pine / Hare / Row", { exact: true });
        await rowPay.fill("1/0");
        await expect(validation).toHaveText(/eight valid payoffs/);
        await expect(
          page.getByRole("button", { name: "Create room" }),
        ).toBeDisabled();
        await rowPay.fill("-1/3");
        await matrix.getByLabel("Pine / Hare / Column").fill("1.5");
        await expect(validation).toHaveCount(0);
        await matrix.screenshot({
          path: info.outputPath("formal-payoff-matrix.png"),
        });
      }
      await fit(page);
      await page.getByRole("button", { name: "Create room" }).click();
      await expect(page).toHaveURL(/\/room\/[A-Z2-9]{6}\?entry=teacher/);
      const code = new URL(page.url()).pathname.split("/").pop()!;
      const joinUrl = await expectCopiedJoinLink(
        page,
        "/?code=" + code,
        "Copy join link",
        "Link copied",
      );
      if (mode === "coordination") {
        const language = page.getByRole("banner").getByRole("combobox");
        await language.selectOption("ja");
        await expect(
          page.getByRole("button", { name: "参加リンクをコピー", exact: true }),
        ).toBeVisible();
        await fit(page);
        await page.setViewportSize({ width: 320, height: 900 });
        await page.locator(".ev-panel .ev-heading").screenshot({
          path: info.outputPath("join-link-mobile.png"),
        });
        await language.selectOption("zh-CN");
        // Simulate a browser without clipboard access, then retry with the real API.
        await page.evaluate(() =>
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: undefined,
          }),
        );
        const copy = page.getByRole("button", {
          name: "复制入室链接",
          exact: true,
        });
        await copy.click();
        const manual = page.getByRole("textbox", { name: "手动复制链接" });
        await expect(manual).toHaveValue(joinUrl);
        await manual.focus();
        expect(
          await manual.evaluate((e: HTMLInputElement) =>
            e.value.slice(e.selectionStart!, e.selectionEnd!),
          ),
        ).toBe(joinUrl);
        await page.evaluate(() =>
          Reflect.deleteProperty(navigator, "clipboard"),
        );
        await expectCopiedJoinLink(
          page,
          "/?code=" + code,
          "复制入室链接",
          "已复制",
        );
        await expect(manual).toHaveCount(0);
        await language.selectOption("en");
      }
      await expect(
        page.getByRole("button", { name: "Close admission" }),
      ).toBeDisabled();
      const contexts = await Promise.all([
        browser.newContext({ baseURL }),
        browser.newContext({ baseURL }),
      ]);
      try {
        const players = await Promise.all(contexts.map((c) => c.newPage()));
        for (const [i, p] of players.entries()) {
          await p.goto(joinUrl);
          await expect(p.locator('input[name="code"]')).toHaveValue(code);
          await p
            .getByLabel(/学籍番号/)
            .first()
            .fill("Play" + i);
          await p.locator('[name="nickname"]').fill("Classmate");
          await expect(p.locator('input[name="pin"]')).toHaveCount(0);
          await p.getByRole("button", { name: "入室する" }).click();
          await expect(p).toHaveURL(/\/room\//);
          const language = p.getByRole("banner").getByLabel("表示言語");
          await expect(language).toHaveValue("ja");
          await language.selectOption("en");
          await expect(p.getByText("Admission open").first()).toBeVisible();
          await expect(
            p.getByRole("button", { name: "Copy join link" }),
          ).toHaveCount(0);
          await p.getByRole("button", { name: "Rules", exact: true }).click();
          const rules = p.getByRole("dialog", { name: "Rules" });
          await expect(
            rules.getByRole("heading", {
              name:
                mode === "demand" ? "Nash demand game" : "Coordination game",
            }),
          ).toBeVisible();
          if (mode === "coordination") {
            const matrix = rules.getByRole("table", { name: "Payoff matrix" });
            await expect(matrix.getByRole("textbox")).toHaveCount(0);
            await expect(
              matrix.getByRole("row", { name: /^Pine/ }).getByRole("cell"),
            ).toHaveText(["(4, 4)", "(-1/3, 1.5)"]);
          }
          await rules
            .getByRole("button", { name: "Close", exact: true })
            .click();
        }
        await page.getByRole("button", { name: "Close admission" }).click();
        await expect(
          page.getByRole("heading", { name: "Ready to start" }),
        ).toBeVisible();
        approveStart(page);
        await page.getByRole("button", { name: "Confirm and start" }).click();
        await expectEndButton(page, "End experiment");
        await expect(
          mode === "demand"
            ? players[0].getByRole("slider", { name: "Demand" })
            : players[0].getByRole("button", { name: "Pine", exact: true }),
        ).toBeVisible();
        await expect(
          players[0].getByRole("button", { name: "Pause", exact: true }),
        ).toHaveCount(0);
        if (mode === "coordination") {
          const teacherClock = await clockPosition(page, "Remaining");
          await page
            .getByRole("button", { name: "Pause", exact: true })
            .click();
          await expect(
            players[0].getByRole("heading", { name: "Paused" }),
          ).toBeVisible();
          await expect(
            page.getByRole("heading", { name: "Paused" }),
          ).toBeVisible();
          expect(await clockPosition(page, "Remaining")).toEqual(teacherClock);
          await expect(
            players[0].getByRole("button", { name: "Pine", exact: true }),
          ).toBeDisabled();
          await page.reload();
          await page
            .getByRole("button", { name: "Resume", exact: true })
            .click();
          await page.getByRole("button", { name: "Advance 30 s" }).click();
          await page
            .getByRole("dialog")
            .getByRole("button", { name: "Advance 30 s" })
            .click();
          await expect(page.getByRole("timer")).toHaveText(
            /^(?:01:00|00:[0-5][0-9])$/,
          );
        }
        for (let n = 1; n <= (mode === "demand" ? 2 : 1); n++) {
          const [first, second] = players;
          if (mode === "demand") await setDemand(first, 0.333);
          else
            await first
              .getByRole("button", { name: "Pine", exact: true })
              .click();
          await expect(
            first.getByRole("heading", { name: "Submitted · waiting" }),
          ).toBeVisible();
          if (mode === "coordination") {
            await expect(
              first.getByRole("button", { name: "Pine", pressed: true }),
            ).toBeDisabled();
            await expect(first.locator(".ev-reference table")).toBeVisible();
            await expect(first.locator(".ev-matrix-result")).toHaveCount(0);
          }
          const privateView = await (
            await second.request.get(
              "/api/rooms/" + code + "/evolution?session=student",
            )
          ).json();
          expect(privateView.current.otherChoice).toBeNull();
          expect(privateView.current.choice).toBeNull();
          expect(privateView).not.toHaveProperty("seats");
          expect(
            (
              await second.request.get(
                "/api/rooms/" + code + "/evolution/export",
              )
            ).status(),
          ).toBe(401);
          await first.reload();
          await expect(
            first.getByRole("heading", { name: "Submitted · waiting" }),
          ).toBeVisible();
          if (n === 1) {
            await fit(first);
            await first.setViewportSize({ width: 390, height: 844 });
            await first.screenshot({
              path: info.outputPath(mode + "-student.png"),
              fullPage: true,
            });
          }
          if (mode === "demand") await setDemand(second, 0.667);
          else
            await second
              .getByRole("button", { name: "Hare", exact: true })
              .click();
          await expect(
            second.getByRole("heading", { name: "Settled", exact: true }),
          ).toBeVisible();
          if (mode === "coordination") {
            const secondIsRow = privateView.current.position === "row";
            const [firstResult, secondResult] = secondIsRow
              ? ["Peer 3 · You 0", "You 3 · Peer 0"]
              : ["You -1/3 · Peer 1.5", "Peer -1/3 · You 1.5"];
            for (const [student, result] of [
              [first, firstResult],
              [second, secondResult],
            ] as const) {
              const matrix = student.locator(".ev-reference table");
              await expect(
                matrix.getByRole("cell", { name: "Round outcome · " + result }),
              ).toBeVisible();
              await expect(matrix.locator("th.ev-matrix-axis")).toHaveCount(2);
            }
          }
        }
        await expect(
          page.getByRole("heading", { name: "Finished" }),
        ).toBeVisible();
        await fit(page);
        await page.screenshot({
          path: info.outputPath(mode + "-teacher.png"),
          fullPage: true,
        });
        const dl = page.waitForEvent("download");
        await page.getByRole("link", { name: "Responses CSV" }).click();
        expect((await dl).suggestedFilename()).toContain("responses.csv");
        const data = await (
          await page.request.get("/api/rooms/" + code + "/evolution/export")
        ).json();
        expect(data.rows).toHaveLength(mode === "demand" ? 4 : 2);
        if (mode === "demand") {
          expect(data.settings.demandStep).toBe("0.001");
          expect(data.rows.map((r: { pay: string }) => r.pay).sort()).toEqual([
            "333/1000",
            "333/1000",
            "667/1000",
            "667/1000",
          ]);
          expect(
            data.participants.map((p: { side: string }) => p.side).sort(),
          ).toEqual(["A", "B"]);
        } else {
          expect(data.settings.matrix).toEqual([
            [
              ["4", "4"],
              ["-1/3", "1.5"],
            ],
            [
              ["3", "0"],
              ["2", "2"],
            ],
          ]);
          const row = data.rows.find(
            (r: { position: string }) => r.position === "row",
          );
          expect([row.pay, row.opponentPay]).toEqual(
            row.choice === 0 ? ["-1/3", "3/2"] : ["3", "0"],
          );
        }
        expect(
          data.rows.every((r: { status: string }) => r.status === "settled"),
        ).toBe(true);
      } finally {
        await Promise.all(contexts.map((c) => c.close()));
      }
    },
  );

for (const mode of ["coordination", "demand"] as const)
  test(
    mode +
      " demo has automatic opponents, shared admission and a compact history",
    async ({ page }, info) => {
      await page.goto("/evolution/demo");
      await enterTeacherPage(page);
      await page.clock.install();
      const header = page.getByRole("banner");
      if (mode === "coordination") {
        const matrix = page.getByRole("table", { name: "利得表" });
        for (const width of [320, 390, 1204]) {
          await page.setViewportSize({ width, height: 900 });
          const bounds = await matrix.boundingBox();
          expect(bounds!.x).toBeGreaterThanOrEqual(0);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
          await matrix.screenshot({
            path: info.outputPath(`demo-payoff-matrix-${width}.png`),
          });
        }
      }
      await header.getByLabel("表示言語").selectOption("zh-CN");
      const bar = page.getByRole("region", { name: "演示工具栏" });
      const student = bar.getByRole("button", { name: "查看学生页面" });
      const teacher = bar.getByRole("button", { name: "查看教师页面" });
      const pause = bar.getByRole("button", { name: "暂停", exact: true });
      const resume = bar.getByRole("button", { name: "继续", exact: true });
      const fast = bar.getByRole("button", { name: "快进 30 秒" });
      const form = page.locator("form.ev-setup");
      await expect(form.getByLabel("显示语言")).toHaveCount(0);
      await expect(bar).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "查看学生页面" }),
      ).toHaveCount(0);
      await page.getByLabel("博弈模式").selectOption(mode);
      await expect(form.getByText("配置预览", { exact: true })).toHaveCount(0);
      if (mode === "coordination") {
        const matrix = form.getByRole("table", { name: "收益矩阵" });
        await expect(matrix.getByRole("textbox")).toHaveCount(8);
        await matrix.getByLabel("鹿 / 兔 / 行方").fill("2/3");
      }
      await page.getByLabel("演示人数").fill("8");
      await page.getByLabel("作答时限（秒）").fill("15");
      await page.getByLabel("反馈时间（秒）").fill("8");
      await page.getByLabel("轮数", { exact: true }).fill("25");
      await page.getByLabel("实验名称").fill("Review " + mode);
      await header.getByLabel("显示语言").selectOption("en");
      await expect(
        form.getByRole("combobox", { name: "Game", exact: true }),
      ).toHaveValue(mode);
      await expect(form.getByLabel("Demo participants")).toHaveValue("8");
      await expect(form.getByLabel("Room title")).toHaveValue("Review " + mode);
      if (mode === "coordination") {
        await expect(form.getByLabel("Stag / Hare / Row")).toHaveValue("2/3");
      }
      await header.getByLabel("Language").selectOption("zh-CN");
      await fit(page);
      await header.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath(mode + "-setup.png") });
      await page.getByRole("button", { name: "创建演示" }).click();
      await expect(
        page.getByRole("button", { name: "复制入室链接" }),
      ).toHaveCount(0);
      await expect(page.locator("main.ev-room > details")).toHaveCount(0);
      if (mode === "coordination")
        await page.screenshot({ path: info.outputPath("teacher-lobby.png") });
      await student.click();
      await expect(page.locator(".student-waiting-card")).toBeVisible();
      if (mode === "coordination") {
        await page.getByRole("button", { name: "规则", exact: true }).click();
        const matrix = page
          .getByRole("dialog")
          .getByRole("table", { name: "收益矩阵" });
        await expect(
          matrix.getByRole("cell", { name: "(2/3, 3)", exact: true }),
        ).toBeVisible();
        await expect(matrix.getByRole("textbox")).toHaveCount(0);
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "关闭" })
          .click();
      }
      await expect(page.locator("main.ev-room > details")).toHaveCount(0);
      if (mode === "coordination")
        await page.screenshot({ path: info.outputPath("student-lobby.png") });
      await expect(
        page.getByRole("heading", { name: "Review " + mode }),
      ).toBeVisible();
      await teacher.click();
      await expect(pause).toBeDisabled();
      await expect(fast).toBeDisabled();
      await expect(page.getByText(/模拟参与者\s*7/)).toBeVisible();
      await page.getByLabel("独立群体数").selectOption("2");
      await page.getByRole("button", { name: "启动截止计时" }).click();
      await page.getByRole("button", { name: "暂停截止计时" }).click();
      await page.getByRole("button", { name: "继续截止计时" }).click();
      await page.getByRole("button", { name: "重置截止计时" }).click();
      await page.getByRole("button", { name: "截止入室", exact: true }).click();
      await expect(page.locator(".ev-roster-seats span")).toHaveCount(8);
      await page.getByRole("button", { name: "重新开放入室" }).click();
      await page.getByRole("button", { name: "截止入室", exact: true }).click();
      await student.click();
      await expect(page.locator(".student-waiting-card")).toBeVisible();
      await teacher.click();
      await page.getByRole("button", { name: "确认并开始" }).click();
      await expect(
        page.getByRole("button", { name: "暂停", exact: true }),
      ).toHaveCount(1);
      const teacherClock = await clockPosition(page, "剩余");
      await pause.click();
      expect(await clockPosition(page, "剩余")).toEqual(teacherClock);
      const time = await page.getByRole("timer").innerText();
      await student.click();
      const roundColor = await page
        .locator('.round-strip [aria-current="step"] > span')
        .evaluate((step) => getComputedStyle(step).backgroundColor);
      await expect(resume).toHaveCSS("background-color", roundColor);
      await page.clock.fastForward(60_000);
      await expect(page.getByRole("timer")).toHaveText(time);
      const decision =
        mode === "demand"
          ? page.getByRole("slider", { name: "需求额" })
          : page.getByRole("button", { name: "鹿", exact: true });
      await expect(decision).toBeDisabled();
      await expect(fast).toBeDisabled();
      await resume.click();
      if (mode === "coordination")
        await page.setViewportSize({ width: 390, height: 844 });
      const boardLayout = () =>
        page.locator(".ev-play-column").evaluate((board) => {
          const origin = board.getBoundingClientRect();
          return Array.from(
            board.querySelectorAll(".ev-task button, .ev-reference table"),
            (child) => {
              const box = child.getBoundingClientRect();
              return [
                box.x - origin.x,
                box.y - origin.y,
                box.width,
                box.height,
              ];
            },
          );
        });
      const beforeChoice = mode === "coordination" ? await boardLayout() : null;
      const studentClock = await clockPosition(page, "剩余");
      if (mode === "demand") {
        const box = (await decision.boundingBox())!;
        await decision.click({
          position: { x: box.width * 0.6, y: box.height / 2 },
        });
        const slider = page.getByRole("slider");
        await expect(slider).toHaveValue("0.6");
        const range = (await slider.boundingBox())!;
        await page.mouse.move(
          range.x + range.width * 0.6,
          range.y + range.height / 2,
        );
        await page.mouse.down();
        await page.mouse.move(
          range.x + range.width * 0.7,
          range.y + range.height / 2,
          {
            steps: 5,
          },
        );
        await page.mouse.up();
        await expect(slider).toBeVisible();
        expect(Number(await slider.inputValue())).toBeGreaterThan(0.6);
        await page.keyboard.press("Enter");
      } else await decision.click();
      await expect(
        page.getByRole("heading", { name: "轮间反馈" }),
      ).toBeVisible();
      expect(await clockPosition(page, "距下一轮")).toEqual(studentClock);
      await pause.click();
      expect(await clockPosition(page, "距下一轮")).toEqual(studentClock);
      await expect(page.getByRole("heading", { name: "已结算" })).toBeVisible();
      if (mode === "coordination") {
        expect(await boardLayout()).toEqual(beforeChoice);
        await expect(decision).toBeDisabled();
        await expect(page.locator(".ev-matrix-result")).toBeVisible();
      }
      await expect(page.locator(".ev-payoffs dd").nth(1)).not.toHaveText("—");
      const payoffs = await page.locator(".ev-payoffs dd").allTextContents();
      const feedbackTime = await page.getByRole("timer").innerText();
      await teacher.click();
      await expect(resume).toBeEnabled();
      await expect(fast).toBeDisabled();
      await student.click();
      await page.clock.fastForward(120_000);
      await expect(page.locator(".round-step.active")).toHaveText("1");
      await expect(page.getByRole("timer")).toHaveText(feedbackTime);
      await expect(page.locator(".ev-payoffs dd")).toHaveText(payoffs);
      await page.screenshot({
        path: info.outputPath(mode + "-paused-feedback.png"),
      });
      await resume.click();
      await page.clock.fastForward(9_000);
      await expect(page.locator(".round-step.active")).toHaveText("2");
      if (mode === "demand")
        await expect(
          page.getByRole("slider", { name: "需求额" }),
        ).toHaveAttribute("aria-valuetext", "未选择");
      for (let i = 0; i < 10; i++)
        await page.getByRole("button", { name: "快进 30 秒" }).click();
      await fit(page);
      await page.setViewportSize({ width: 320, height: 640 });
      const history = page.getByRole("region", { name: "个人记录" });
      expect(await history.locator("tbody tr").count()).toBeGreaterThan(10);
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(
        await history.evaluate(
          (el) =>
            el.scrollHeight > el.clientHeight &&
            el.getBoundingClientRect().top + 65 < innerHeight,
        ),
      ).toBe(true);
      await page.setViewportSize({ width: 390, height: 844 });
      expect(
        await history.evaluate(
          (el) => el.getBoundingClientRect().top + 65 < innerHeight,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(mode + "-mobile-history.png"),
      });
      await page.getByRole("button", { name: "查看教师页面" }).click();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({ path: info.outputPath(mode + "-toolbar.png") });
      await (await expectEndButton(page, "结束实验")).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "结束实验" })
        .click();
      await expect(
        page.getByRole("heading", { name: "实验结束" }),
      ).toBeVisible();
      await expect(pause).toBeDisabled();
      await expect(fast).toBeDisabled();
      await bar.getByRole("button", { name: "返回配置" }).click();
      await expect(form.getByLabel("博弈模式")).toHaveValue(mode);
      await expect(bar).toHaveCount(0);
    },
  );
