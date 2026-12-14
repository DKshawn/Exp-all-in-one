import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { signInTeacher } from "./helpers/teacher-login";
import {
  memoDefaults,
  neighborDefaults,
} from "../../src/experiments/evolution/settings";
import { testStudent } from "../helpers/student";

const cases = [
  [
    "institutions",
    "",
    {
      config: {
        title: "Synthetic DA",
        protocol: "institutions-v1",
        markets: 1,
        marketSize: 2,
        capacity: 2,
        rounds: 2,
        duration: 60,
        studyInstitutions: ["cda"],
        studyPeriods: { cda: 2 },
        studyTiming: {
          cdaSeconds: 60,
          callSeconds: 30,
          offerSeconds: 60,
          buyerSeconds: 10,
        },
      },
    },
  ],
  ["emh1", "/emh", { experiment: "exp1" }],
  ["emh2", "/emh", { experiment: "exp2" }],
  ["judgment", "/judgment", { settings: { studyIds: ["03-01"] } }],
  [
    "coordination",
    "/evolution",
    {
      settings: {
        groups: 1,
        rounds: 3,
        seconds: 20,
        feedbackSeconds: 5,
        mode: "coordination",
        names: ["鹿", "兎"],
        matrix: [
          [
            ["4", "4"],
            ["0", "3"],
          ],
          [
            ["3", "0"],
            ["2", "2"],
          ],
        ],
      },
    },
  ],
  [
    "demand",
    "/evolution",
    {
      settings: {
        groups: 1,
        rounds: 3,
        seconds: 20,
        feedbackSeconds: 5,
        mode: "demand",
        total: "1",
        demandStep: "0.1",
      },
    },
  ],
  ["memo", "/evolution", { settings: memoDefaults() }],
  ["neighbors", "/evolution", { settings: neighborDefaults() }],
  [
    "pgg",
    "/pgg",
    {
      mode: "practice",
      config: {
        size: 30,
        rounds: 1,
        arms: "AAA",
        window: 8,
        single: false,
        conditional: false,
      },
    },
  ],
  [
    "paired",
    "/pgg",
    { mode: "practice", config: { size: 100, protocol: "paired-100" } },
  ],
  [
    "integrated",
    "/pgg",
    { mode: "practice", config: { size: 100, protocol: "integrated" } },
  ],
  ["chen", "/matching", { variant: "chen", grouping: "attendance" }],
  [
    "robot",
    "/matching",
    {
      variant: "robot",
      schedule: "short",
      formatOrder: "T_first",
      quizEnabled: false,
      practiceEnabled: false,
      context: "job",
      softPromptSec: 10,
    },
  ],
] as const;

