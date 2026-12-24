import { test, expect, type Page } from "@playwright/test";
import { signInTeacher } from "./helpers/teacher-login";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
for (const variant of ["chen", "robot"] as const)
  for (const demo of [false, true]) {
    test(
      variant +
        (demo ? " demo" : " live") +
        " guards admission, can cancel before exposure and preserves a paused screen",
      async ({ browser, page, baseURL }, info) => {
        const second = await browser.newContext({ baseURL });
        try {
          const student = demo ? page : await second.newPage();
          await signInTeacher(page.request);
          const start = button(
            page,
            variant === "robot" ? "実験を開始" : "グループ分けして開始",
          );
          const prompts: string[] = [];
          page.on("dialog", async (dialog) => {
            prompts.push(dialog.message());
            await dialog.accept();
          });
          if (demo) {
            await page.goto("/matching/demo");
            if (variant === "robot")
              await page
                .locator('select[name="variant"]')
                .selectOption("robot");
            await button(page, "デモを作成").click();
          } else {
            const created = await page.request.post("/api/matching/rooms", {
              data: {
                title: "Synthetic",
                password: "room-password",
                variant,
                ...(variant === "robot"
                  ? { schedule: "short" }
                  : { grouping: "attendance" }),
              },
            });
            await expect(created).toBeOK();
            const { code } = await created.json();
            await expect(
              await second.request.post("/api/rooms/" + code + "/join", {
                data: { studentId: "ST001", nickname: "Test", pin: "1234" },
              }),
            ).toBeOK();
            await page.goto("/room/" + code + "?entry=teacher");
            await student.goto("/room/" + code);
          }
          await start.click();
          const cancel = button(page, "開始を取り消す");
          await expect(cancel).toBeVisible();
          expect(prompts[0]).toContain("1人");
          if (!demo)
            await expect(student.getByText(/開始まで.*s/)).toBeVisible();
          await cancel.click();
          if (!demo)
            await expect(student.locator(".student-change")).toContainText(
              "開始が取り消されました",
            );
          await expect(start).toBeEnabled();
          await page.setViewportSize({ width: 390, height: 844 });
          await start.click();
          await expect(cancel).toBeVisible();
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= window.innerWidth,
            ),
          ).toBeTruthy();
          await page.screenshot({ path: info.outputPath("undo.png") });
          await expect(cancel).toBeHidden();
          if (variant === "chen") await button(student, "企業 A").click();
          if (demo) await button(page, "教員画面を見る").click();
          await button(page, "一時停止").click();
          await expect(
            page.getByText("一時停止中", { exact: true }),
          ).toBeVisible();
          if (!demo) {
            await student.reload();
            await expect(
              student.getByText("一時停止中", { exact: true }),
            ).toBeVisible();
            await expect(button(student, "再開")).toHaveCount(0);
          }
          await button(page, "再開").click();
          await expect(button(page, "一時停止")).toBeVisible();
          if (!demo)
            await expect(
              student.getByText("一時停止中", { exact: true }),
            ).toBeHidden();
          if (demo) await button(page, "学生画面を見る").click();
          const banner = student
            .locator(".student-change")
            .filter({ hasText: "再開" });
          await expect(banner).toBeVisible();
          if (variant === "chen") {
            await expect(button(student, "企業 A")).toBeDisabled();
            await expect(button(student, "順位を提出")).toBeEnabled();
            if (demo) await button(page, "教員画面を見る").click();
            await button(page, "次の回に進む").click();
            await button(page, "締切を設定").click();
            if (!demo)
              await expect(student.locator(".student-change")).toContainText(
                "まもなく",
              );
            await button(page, "締切を取り消す").click();
            if (demo) await button(page, "学生画面を見る").click();
            await expect(student.locator(".student-change")).toContainText(
              "早期締切が取り消されました",
            );
            await expect(button(student, "順位を提出")).toBeEnabled();
          }
          await expect(student.locator(".student-change")).toBeInViewport({
            ratio: 1,
          });
          await student.screenshot({ path: info.outputPath("recovered.png") });
        } finally {
          await second.close();
        }
      },
    );
  }

