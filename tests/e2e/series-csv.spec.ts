import { startMatching } from "./helpers/safe-start";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { signInTeacher } from "./helpers/teacher-login";

test("series CSV archive keeps repeated experiments separate and never saves a partial download", async ({
  page,
  request: student,
}) => {
  await signInTeacher(page.request);
  const title = "../演習:午前";
  const created = await page.request.post("/api/rooms/series", {
    data: {
      requestId: randomUUID().replaceAll("-", ""),
      password: "series-test-password",
      entryFields: { studentId: true, nickname: true, pin: false },
      steps: [
        { experiment: "matching", options: { title, grouping: "attendance" } },
        {
          experiment: "matching",
          options: { title, variant: "robot", schedule: "quick" },
        },
        { experiment: "emh", options: { title: "EMH", experiment: "exp1" } },
        {
          experiment: "institutions",
          options: {
            config: { title: "Auction", capacity: 12, rounds: 2, duration: 60 },
          },
        },
        {
          experiment: "pgg",
          options: {
            title: "PGG",
            mode: "practice",
            config: { protocol: "paired-100", size: 70 },
          },
        },
      ],
    },
  });
  await expect(created).toBeOK();
  const { code } = await created.json();
  const api = "/api/rooms/" + code;
  const series = api + "/series?session=teacher";
  try {
    await expect(
      await student.post(api + "/join", {
        data: { studentId: "0012345", nickname: '名,前"A"' },
      }),
    ).toBeOK();
    expect(
      (await student.get(api + "/series?session=student&export=csv")).status(),
    ).toBe(403);
    expect((await student.get(series + "&export=csv")).status()).toBe(401);
    const { steps } = await (
      await page.request.get(series + "&export=csv")
    ).json();
    const submit = async (path: string, data: object) =>
      expect(await page.request.post(path, { data })).toBeOK();
    await startMatching(page.request, api + "/matching?session=teacher", {
      by: "size",
      value: 3,
      companyCount: 3,
      condition: "firms",
      order: 0,
    });
    for (let round = 1; round <= 3; ++round)
      await expect(
        await student.post(api + "/matching?session=student", {
          data: { action: "submit", round, report: ["A"] },
        }),
      ).toBeOK();
    const { revision, participants } = await (
      await page.request.get(series + "&transition=1")
    ).json();
    await submit(series, {
      position: 0,
      revision,
      participants,
      intent: "next",
    });
    await page.goto("/room/" + code + "?entry=teacher&part=0");
    const save = page.getByRole("button", { name: "全実験のデータを一括保存" });
    const downloads: string[] = [];
    page.on("download", (d) => downloads.push(d.suggestedFilename()));
    await page.route(
      "**/students?*kind=results",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await save.click();
    await expect(page.locator(".series-bar [role=alert]")).toBeVisible();
    expect(downloads).toEqual([]);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      save.click(),
    ]);
    expect(downloads).toEqual(["series-" + code + "-csv.zip"]);
    const files = unzipSync(await readFile(await download.path()));
    expect(Object.keys(files)).toEqual([
      "01_演習_午前/attendance.csv",
      "01_演習_午前/matching.csv",
      "02_演習_午前/attendance.csv",
      "02_演習_午前/matching.csv",
      "03_EMH/attendance.csv",
      "04_Auction/attendance.csv",
      "04_Auction/results.csv",
      "04_Auction/trades.csv",
      "04_Auction/metrics.csv",
      "04_Auction/events.csv",
      "04_Auction/actions.csv",
      "05_PGG/attendance.csv",
      "05_PGG/results.csv",
    ]);
    const roster = await page.request.get(
      api + "/students?session=teacher&kind=attendance",
    );
    const bytes = await roster.body();
    expect(bytes.toString()).toContain('"0012345","名,前""A"""');
    for (const name of Object.keys(files).filter((name) =>
      name.endsWith("/attendance.csv"),
    ))
      expect(Buffer.from(files[name])).toEqual(bytes);
    for (const index of [0, 1]) {
      const result = await page.request.get(
        "/api/rooms/" + steps[index].code + "/matching/export?session=teacher",
      );
      expect(
        Buffer.from(files["0" + (index + 1) + "_演習_午前/matching.csv"]),
      ).toEqual(await result.body());
    }
    expect((await (await page.request.get(series)).json()).position).toBe(1);
  } finally {
    await expect(
      await page.request.post("/api/rooms/manage", {
        data: { code, action: "archive" },
      }),
    ).toBeOK();
    await expect(
      await page.request.delete(api, {
        data: { series: true, confirmed: true, confirmation: code },
      }),
    ).toBeOK();
  }
});
