import { approveStart } from "./helpers/safe-start";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { CONDITIONS } from "../../src/experiments/matching/study";
import { signInTeacher } from "./helpers/teacher-login";

test("only the room teacher sees Chen nicknames when a round is graded", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  await signInTeacher(page.request);
  const created = await page.request.post("/api/matching/rooms", {
    data: { title: "Chen", password: "study-room", grouping: "attendance" },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code + "/matching";
  const names = ["Sora", "Hana"];
  const students = [];
  try {
    for (const name of names) {
      const context = await browser.newContext({ baseURL });
      students.push(context);
      const joined = await context.request.post(
        "/api/rooms/" + code + "/join",
        {
          data: { studentId: name, nickname: "Classmate", pin: "1234" },
        },
      );
      await expect(joined).toBeOK();
    }
    const student = await students[0].newPage();
    await student.goto("/room/" + code);
    await expect(
      student.getByRole("heading", { name: "あなたは応募者です", exact: true }),
    ).toBeVisible();
    await page.goto("/room/" + code + "?entry=teacher");
    await page
      .getByRole("spinbutton", { name: "企業数", exact: true })
      .fill("3");
    await page.getByLabel("1グループの応募者数").fill("3");
    approveStart(page);
    await page.getByRole("button", { name: "グループ分けして開始" }).click();
    await expect(
      page.getByRole("heading", { name: "進行状況", exact: true }),
    ).toBeVisible();
    const hires = page.getByRole("table", { name: "個別の採用結果" });
    await expect(hires).toHaveCount(0);
    const applicantIds: number[] = [];
    for (const context of students) {
      const view = await context.request.get(api + "?session=student");
      await expect(view).toBeOK();
      applicantIds.push((await view.json()).applicant);
      if (context === students[0]) {
        const identity = student.getByRole("heading", {
          name: `あなたは応募者 ${applicantIds[0]}です`,
          exact: true,
        });
        await expect(identity).toBeVisible();
        await student.reload();
        await expect(identity).toBeVisible();
      }
      const submission = await context.request.post(api + "?session=student", {
        data: { action: "submit", round: 1, report: ["A"] },
      });
      await expect(submission).toBeOK();
    }
    await expect(hires.locator("tbody tr")).toHaveCount(3);
    for (const [i, name] of names.entries()) {
      const row = hires
        .getByRole("row")
        .filter({ has: page.getByRole("cell", { name, exact: true }) });
      await expect(row.getByRole("rowheader")).toHaveText(
        String(applicantIds[i]),
      );
    }
    await expect(
      hires.getByRole("cell", { name: "ロボット", exact: true }),
    ).toHaveCount(1);
    await expect(
      student.getByRole("heading", { name: /ラウンド 2/ }),
    ).toBeVisible();
    await expect(student.getByText("Hana", { exact: true })).toHaveCount(0);
    await expect(
      student.getByRole("table", { name: "個別の採用結果" }),
    ).toHaveCount(0);
    const response = await students[0].request.get(api + "?session=student");
    await expect(response).toBeOK();
    const payload = await response.text();
    expect(payload).not.toContain("Hana");
    expect(payload).not.toContain("nicknameByApplicant");
    expect(payload).not.toContain("roundOutcomes");
    const forbidden = await students[0].request.get(api + "?session=teacher");
    expect([401, 403]).toContain(forbidden.status());
    await page.setViewportSize({ width: 1440, height: 1000 });
    await hires.scrollIntoViewIfNeeded();
    for (const [capture, filename] of [
      [page, "chen-teacher-hires"],
      [student, "chen-student-round"],
    ] as const) {
      const path = testInfo.outputPath(filename + ".png");
      await capture.screenshot({ path });
      await testInfo.attach(filename, { path, contentType: "image/png" });
    }
  } finally {
    await Promise.all(students.map((context) => context.close()));
  }
});

async function ensureFits(page: Page) {
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
}

test.describe("Chen algorithm order on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 800 } });

  test("two taps can reach every order and Escape cancels a drag", async ({
    page,
  }) => {
    await signInTeacher(page.request);
    await page.goto("/matching/demo");
    await page.getByRole("button", { name: "デモを作成" }).click();
    const order = page.getByRole("group", { name: "アルゴリズムの実施順" });
    const slots = order.getByRole("button");
    await expect(slots).toHaveText(["1Boston", "2DA", "3TTC"]);
    for (const [from, names] of [
      [0, ["DA", "Boston", "TTC"]],
      [1, ["DA", "TTC", "Boston"]],
      [0, ["TTC", "DA", "Boston"]],
      [1, ["TTC", "Boston", "DA"]],
      [0, ["Boston", "TTC", "DA"]],
    ] as const) {
      await slots.nth(from).tap();
      await expect(slots.nth(from)).toHaveAttribute("aria-pressed", "true");
      await slots.nth(from + 1).tap();
      await expect(slots).toHaveText(
        names.map((name, i) => String(i + 1) + name),
      );
    }
    const start = (await slots.first().boundingBox())!;
    const end = (await slots.last().boundingBox())!;
    await page.mouse.move(start.x + 10, start.y + 10);
    await page.mouse.down();
    await page.mouse.move(end.x + 10, end.y + 10, { steps: 5 });
    await expect(slots.first()).toHaveText("3Boston");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(slots).toHaveText(["1Boston", "2TTC", "3DA"]);
    await expect(order.locator("[aria-pressed=true]")).toHaveCount(0);
  });
});