test("teacher can reverse an untouched transition and restore a classroom without losing a seat", async ({
  page,
  request: student,
  browser,
  baseURL,
}) => {
  await signInTeacher(page.request);
  const created = await page.request.post("/api/rooms/series", {
    data: {
      requestId: crypto.randomUUID().replaceAll("-", ""),
      password: "test-password",
      entryFields: { nickname: true, pin: false, studentId: true },
      steps: [
        {
          experiment: "matching",
          options: { title: "First synthetic", grouping: "attendance" },
        },
        {
          experiment: "matching",
          options: {
            title: "Second synthetic",
            variant: "robot",
            schedule: "short",
          },
        },
      ],
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code;
  await expect(
    await student.post(api + "/join", {
      data: { studentId: "SIM01", nickname: "Trial" },
    }),
  ).toBeOK();
  await page.goto("/room/" + code + "?entry=teacher");
  const participant = await browser.newPage({
    baseURL,
    storageState: await student.storageState(),
  });
  await participant.goto("/room/" + code);
  await expect(participant.getByText(/入室済み/).first()).toBeVisible();
  for (const label of ["この実験をスキップ", "移動を取り消す"]) {
    await button(page, label).click();
    const d = page.getByRole("dialog");
    await expect(d).toContainText("1人");
    await d.getByRole("button", { name: label, exact: true }).click();
    await expect(
      participant.locator(".student-change").filter({
        hasText: label === "この実験をスキップ" ? "次の実験" : "前の実験",
      }),
    ).toBeVisible();
  }
  await expect(button(page, "この実験をスキップ")).toBeVisible();
  await participant.close();
  await page.goto("/teacher");
  const card = page.locator(".teacher-room-card").filter({ hasText: code });
  await card.getByRole("button", { name: "アーカイブ", exact: true }).click();
  await expect(card).toHaveCount(0);
  await button(page, "アーカイブ一覧").click();
  await card.getByRole("button", { name: /削除/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("入室者 1");
  await expect(
    dialog.getByRole("button", { name: "全実験を削除" }),
  ).toBeDisabled();
  await dialog.getByRole("textbox").fill("WRONG");
  await expect(
    dialog.getByRole("button", { name: "全実験を削除" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "戻る", exact: true }).click();
  await card.getByRole("button", { name: "復元", exact: true }).click();
  await expect(card).toHaveCount(0);
  await button(page, "ルーム一覧").click();
  await expect(card).toBeVisible();
  const live = await page.request.get(
    api + "/series?session=teacher&transition=1",
  );
  expect(await live.json()).toMatchObject({
    position: 0,
    participants: 1,
    stage: "empty",
  });
});

test("a restored trader sees reinstatement and a cancelled launch without exposing prices", async ({
  page,
  browser,
  baseURL,
}) => {
  await signInTeacher(page.request);
  const created = await page.request.post("/api/rooms", {
    data: {
      config: {
        title: "Synthetic reinstatement",
        protocol: "institutions-v1",
        studyAdmission: "flexible",
        markets: 1,
        marketSize: 16,
        capacity: 16,
        rounds: 2,
        duration: 180,
        studyInstitutions: ["cda"],
        studyPeriods: { cda: 2 },
      },
      password: "test-only-reinstatement",
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json(),
    api = "/api/rooms/" + code;
  const students = await Promise.all(
    [0, 1].map(() => browser.newContext({ baseURL })),
  );
  try {
    for (const [index, ctx] of students.entries())
      await expect(
        await ctx.request.post(api + "/join", {
          data: {
            studentId: "Test" + index,
            nickname: "Student" + index,
            pin: "1234",
          },
        }),
      ).toBeOK();
    const student = await students[0].newPage();
    await student.goto("/room/" + code);
    const seat = await (
      await student.request.get(api + "?session=student")
    ).json();
    const command = async (value: Record<string, unknown>) => {
      const view = await (
        await page.request.get(api + "?session=teacher")
      ).json();
      const { market, teacher, lobby } = view.study;
      const check =
        value.type === "start"
          ? { checkpoint: teacher.checkpoint }
          : { expectedRevision: lobby.revision };
      const r = await page.request.post(api + "/commands?session=teacher", {
        data: {
          requestId: crypto.randomUUID(),
          expectedRound: view.round,
          expectedStage: market.stageKey,
          command: { ...value, ...check },
        },
      });
      expect(r.ok(), await r.text()).toBeTruthy();
    };
    await expect(
      student.getByText("入室が完了しました", { exact: true }),
    ).toBeVisible();
    await command({ type: "study-withdraw", participantId: seat.me.id });
    await expect(
      student.getByText("参加を終了しました", { exact: true }),
    ).toBeVisible();
    await command({
      type: "study-withdraw",
      participantId: seat.me.id,
      restore: true,
    });
    const banner = student.locator(".student-change");
    await expect(banner).toContainText("再び参加");
    await command({ type: "study-admission", action: "close" });
    await expect(
      student.getByText("割り当てが完了しました", { exact: true }),
    ).toBeVisible();
    await command({ type: "start" });
    await expect
      .poll(
        async () =>
          await student.evaluate(() =>
            Object.keys(sessionStorage).some(
              (key) =>
                key.endsWith("status.study") &&
                JSON.parse(sessionStorage.getItem(key)!).starting,
            ),
          ),
        { timeout: 4500 },
      )
      .toBeTruthy();
    await command({ type: "start", cancelStart: true });
    await expect(banner).toContainText("開始が取り消されました");
    await expect(student.getByRole("button", { name: "指値注文" })).toHaveCount(
      0,
    );
  } finally {
    await Promise.all(students.map((ctx) => ctx.close()));
  }
});
