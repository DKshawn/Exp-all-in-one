import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext } from "@playwright/test";
import type { SessionView } from "../../../src/experiments/emh/session-types";

// Only pass codes returned by the current test's own create request.
export async function removeFixture(
  request: APIRequestContext,
  code: string,
  kind?: "emh" | "judgment" | "institutions",
  accessKey?: string,
) {
  const base = "/api/rooms/" + code;
  if (kind === "emh") {
    const url = base + "/emh?session=teacher";
    const snapshot = await request.get(url);
    await expect(snapshot).toBeOK();
    const { state }: { state: SessionView } = await snapshot.json();
    if (state.status === "running")
      await expect(
        await request.post(url, {
          data: {
            scope: "session",
            requestId: randomUUID(),
            command: {
              kind: "finish-all",
              expectedMarkets: state.markets.map((m) => m.phaseKey ?? ""),
              expectedRevision: state.revision,
            },
          },
        }),
      ).toBeOK();
  } else if (kind === "judgment") {
    const url = base + "/judgment?session=teacher";
    const snapshot = await request.get(url);
    await expect(snapshot).toBeOK();
    const view = await snapshot.json();
    if (view.lesson?.status === "active")
      await expect(
        await request.post(url, {
          data: {
            kind: "end",
            lessonId: view.lesson.id,
            requestId: randomUUID(),
            expectedRevision: view.revision,
          },
        }),
      ).toBeOK();
  } else if (kind === "institutions") {
    const snapshot = await request.get(base + "?session=teacher");
    await expect(snapshot).toBeOK();
    const view = await snapshot.json();
    if (view.phase !== "waiting" && view.phase !== "finished")
      await expect(
        await request.post(base + "/commands?session=teacher", {
          data: {
            requestId: randomUUID(),
            expectedRound: view.round,
            expectedStage: view.study.market.stageKey,
            command: {
              type: "finish",
              checkpoint: view.study.teacher.checkpoint,
            },
          },
        }),
      ).toBeOK();
  }
  await expect(
    await request.post("/api/rooms/manage", {
      data: { action: "archive", code, accessKey },
    }),
  ).toBeOK();
  await expect(
    await request.delete(base, {
      data: { confirmed: true, confirmation: code, accessKey },
    }),
  ).toBeOK();
}
