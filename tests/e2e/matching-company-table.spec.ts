import { expect, test, type Page } from "@playwright/test";
import { signInTeacher } from "./helpers/teacher-login";

async function checkCompanyTable(page: Page, count: number) {
  const table = page.getByRole("region", { name: "企業別得点と採用枠" });
  const panel = page.locator("section").filter({ has: table });
  await expect(panel.getByRole("heading")).toHaveCount(1);
  await expect(panel.getByRole("heading")).toHaveText(/^応募者 \d+$/);
  await expect(panel).not.toContainText("グループ 1");
  await expect(panel).not.toContainText("未採用者は順に応募します");
  await expect(table.locator("tbody tr")).toHaveCount(count);

  for (const [width, height] of [
    [1832, 1178],
    [1280, 720],
    [390, 844],
    [320, 740],
  ]) {
    await page.setViewportSize({ width, height });
    const geometry = await table.evaluate((region) => {
      const bounds = region.getBoundingClientRect();
      const rows = region.querySelectorAll("tbody tr");
      return {
        headerVisible:
          region.querySelector("thead")!.getBoundingClientRect().top >=
          bounds.top,
        tenthBottom: rows[9].getBoundingClientRect().bottom - bounds.top,
        visibleBottom: region.clientTop + region.clientHeight,
        scrollTop: region.scrollTop,
        scrollRange: region.scrollHeight - region.clientHeight,
        horizontalRange: region.scrollWidth - region.clientWidth,
      };
    });
    expect(geometry.scrollTop).toBe(0);
    expect(geometry.headerVisible).toBe(true);
    expect(geometry.tenthBottom).toBeLessThanOrEqual(
      geometry.visibleBottom + 1,
    );
    expect(geometry.horizontalRange).toBe(0);
    await expect(
      table.getByRole("rowheader", { name: "J", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    if (width < 768) {
      const ranking = page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name: "志望順位" }) });
      const leftCard = await panel.boundingBox();
      const rankingCard = await ranking.boundingBox();
      expect(rankingCard!.y).toBeGreaterThanOrEqual(
        leftCard!.y + leftCard!.height,
      );
    }
    if (count === 10) expect(geometry.scrollRange).toBe(0);
    else expect(geometry.scrollRange).toBeGreaterThan(0);
  }
}

test("the DA demo shows companies A through J without scrolling the table", async ({
  page,
}) => {
  await signInTeacher(page.request);
  await page.goto("/matching/demo");
  await page.getByLabel("アルゴリズム").selectOption("da");
  await page.getByRole("button", { name: "デモを作成" }).click();
  await page.getByLabel("1グループの応募者数").fill("15");
  await page.getByLabel("1グループの企業数").fill("10");
  await page.getByRole("button", { name: "グループ分けして開始" }).click();
  await checkCompanyTable(page, 10);
  await page.getByRole("button", { name: "企業 J", exact: true }).click();
  await page.getByRole("button", { name: "順位を提出" }).click();
  await expect(page.getByRole("button", { name: "順位を提出" })).toHaveCount(0);
  await expect(page.locator(".matching-order")).toHaveText("J");
});

test("a live applicant can see ten companies and scroll to later rows", async ({
  page,
  request,
}) => {
  await signInTeacher(request);
  const created = await request.post("/api/matching/rooms", {
    data: {
      title: "Company table",
      password: "room-password",
      grouping: "attendance",
      treatment: "da",
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code;
  await expect(
    await page.request.post(api + "/join", {
      data: { nickname: "Student", pin: "4321" },
    }),
  ).toBeOK();
  await expect(
    await request.post(api + "/matching?session=teacher", {
      data: {
        action: "start",
        grouping: { by: "size", value: 15, companyCount: 15 },
      },
    }),
  ).toBeOK();
  await page.goto("/room/" + code);
  await checkCompanyTable(page, 15);
  const region = page.getByRole("region", { name: "企業別得点と採用枠" });
  await region.focus();
  await region.press("End");
  await expect
    .poll(() =>
      region.evaluate(
        (el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
      ),
    )
    .toBe(true);
  await expect(
    region.getByRole("rowheader", { name: "O", exact: true }),
  ).toBeInViewport();
});
