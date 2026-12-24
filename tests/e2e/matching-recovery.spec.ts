import { startMatching } from "./helpers/safe-start";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { signInTeacher } from "./helpers/teacher-login";

type Variant = "chen" | "robot";

async function openRoom(
  page: Page,
  request: APIRequestContext,
  variant: Variant,
) {
  await signInTeacher(request);
  const created = await request.post("/api/matching/rooms", {
    data: {
      title: "Recovery",
      password: "room-password",
      variant,
      ...(variant === "robot"
        ? {
            schedule: "short",
            formatOrder: "T_first",
            quizEnabled: false,
            practiceEnabled: false,
          }
        : { grouping: "attendance" }),
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code;
  await expect(
    await page.request.post(api + "/join", {
      data: { studentId: "REC001", nickname: "Classmate", pin: "1234" },
    }),
  ).toBeOK();
  await startMatching(
    request,
    api + "/matching?session=teacher",
    variant === "robot"
      ? undefined
      : { by: "size", value: 3, companyCount: 3, condition: "firms", order: 0 },
  );
  if (variant === "robot") {
    // Reach the first scored decision before introducing network failures.
    await page.goto("/room/" + code);
    await page.getByRole("button", { name: "次へ進む" }).click();
    await expect(page.getByText("ここから市場が変わります。")).toBeVisible();
    await page.getByRole("button", { name: "次へ進む" }).click();
    await expect(
      page.getByRole("radio", { name: "全員を断る", exact: true }),
    ).toBeVisible();
  }
  return {
    room: "/room/" + code,
    student: api + "/matching?session=student",
    join: api + "/join",
  };
}

async function choose(page: Page, variant: Variant) {
  if (variant === "chen") {
    await page.getByRole("button", { name: "企業 A", exact: true }).click();
    return page.getByRole("button", { name: "順位を提出" });
  }
  await page.getByRole("radio", { name: "全員を断る", exact: true }).check();
  return page.getByRole("button", { name: "この内容で確定する" });
}

for (const variant of ["chen", "robot"] as const) {
  const after = variant === "chen" ? /ラウンド 2 \/ 3/ : /ラウンド 1 の結果/;

  test(
    variant +
      " checks a missing submission before retrying the identical payload once",
    async ({ page, request }) => {
      const { room, student } = await openRoom(page, request, variant);
      // Exercise the fallback for browsers without composite signals too.
      if (variant === "robot")
        await page.addInitScript(() => {
          Object.defineProperty(AbortSignal, "any", { value: undefined });
        });
      await page.goto(room);
      const submit = await choose(page, variant);
      const writes: string[] = [];
      let checked = false;
      let checkedBeforeRetry = false;
      await page.route("**" + student + "*", async (route) => {
        const req = route.request();
        if (req.method() === "GET") {
          if (writes.length === 1) checked = true;
          return route.continue();
        }
        writes.push(req.postData()!);
        if (writes.length === 1) return; // Leave the first POST unanswered.
        checkedBeforeRetry = checked;
        return route.continue();
      });
      await submit.click();
      await expect(page.getByRole("heading", { name: after })).toBeVisible({
        timeout: 20000,
      });
      expect(checkedBeforeRetry).toBe(true);
      expect(writes).toHaveLength(2);
      expect(writes[1]).toEqual(writes[0]);
    },
  );

  test(
    variant +
      " recovers from a lost receipt and a stuck read without repeating a saved answer",
    async ({ page, request }) => {
      const { room, student } = await openRoom(page, request, variant);
      await page.goto(room);
      const submit = await choose(page, variant);
      let writes = 0;
      let held = false;
      await page.route("**" + student + "*", async (route) => {
        if (route.request().method() === "POST") {
          writes++;
          await expect(await route.fetch()).toBeOK();
          return route.abort("connectionreset");
        }
        if (writes && !held) {
          held = true;
          return; // The read must time out without a manual refresh.
        }
        return route.continue();
      });
      await submit.click();
      await expect(page.getByRole("heading", { name: after })).toBeVisible({
        timeout: 20000,
      });
      expect(held).toBe(true);
      expect(writes).toBe(1);
      await expect(page.getByText(/操作が反映されたか確認/)).toHaveCount(0);
    },
  );

  test(
    variant + " wakes a stalled poll and stops after one failed resend",
    async ({ page, request }) => {
      const { room, student } = await openRoom(page, request, variant);
      await page.setViewportSize({ width: 390, height: 844 });
      let initialRead = false;
      let writes = 0;
      await page.route("**" + student + "*", (route) => {
        if (route.request().method() === "POST") {
          writes++;
          return route.abort("connectionreset");
        }
        if (!initialRead) {
          initialRead = true;
          return;
        }
        return route.continue();
      });
      await page.goto(room);
      await expect.poll(() => initialRead).toBe(true);
      const online = page.waitForResponse(
        (response) => response.url().includes(student),
        { timeout: 2000 },
      );
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await online;
      const submit = await choose(page, variant);
      await submit.click();
      await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "もう一度お試しください",
      );
      await expect(submit).toBeEnabled();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(page.getByRole("main").getByRole("alert")).toBeInViewport({
        ratio: 1,
      });
      expect(writes).toBe(2);
      const fresh = page.waitForResponse(
        (response) => response.url().includes(student),
        { timeout: 2000 },
      );
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      await fresh;
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      expect(writes).toBe(2);
    },
  );

  test(
    variant + " never resends a pending answer under a replaced session",
    async ({ page, request }) => {
      const { room, student, join } = await openRoom(page, request, variant);
      await page.goto(room);
      const submit = await choose(page, variant);
      let payload: object | undefined;
      let writes = 0;
      await page.route("**" + student + "*", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        writes++;
        payload = route.request().postDataJSON();
        // Re-entry rotates the cookie even when the seat and round match.
        await expect(
          await page.request.post(join, {
            data: { studentId: "REC001", nickname: "Classmate", pin: "1234" },
          }),
        ).toBeOK();
        return route.abort("connectionreset");
      });
      await submit.click();
      await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "入室情報が変わりました",
      );
      expect(writes).toBe(1);
      expect(
        (await page.request.post(student, { data: payload })).status(),
      ).toBe(401);
      const view = await (await page.request.get(student)).json();
      if (variant === "robot") expect(view.participant.completed).toBe(0);
      else {
        expect(view.study.round).toBe(1);
        expect(view.report).toBeNull();
      }
      await page.context().clearCookies();
      await page.getByRole("link", { name: "再入室", exact: true }).click();
      await expect(page.locator(".join-form [role=status]")).toHaveText(
        "再入室",
      );
      await expect(page.locator(".join-form button")).toHaveText("再入室する");
    },
  );
}