for (const [name, experiment, setup] of cases) {
  test(
    "separate student identity and private attendance in " + name,
    async ({ page, browser, baseURL }, info) => {
      test.skip(
        !baseURL ||
          !["localhost", "127.0.0.1", "[::1]"].includes(
            new URL(baseURL).hostname,
          ),
        "Synthetic local rooms only",
      );
      await signInTeacher(page.request);
      const created = await page.request.post("/api" + experiment + "/rooms", {
        data: {
          password: "synthetic-password",
          ...(experiment ? { title: "Synthetic " + name } : {}),
          ...setup,
        },
      });
      await expect(created).toBeOK();
      const room = await created.json();
      expect(room).not.toHaveProperty("tickets");
      const { code } = room;
      const path = "/api/rooms/" + code;
      const join = path + "/join";
      const attendance = path + "/students?session=teacher&kind=attendance";
      const results = path + "/students?session=teacher&kind=results";
      const first = { ...testStudent(1), nickname: '桜, "青"' };
      const other = { ...testStudent(2), nickname: first.nickname };
      const student = await browser.newPage({
        baseURL,
        viewport: { width: 375, height: 810 },
      });
      const second = await browser.newContext({ baseURL });
      try {
        await student.goto("/?code=" + code);
        const submit = student.getByRole("button", {
          name: "入室する",
          exact: true,
        });
        for (const [key, value] of Object.entries(first)) {
          const field = student.locator('[name="' + key + '"]');
          await expect(field).toHaveAttribute("required", "");
          await field.fill(value);
        }
        await expect(submit).toBeEnabled();
        await expect(
          student.locator('input[name="studentId"]'),
        ).toHaveAttribute("placeholder", "例：1234567");
        await expect(student.locator('input[name="pin"]')).toHaveAttribute(
          "placeholder",
          "数字4桁",
        );
        await expect(student.locator(".join-form p.field-help")).toHaveCount(0);
        if (name === "chen")
          await student.screenshot({
            path: info.outputPath("student-entry.png"),
            fullPage: true,
          });
        for (const missing of ["studentId", "nickname"]) {
          const r = await student.request.post(join, {
            data: { ...first, [missing]: "  " },
          });
          expect(r.status()).toBe(400);
        }
        await submit.click();
        await expect(student).toHaveURL("/room/" + code);
        await expect(await second.request.post(join, { data: other })).toBeOK();
        const wrong = await second.request.post(join, {
          data: { ...first, pin: "1111", nickname: "wrong" },
        });
        expect([401, 403]).toContain(wrong.status());
        await expect(student.locator('a[href*="/students?"]')).toHaveCount(0);
        await expect(student.locator("body")).not.toContainText(
          other.studentId,
        );
        for (const url of [attendance, results]) {
          expect([401, 403]).toContain(
            (await student.request.get(url)).status(),
          );
        }
        await signInTeacher(student.request);
        expect([401, 403]).toContain(
          (await student.request.get(attendance)).status(),
        );
        expect(
          (
            await page.request.get(
              attendance.replace("session=teacher", "session=student"),
            )
          ).status(),
        ).toBe(403);
        await expect(
          await second.request.post(join, {
            data: { ...first, nickname: "Changed" },
          }),
        ).toBeOK();
        await student.goto("/?code=" + code);
        await expect(student.locator(".join-form [role=status]")).toHaveText(
          "再入室",
        );
        await expect(
          student.getByRole("button", { name: "再入室する", exact: true }),
        ).toBeVisible();
        // An expired session must lead back to the same labeled form without a cookie.
        await student.context().clearCookies();
        await student.goto("/room/" + code);
        if (experiment) {
          await student
            .locator('a[href="/?code=' + code + '&reentry=1"]')
            .click();
        }
        await expect(student.locator(".join-form [role=status]")).toHaveText(
          "再入室",
        );
        await expect(student.locator(".join-form [name=code]")).toHaveValue(
          code,
        );
        await page.goto("/room/" + code + "?entry=teacher");
        const link = page.getByRole("link", {
          name: "出席表 CSV",
          exact: true,
        });
        await expect(link).toBeVisible();
        await expect(page.locator("#ticketsLabel")).toHaveCount(0);
        const dl = page.waitForEvent("download");
        await link.click();
        const file = await dl;
        expect(file.suggestedFilename()).toBe("attendance-" + code + ".csv");
        const stream = await file.createReadStream();
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(chunk);
        expect(Buffer.concat(chunks).toString("utf8")).toBe(
          '\ufeff"student_id","nickname"\r\n"7000001","桜, ""青"""\r\n"7000002","桜, ""青"""',
        );
        if (name === "institutions" || experiment === "/pgg") {
          await expect(
            page.getByRole("link", { name: "個人別結果 CSV" }),
          ).toBeVisible();
          const response = await page.request.get(results);
          await expect(response).toBeOK();
          expect(await response.text()).toContain('"student_id","nickname"');
          if (name === "institutions")
            expect(await response.text()).toContain(first.studentId);
          else {
            const research = await page.request.post(
              path + "/pgg?session=teacher",
              { data: { op: "export" } },
            );
            await expect(research).toBeOK();
            const data = await research.json();
            expect(data.participants).toHaveLength(2);
            expect(JSON.stringify(data)).not.toMatch(
              /桜|student_id|studentId|pin_hash|nickname/,
            );
          }
        }
        if (name === "robot") {
          const response = await page.request.get(
            path + "/matching/export?session=teacher",
          );
          await expect(response).toBeOK();
          expect(await response.text()).toContain('"桜, ""青""","7000001"');
        }
        for (const width of [1440, 320]) {
          await page.setViewportSize({ width, height: 900 });
          const bounds = await link.boundingBox();
          expect(bounds!.x).toBeGreaterThanOrEqual(0);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
          expect(
            await link.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          ).toBeTruthy();
          if (["pgg", "chen", "institutions", "emh1"].includes(name))
            await page.screenshot({
              path: info.outputPath(name + "-" + width + ".png"),
            });
        }
      } finally {
        await student.close();
        await second.close();
      }
    },
  );
}