for (const source of ["classroom", "demo"] as const)
  for (const condition of CONDITIONS) {
    test(
      source + " collects separate rankings under " + condition,
      async ({ page }) => {
        await signInTeacher(page.request);
        let code = "";
        const priorityColumns: string[][] = [];
        let peerPayoffs: number[][] = [];
        const companyCount = { own: 16, firms: 3, peers: 20, full: 3 }[
          condition
        ];
        const showFirms = condition === "firms" || condition === "full";
        const showPeers = condition === "peers" || condition === "full";
        const companyIds = Array.from({ length: companyCount }, (_, i) =>
          String.fromCharCode(65 + i),
        );
        if (source === "demo") {
          await page.goto("/matching/demo");
          await page.getByRole("button", { name: "デモを作成" }).click();
        } else {
          const room = await page.request.post("/api/matching/rooms", {
            data: {
              title: "Chen",
              password: "room-password",
              grouping: "attendance",
            },
          });
          await expect(room).toBeOK();
          code = (await room.json()).code;
          await page.goto("/?code=" + code);
          const studentId = page.locator('input[name="studentId"]');
          await expect(studentId).toHaveAttribute("maxlength", "7");
          await studentId.fill("0012345");
          await page.locator('[name="nickname"]').fill("Classmate");
          await page.locator('input[name="pin"]').fill("1234");
          await page.getByRole("button", { name: "入室する" }).click();
          await page.waitForURL("**/room/" + code);
          await page.goto("/room/" + code + "?entry=teacher");
          await page
            .getByRole("spinbutton", { name: "企業数", exact: true })
            .fill("3");
        }
        await page
          .getByLabel("1グループの応募者数")
          .fill(showPeers ? "35" : String(companyCount));
        await page
          .getByRole("spinbutton", { name: "企業数", exact: true })
          .fill(String(companyCount));
        const conditionTable = page.getByRole("table", {
          name: "情報公開の範囲",
        });
        await expect(page.getByText(/A（技術系）とB（企画系）/)).toBeVisible();
        await expect(conditionTable.getByRole("radio")).toHaveCount(4);
        await expect(
          conditionTable.getByRole("radio", { name: "完全情報", exact: true }),
        ).toBeVisible();
        await expect(
          conditionTable.locator('input[value="own"]'),
        ).toBeChecked();
        await ensureFits(page);
        await conditionTable
          .locator('input[value="' + condition + '"]')
          .check();
        const order = page.getByRole("group", { name: "アルゴリズムの実施順" });
        const algorithm = (name: string) =>
          order.getByRole("button", { name, exact: true });
        await algorithm("Boston").dragTo(algorithm("TTC"));
        await expect(order.getByRole("button")).toHaveText([
          "1DA",
          "2TTC",
          "3Boston",
        ]);
        approveStart(page);
        await page
          .getByRole("button", { name: "グループ分けして開始" })
          .click();
        if (source === "classroom") {
          await expect(
            page.getByRole("heading", { name: "進行状況", exact: true }),
          ).toBeVisible();
          await page.goto("/room/" + code);
        } else {
          await page
            .getByRole("combobox", { name: "応募者", exact: true })
            .selectOption("2");
        }
        await expect(page.getByText(/技術系|企画系|奇数|偶数/)).toHaveCount(0);
        const applicantHeading = page.getByRole("heading", {
          name: /^あなたは応募者 \d+です$/,
        });
        const applicantId = (await applicantHeading.innerText()).match(
          /\d+/,
        )![0];
        if (source === "demo") expect(applicantId).toBe("2");
        const companies = page.getByRole("region", {
          name: "企業別得点と採用枠",
        });
        await expect(companies.locator("tbody tr td:first-of-type")).toHaveText(
          companyIds.map((_, i) => (i < 2 ? "優良企業" : "一般企業")),
        );
        const payoffCells = companies.locator("tbody tr td:nth-of-type(2)");
        const payoffs = await payoffCells.allTextContents();
        const expectedPoints =
          companyCount === 3
            ? [16, 9, 2]
            : companyIds.map((_, i) => companyCount + 1 - i);
        expect(payoffs.map(Number).sort((a, b) => b - a)).toEqual(
          expectedPoints,
        );
        expect(payoffs.every((value) => /^\d+$/.test(value))).toBe(true);
        await expect(
          page.getByRole("table", { name: "応募者別の得点表" }),
        ).toHaveCount(showPeers ? 1 : 0);
        await expect(
          page.getByRole("table", { name: "企業の優先順位" }),
        ).toHaveCount(showFirms ? 1 : 0);
        await expect(
          page.getByRole("heading", { name: "共通抽選順" }),
        ).toHaveCount(0);
        const firms = page.getByRole("region", { name: "企業の優先順位" });
        const peers = page.getByRole("region", { name: "応募者別の得点表" });
        if (showFirms) {
          const region = firms;
          await expect(region.getByRole("columnheader")).toHaveText([
            "A",
            "B",
            "C",
          ]);
          await expect(region.getByRole("rowheader")).toHaveCount(0);
          for (const col of [1, 2, 3])
            priorityColumns.push(
              await region
                .locator(`tbody td:nth-child(${col})`)
                .allTextContents(),
            );
        }
        if (showPeers) {
          const region = peers;
          await expect(
            region.getByRole("columnheader").first(),
          ).toHaveAccessibleName("応募者");
          await expect(region.locator("tbody tr")).toHaveCount(35);
          peerPayoffs = await region
            .locator("tbody tr")
            .evaluateAll((rows) =>
              rows.map((row) =>
                Array.from(row.querySelectorAll("td"), (cell) =>
                  Number(cell.textContent),
                ),
              ),
            );
          await expect(region.locator("td strong")).toHaveCount(0);
          expect(
            await region.evaluate((el) => {
              el.scrollTop = el.scrollHeight;
              return el.scrollTop > 0;
            }),
          ).toBe(true);
        }
        await ensureFits(page);
        if (condition === "full") {
          for (const width of [320, 768, 1280]) {
            await page.setViewportSize({ width, height: 900 });
            const upper = (await firms.boundingBox())!;
            const lower = (await peers.boundingBox())!;
            expect(lower.y).toBeGreaterThan(upper.y + upper.height);
          }
        }
        const methods = ["DA", "TTC", "Boston"],
          reports = [["C"], ["B", "A"], ["A"]];
        for (const [i, method] of methods.entries()) {
          await expect(
            page.getByRole("heading", {
              name: "ラウンド " + (i + 1) + " / 3 · " + method,
            }),
          ).toBeVisible();
          await expect(payoffCells).toHaveText(payoffs);
          await expect(applicantHeading).toHaveText(
            `あなたは応募者 ${applicantId}です`,
          );
          await expect(page.locator(".matching-order")).toHaveText("—");
          await expect(
            page.getByRole("table", { name: "アルゴリズム別の採用結果" }),
          ).toHaveCount(0);
          for (const id of reports[i])
            await page
              .getByRole("button", { name: "企業 " + id, exact: true })
              .click();
          await page.getByRole("button", { name: "順位を提出" }).click();
        }
        const result = page.getByRole("table", {
          name: "アルゴリズム別の採用結果",
        });
        await expect(result.getByRole("rowheader")).toHaveText(methods);
        await expect(applicantHeading).toHaveText(
          `あなたは応募者 ${applicantId}です`,
        );
        await expect(result.locator("tbody tr td:first-of-type")).toHaveText([
          "C",
          "B › A",
          "A",
        ]);
        for (const row of await result.locator("tbody tr").all()) {
          const hire = await row.locator("td").nth(1).innerText();
          expect(await row.locator("td").nth(2).innerText()).toBe(
            hire === "未採用" ? "0" : payoffs[companyIds.indexOf(hire)],
          );
        }
        if (source === "demo")
          await page.getByRole("button", { name: "教員画面を見る" }).click();
        else await page.goto("/room/" + code + "?entry=teacher");
        await expect(
          page.getByRole("heading", { name: "アルゴリズム別の結果" }),
        ).toBeVisible();
        if (condition === "own") {
          const attendance = page.getByRole("complementary", {
            name: "出席表",
          });
          if (source === "classroom") {
            await expect(
              attendance.getByRole("cell", { name: "提出済み" }),
            ).toHaveCount(3);
          } else {
            await expect(attendance).toHaveCount(0);
            await page
              .getByRole("button", { name: "安定グループの説明" })
              .click();
            const dialog = page.getByRole("dialog", {
              name: "安定グループの説明",
            });
            await expect(dialog).toContainText("ブロッキングペア");
            await dialog.getByRole("button", { name: "閉じる" }).click();
          }
        }
        const hires = page.getByRole("table", { name: "個別の採用結果" });
        await expect(
          hires.getByRole("columnheader", {
            name: source === "classroom" ? "学籍番号" : "ニックネーム",
            exact: true,
          }),
        ).toBeVisible();
        const nick = hires.getByRole("cell", {
          name: source === "classroom" ? "0012345" : "—",
          exact: true,
        });
        await expect(nick).toHaveCount(3);
        await expect(
          hires.getByRole("cell", { name: "ロボット", exact: true }).first(),
        ).toBeVisible();
        await ensureFits(page);
        const pending = page.waitForEvent("download");
        await page.getByText("CSVを保存", { exact: true }).click();
        const download = await pending;
        const csv = await readFile((await download.path())!, "utf8");
        expect(csv).toContain('"reported_length"');
        const [header, ...lines] = csv
          .trim()
          .split("\r\n")
          .map((line) => line.slice(1, -1).split('","'));
        for (const line of lines) {
          const scores = line[header.indexOf("payoffs")].split(">").map(Number);
          expect(line[header.indexOf("information_condition")]).toBe(condition);
          if (showPeers)
            expect(scores).toEqual(
              peerPayoffs[Number(line[header.indexOf("applicant")]) - 1],
            );
          if (line[header.indexOf("applicant")] === applicantId)
            expect(scores).toEqual(payoffs.map(Number));
          expect(line[header.indexOf("company_types")].split(">")).toEqual(
            companyIds.map((_, i) => (i < 2 ? "excellent" : "regular")),
          );
          if (line[header.indexOf("seat_type")] === "robot")
            expect(line[header.indexOf("reported_ranking")]).toBe(
              line[header.indexOf("true_ranking")],
            );
          expect([...scores].sort((a, b) => b - a)).toEqual(expectedPoints);
          const hire = line[header.indexOf("hire")];
          expect(Number(line[header.indexOf("points")])).toBe(
            hire === "unmatched" ? 0 : scores[companyIds.indexOf(hire)],
          );
        }
        if (showFirms) {
          const seats = lines.filter(
            (line) => line[header.indexOf("round")] === "1",
          );
          const draw = seats
            .find((line) => line[header.indexOf("applicant")] === "1")!
            [header.indexOf("common_lottery")].split(">");
          for (const [col, company] of ["A", "B", "C"].entries()) {
            const preferred = new Set(
              seats
                .filter(
                  (line) =>
                    line[header.indexOf("priority_company")] === company,
                )
                .map((line) => line[header.indexOf("applicant")]),
            );
            expect(priorityColumns[col]).toEqual([
              ...draw.filter((id) => preferred.has(id)),
              ...draw.filter((id) => !preferred.has(id)),
            ]);
          }
        }
        if (source === "classroom")
          expect(csv.split('"0012345"')).toHaveLength(4);
      },
    );
  }
