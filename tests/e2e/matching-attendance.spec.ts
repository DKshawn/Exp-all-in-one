import { expect, test, type BrowserContext } from "@playwright/test";
import { signInTeacher } from "./helpers/teacher-login";

test("Chen attendance follows joined students through regrouping and early closure", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await signInTeacher(page.request);
  const created = await page.request.post("/api/matching/rooms", {
    data: { title: "Chen", password: "room-password", grouping: "attendance" },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const room = "/room/" + code;
  const join = "/api/rooms/" + code + "/join";
  const api = "/api/rooms/" + code + "/matching";
  await page.goto(room + "?entry=teacher");
  const roster = page.getByRole("complementary", { name: "出席表" });
  await expect(roster).toContainText("入室済み 0");
  const names = ["Sora", "Hana", "001204", "Ren"];
  const contexts: BrowserContext[] = [];
  const row = (name: string) =>
    roster.getByRole("row").filter({
      has: page.getByRole("rowheader", { name, exact: true }),
    });
  async function snapshot(name: string) {
    const path = testInfo.outputPath(name + ".png");
    await page.screenshot({ path });
    await testInfo.attach(name, { path, contentType: "image/png" });
  }
  try {
    for (const nickname of names) {
      const ctx = await browser.newContext({ baseURL });
      contexts.push(ctx);
      await expect(
        await ctx.request.post(join, { data: { nickname, pin: "1234" } }),
      ).toBeOK();
    }
    await expect(
      await contexts[0].request.post(join, {
        data: { nickname: names[0], pin: "1234" },
      }),
    ).toBeOK();
    await expect(roster).toContainText("入室済み 4");
    await expect(roster.getByRole("rowheader")).toHaveText(names);
    await expect(row(names[0]).getByRole("cell")).toHaveText([
      "未開始",
      "未開始",
      "未開始",
    ]);
    const studentPage = await contexts[0].newPage();
    await studentPage.goto(room);
    const checkPrivacy = async () => {
      const response = await contexts[0].request.get(api + "?session=student");
      await expect(response).toBeOK();
      const payload = await response.text();
      expect(payload).not.toContain('"attendance"');
      expect(payload).not.toContain(names[1]);
      await expect(
        studentPage.getByText("出席表", { exact: true }),
      ).toHaveCount(0);
      await expect(
        studentPage.getByText(names[1], { exact: true }),
      ).toHaveCount(0);
      const forbidden = await contexts[0].request.get(api + "?session=teacher");
      expect([401, 403]).toContain(forbidden.status());
    };
    await checkPrivacy();
    await page
      .getByRole("spinbutton", { name: "企業数", exact: true })
      .fill("3");
    await page.getByLabel("1グループの応募者数").fill("3");
    await page.getByLabel("アルゴリズムの実施順").selectOption("1");
    const controls = page
      .getByRole("heading", { name: "実験設定", exact: true })
      .locator("..");
    const left = (await controls.boundingBox())!,
      right = (await roster.boundingBox())!;
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
    await snapshot("teacher-attendance-waiting");
    await page.getByRole("button", { name: "グループ分けして開始" }).click();
    await expect(
      page.getByRole("heading", { name: "進行状況", exact: true }),
    ).toBeVisible();
    await expect(row(names[0]).getByRole("cell")).toHaveText([
      "未提出",
      "未開始",
      "未開始",
    ]);
    const groups: number[] = [];
    for (const ctx of contexts) {
      const view = await ctx.request.get(api + "?session=student");
      await expect(view).toBeOK();
      groups.push((await view.json()).market);
    }
    expect(new Set(groups).size).toBe(2);
    const submit = async (ctx: BrowserContext, round: number) => {
      await expect(
        await ctx.request.post(api + "?session=student", {
          data: { action: "submit", round, report: ["B"] },
        }),
      ).toBeOK();
    };
    for (const ctx of contexts) await submit(ctx, 1);
    await expect(row(names[0]).getByRole("cell")).toHaveText([
      "提出済み",
      "未提出",
      "未開始",
    ]);
    for (const [i, ctx] of contexts.entries())
      if (groups[i] === groups[0]) await submit(ctx, 2);
    for (const [i, name] of names.entries()) {
      await expect(row(name).getByRole("cell")).toHaveText([
        "提出済み",
        groups[i] === groups[0] ? "提出済み" : "未提出",
        "未開始",
      ]);
    }
    await expect(roster.getByRole("rowheader")).toHaveText(names);
    await checkPrivacy();
    await snapshot("teacher-attendance-desktop");
    await page.setViewportSize({ width: 390, height: 844 });
    await roster.scrollIntoViewIfNeeded();
    const progress = (await page
      .getByRole("heading", { name: "進行状況", exact: true })
      .locator("..")
      .boundingBox())!;
    const mobileRoster = (await roster.boundingBox())!;
    expect(mobileRoster.y).toBeGreaterThanOrEqual(progress.y + progress.height);
    const rosterTable = (await roster.getByRole("region").boundingBox())!;
    const groupCard = (await page
      .getByRole("heading", { name: "グループ別の進行状況" })
      .locator("..")
      .boundingBox())!;
    expect(mobileRoster.y + mobileRoster.height).toBeGreaterThanOrEqual(
      rosterTable.y + rosterTable.height,
    );
    expect(groupCard.y).toBeGreaterThanOrEqual(
      mobileRoster.y + mobileRoster.height,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await snapshot("teacher-attendance-mobile");
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByRole("button", { name: "実験を終了", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "終了する", exact: true })
      .click();
    const help = page.getByRole("button", { name: "安定グループの説明" });
    const results = page.getByRole("table").filter({ has: help });
    await expect(results.locator("tbody tr td:last-child")).toHaveText([
      /[/] 2$/,
      /[/] 1$/,
      "0 / 0",
    ]);
    await expect(roster.getByRole("rowheader")).toHaveText(names);
    await checkPrivacy();
    await help.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "安定グループの説明" });
    await expect(dialog).toContainText("真の志望順位");
    await expect(dialog).toContainText("空き枠");
    await expect(dialog).toContainText("ロボット");
    await snapshot("teacher-stability-help");
    await page.keyboard.press("Escape");
    await expect(help).toBeFocused();
    await help.click();
    await dialog.getByRole("button", { name: "閉じる" }).click();
    await expect(dialog).toHaveCount(0);
    for (const [language, attendance, title, description] of [
      ["en", "Attendance", "About stable groups", "no blocking pairs"],
      ["zh-CN", "出席表", "稳定组说明", "没有阻挡对"],
    ]) {
      await page
        .getByRole("banner")
        .getByRole("combobox")
        .selectOption(language);
      await expect(
        page
          .getByRole("complementary", { name: attendance })
          .getByRole("rowheader"),
      ).toHaveText(names);
      await page.getByRole("button", { name: title }).press("Space");
      await expect(page.getByRole("dialog", { name: title })).toContainText(
        description,
      );
      await page.keyboard.press("Escape");
    }
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
});