test.describe("room entry settings", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    test.skip(
      !baseURL ||
        !["127.0.0.1", "localhost", "[::1]"].includes(
          new URL(baseURL).hostname,
        ),
      "Synthetic local rooms only",
    );
    await signInTeacher(page.request);
  });

  test("form starts with only a code, clears old fields, and reports actionable codes", async ({
    page,
    browser,
    baseURL,
  }) => {
    const create = async (entryFields: {
      nickname: boolean;
      studentId: boolean;
      pin: boolean;
    }) => {
      const res = await page.request.post("/api/matching/rooms", {
        data: {
          password: "synthetic-test",
          title: "Entry",
          grouping: "attendance",
          entryFields,
        },
      });
      await expect(res).toBeOK();
      return (await res.json()).code;
    };
    const first = await create({ nickname: true, studentId: true, pin: false });
    const other = await create({ nickname: false, studentId: true, pin: true });
    const student = await browser.newPage({ baseURL });
    try {
      await student.goto("/");
      const form = student.locator(".join-form"),
        code = form.locator("[name=code]");
      await expect(form.locator("input")).toHaveCount(1);
      await code.fill("A00B22");
      await expect(form.getByRole("alert")).toContainText("ROOM_CODE_INVALID");
      await code.fill("IIIIII");
      await expect(form.getByRole("alert")).toContainText("ROOM_NOT_FOUND");
      await code.fill(first);
      await expect(form.locator("[name=nickname]")).toBeVisible();
      await expect(form.locator("[name=pin]")).toHaveCount(0);
      await form.locator("button").click();
      await expect(form.getByRole("alert")).toContainText(
        "STUDENT_ID_REQUIRED",
      );
      await form.locator("[name=studentId]").fill("1234567");
      await form.locator("button").click();
      await expect(form.getByRole("alert")).toContainText("NICKNAME_REQUIRED");
      await form.locator("[name=nickname]").fill("桜");
      await code.fill(other);
      await expect(form.locator("[name=pin]")).toBeVisible();
      await expect(form.locator("[name=nickname]")).toHaveCount(0);
      await expect(form.locator("[name=studentId]")).toBeEmpty();
      await form.locator("button").click();
      await expect(form.getByRole("alert")).toContainText(
        "STUDENT_ID_REQUIRED",
      );
      await form.locator("[name=studentId]").fill("1234567");
      await form.locator("[name=pin]").fill("89");
      await form.locator("button").click();
      await expect(form.getByRole("alert")).toContainText("PIN_INVALID");
      await form.locator("[name=pin]").fill("8912");
      await form.locator("button").click();
      await expect(student).toHaveURL("/room/" + other);
      // Recovery links should still label this room when the session cookie is gone.
      await student.context().clearCookies();
      await student.goto("/?code=" + other + "&reentry=1");
      await expect(form.getByRole("status")).toHaveText("再入室");
      await expect(form.locator("button")).toHaveText("再入室する");
      await code.fill(first);
      await expect(form.locator("[name=nickname]")).toBeVisible();
      await expect(form.locator("button")).toHaveText("入室する");
      await expect(form.getByRole("status")).toBeEmpty();
    } finally {
      await student.close();
    }
  });

  test("a Judgment conversation pairs room numbers without requesting student IDs", async ({
    page,
    browser,
    baseURL,
  }) => {
    const settings = { studyIds: ["12-01"] };
    const res = await page.request.post("/api/judgment/rooms", {
      data: {
        title: "Conversation",
        password: "synthetic-password",
        settings,
        entryFields: { nickname: true, studentId: false, pin: true },
      },
    });
    await expect(res).toBeOK();
    const { code } = await res.json();
    const path = "/api/rooms/" + code + "/judgment";
    const actors = await Promise.all(
      [0, 1].map(() =>
        browser.newPage({ baseURL, viewport: { width: 375, height: 820 } }),
      ),
    );
    try {
      const ids: string[] = [];
      for (const [i, p] of actors.entries()) {
        await p.goto("/?code=" + code);
        await p.locator('[name="nickname"]').fill("partner-" + i);
        await p.locator('[name="pin"]').fill("2834");
        await p.locator(".join-form button").click();
        await expect(p.locator(".student-waiting-card")).toBeVisible();
        const state = await (
          await p.request.get(path + "?session=student")
        ).json();
        expect(state.studentId).toMatch(/^#\d{7}$/);
        ids.push(state.studentId.slice(1));
      }
      const teacher = await (
        await page.request.get(path + "?session=teacher")
      ).json();
      const start = await page.request.post(path + "?session=teacher", {
        data: {
          kind: "start",
          requestId: randomUUID(),
          expectedRevision: teacher.revision,
          settings,
        },
      });
      await expect(start).toBeOK();
      for (const [i, p] of actors.entries()) {
        const form = p.locator("#answer-form");
        await expect(form).toContainText("相手の参加番号");
        await expect(form).toContainText(ids[i]);
        await expect(form).not.toContainText("学生証番号");
        await form.locator('[name="partnerStudentId"]').fill(ids[1 - i]);
        await form.locator('[name="selfSpeakingPercent"]').fill("55");
        await form.locator('[name="partnerSpeakingPercent"]').fill("45");
        await form.locator("#next").click();
        await expect(form).toHaveCount(0);
      }
      const data = await (
        await page.request.get(path + "/export?session=teacher&format=json")
      ).json();
      expect(data.conversationPairs.paired).toHaveLength(1);
      const result = await page.request.get(
        path + "/export?session=teacher&format=csv",
      );
      const text = await result.text();
      expect(text.split("\n")[0]).toContain("participant_no");
      for (const n of ids) expect(text).toContain("#" + n);
    } finally {
      await Promise.all(actors.map((actor) => actor.close()));
    }
  });

  test("six combinations at teacher creation, PIN-only devices and cross-browser reentry", async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(90000);
    for (const nickname of [false, true])
      for (const [studentId, pin] of [
        [true, false],
        [false, true],
        [true, true],
      ]) {
        await page.goto("/teacher?experiment=matching");
        const form = page
          .locator("form")
          .filter({ has: page.locator(".entry-settings") });
        await form.locator('[name="password"]').fill("synthetic-password");
        const entryFields = { nickname, studentId, pin };
        const choices = Object.entries(entryFields);
        const nicknameBox = form.locator('[name="entry-nickname"]');
        const studentIdBox = form.locator('[name="entry-studentId"]');
        const pinBox = form.locator('[name="entry-pin"]');
        await expect(nicknameBox).toBeChecked();
        await expect(studentIdBox).toBeChecked();
        await expect(pinBox).not.toBeChecked();
        await expect(studentIdBox).toBeDisabled();
        if (pin) await pinBox.check();
        if (!studentId) await studentIdBox.uncheck();
        if (!nickname) await nicknameBox.uncheck();
        if (!pin || !studentId)
          await expect(
            form.locator(
              pin ? '[name="entry-pin"]' : '[name="entry-studentId"]',
            ),
          ).toBeDisabled();
        const created = page.waitForResponse(
          (r) =>
            r.url().endsWith("/api/matching/rooms") &&
            r.request().method() === "POST",
        );
        await form.getByRole("button", { name: "ルームを作成" }).click();
        const response = await created;
        expect(response.ok()).toBeTruthy();
        const { code } = await response.json();
        const path = "/api/rooms/" + code;
        const student = await browser.newPage({ baseURL });
        const other = await browser.newContext({ baseURL });
        try {
          await student.goto("/?code=" + code);
          const join = student.locator(".join-form");
          const input = {
            ...(nickname ? { nickname: "Sakura" } : {}),
            ...(studentId ? { studentId: "1234567" } : {}),
            ...(pin ? { pin: "3156" } : {}),
          };
          await expect(join.locator("button")).toHaveText("入室する");
          await expect(join.getByRole("status")).toBeEmpty();
          await expect(join.locator(".field-help")).toHaveCount(
            studentId ? 1 : 0,
          );
          if (pin)
            await expect(join.locator('[name="pin"]')).toHaveAttribute(
              "placeholder",
              "数字4桁",
            );
          for (const [key, on] of choices) {
            const field = join.locator('[name="' + key + '"]');
            await expect(field).toHaveCount(on ? 1 : 0);
            if (on) await field.fill(input[key as keyof typeof input]!);
          }
          await join.locator("button").click();
          await expect(student).toHaveURL("/room/" + code);
          await student.goto("/?code=" + code);
          await expect(join.getByRole("status")).toHaveText("再入室");
          await expect(join.locator("button")).toHaveText("再入室する");
          if (nickname && !pin) {
            await expect(join.locator("[name=studentId]")).toBeVisible();
            await join.locator("button").click();
            await expect(join.getByRole("alert")).toContainText(
              "STUDENT_ID_REQUIRED",
            );
            await expect(
              join.locator("[name=nickname],[name=pin]"),
            ).toHaveCount(0);
            await join.locator("[name=studentId]").fill("1234567");
            await join.locator("button").click();
            await expect(student).toHaveURL("/room/" + code);
            const fresh = await other.newPage();
            await fresh.goto("/?code=" + code);
            await fresh.locator("[name=studentId]").fill("1234567");
            await fresh.locator(".join-form button").click();
            await expect(fresh).toHaveURL("/room/" + code);
            await fresh.goto("/?code=" + code);
            await fresh.locator("[name=studentId]").fill("7654321");
            await fresh.locator(".join-form button").click();
            await expect(
              fresh.locator(".join-form [role=alert]"),
            ).toContainText("NICKNAME_REQUIRED");
            await expect(fresh.locator("[name=nickname]")).toBeVisible();
            await expect(fresh.locator(".join-form button")).toHaveText(
              "入室する",
            );
            await expect(fresh.locator(".join-form [role=status]")).toBeEmpty();
            await expect(fresh.locator("[name=studentId]")).toHaveValue(
              "7654321",
            );
          }
          const deviceOnly = !studentId && !nickname;
          const rejoin = deviceOnly ? student.request : other.request;
          if (pin) {
            const wrong = await rejoin.post(path + "/join", {
              data: { ...input, pin: "1111" },
            });
            expect((await wrong.json()).code).toBe("REENTRY_DENIED");
          }
          await expect(
            await rejoin.post(path + "/join", { data: input }),
          ).toBeOK();
          if (deviceOnly) {
            await expect(await other.request.get(path + "/entry")).toBeOK();
            await expect(
              await other.request.post(path + "/join", { data: input }),
            ).toBeOK();
          }
          const res = await page.request.get(
            path + "/students?session=teacher&kind=attendance",
          );
          const rows = (await res.text()).split("\r\n");
          expect(rows.length).toBe(deviceOnly ? 3 : 2);
          expect(rows[0]).toContain(
            studentId ? '"student_id"' : '"participant_no"',
          );
          expect(rows[1]).toContain(nickname ? '"Sakura"' : '""');
          if (!studentId) expect(rows[1]).toMatch(/^"#\d{7}",/);
          if (deviceOnly) expect(rows[1]).not.toBe(rows[2]);
        } finally {
          await student.close();
          await other.close();
        }
      }
  });

  test("each experiment persists its entry rules and enforces them at the server", async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(90000);
    const student = await browser.newContext({ baseURL });
    try {
      for (const [name, experiment, setup] of cases) {
        const create = (entryFields: Record<string, boolean>) =>
          page.request.post("/api" + experiment + "/rooms", {
            data: {
              password: "synthetic-password",
              ...(experiment ? { title: "Synthetic " + name } : {}),
              ...setup,
              entryFields,
            },
          });
        const invalid = await create({
          nickname: true,
          studentId: false,
          pin: false,
        });
        expect(invalid.status(), name).toBe(400);
        const idRoom = await create({
          nickname: true,
          studentId: true,
          pin: false,
        });
        await expect(idRoom).toBeOK();
        const idPath = "/api/rooms/" + (await idRoom.json()).code;
        const idJoin = idPath + "/join";
        const idData = { studentId: "3456789" };
        const withoutName = await student.request.post(idJoin, {
          data: idData,
        });
        expect((await withoutName.json()).code, name).toBe("NICKNAME_REQUIRED");
        await expect(
          await student.request.post(idJoin, {
            data: { ...idData, nickname: "Hana" },
          }),
        ).toBeOK();
        await expect(
          await student.request.post(idJoin, { data: idData }),
        ).toBeOK();
        const idRoster = await page.request.get(
          idPath + "/students?session=teacher&kind=attendance",
        );
        expect((await idRoster.text()).split("\r\n").slice(1), name).toEqual([
          '"3456789","Hana"',
        ]);
        for (const entryFields of [
          { nickname: false, studentId: true, pin: false },
          { nickname: true, studentId: false, pin: true },
        ]) {
          const room = await create(entryFields);
          await expect(room).toBeOK();
          const path = "/api/rooms/" + (await room.json()).code;
          const lookup = await student.request.get(path + "/entry");
          expect((await lookup.json()).entryFields, name).toEqual(entryFields);
          const data = entryFields.studentId
            ? { studentId: "1234567" }
            : { nickname: "Sakura", pin: "3789" };
          const join = path + "/join";
          const mismatch = await student.request.post(join, {
            data: {
              ...data,
              ...(entryFields.pin ? { studentId: "1234567" } : { pin: "1234" }),
            },
          });
          expect((await mismatch.json()).code, name).toBe(
            "ENTRY_FIELDS_MISMATCH",
          );
          const missing = await student.request.post(join, { data: {} });
          expect((await missing.json()).code, name).toBe(
            entryFields.studentId ? "STUDENT_ID_REQUIRED" : "NICKNAME_REQUIRED",
          );
          for (let i = 0; i < 2; i++)
            await expect(await student.request.post(join, { data })).toBeOK();
          const roster = await page.request.get(
            path + "/students?session=teacher&kind=attendance",
          );
          const csv = await roster.text();
          expect(csv.split("\r\n"), name).toHaveLength(2);
          expect(csv, name).toContain(
            entryFields.studentId ? '"1234567",""' : '"Sakura"',
          );
          expect(csv, name).not.toContain('"3789"');
        }
      }
    } finally {
      await student.close();
    }
  });
});
