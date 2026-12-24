import { expect, type APIRequestContext, type Page } from "@playwright/test";

export function approveStart(page: Page) {
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    expect(dialog.message()).toMatch(/開始|始め|Start|start|开始/);
    await dialog.accept();
  });
}

export async function startMatching(
  request: APIRequestContext,
  path: string,
  grouping?: object,
) {
  const status = async () => {
    const r = await request.get(path);
    await expect(r).toBeOK();
    return r.json();
  };
  const { joined, controls, settingsRevision } = await status();
  await expect(
    await request.post(path, {
      data: {
        action: "start",
        grouping,
        joined,
        expectedControl: controls?.revision ?? 0,
        settingsRevision,
      },
    }),
  ).toBeOK();
  await expect
    .poll(async () => (await status()).phase, {
      timeout: 18000,
      intervals: [5000, 500],
    })
    .toBe("running");
}
