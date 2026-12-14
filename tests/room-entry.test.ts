import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import {
  DEFAULT_ENTRY_FIELDS as entryFields,
  LEGACY_ENTRY_FIELDS,
  entryIssue,
  isEntryFields,
  idHeader,
} from "../src/lib/entry-fields";
import { watchRoomEntry, type RoomEntry } from "../src/lib/room-entry";

function setup(t: TestContext) {
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  Object.assign(globalThis, { window: page, document: page });
  const cleanups: (() => void)[] = [];
  t.after(() => {
    for (const stop of cleanups) stop();
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(AbortSignal, "timeout", (ms: number) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), ms);
    return controller.signal;
  });
  const states: RoomEntry[] = [];
  const start = (code = "TEST22") => {
    const stop = watchRoomEntry(code, (state) => states.push(state));
    cleanups.push(stop);
    t.mock.timers.tick(150);
    return stop;
  };
  const tick = async (ms: number) => {
    t.mock.timers.tick(ms);
    await setImmediate();
  };
  return { page, states, start, tick };
}

test("an unanswered lookup times out and retries only the room check", async (t) => {
  const { page, states, start, tick } = setup(t);
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", (url: string, init: RequestInit) => {
    requests.push(init.method + " " + url);
    if (requests.length > 1)
      return Promise.resolve(Response.json({ experiment: "pgg", entryFields }));
    return new Promise<Response>((_, reject) => {
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
    });
  });
  start();
  await tick(7900);
  assert.equal(states.at(-1)?.status, "checking");
  await tick(100);
  assert.equal(states.at(-1)?.status, "retrying");
  await tick(1500);
  assert.deepEqual(states.at(-1), {
    code: "TEST22",
    experiment: "pgg",
    entryFields,
  });
  page.dispatchEvent(new Event("online"));
  await tick(15000);
  assert.deepEqual(requests, Array(2).fill("GET /api/rooms/TEST22/entry"));
});

test("wake cancels a stuck lookup and a late reply cannot replace the new form", async (t) => {
  const { page, states, start, tick } = setup(t);
  let release!: (response: Response) => void;
  let calls = 0;
  t.mock.method(globalThis, "fetch", () =>
    ++calls === 1
      ? new Promise<Response>((resolve) => {
          release = resolve;
        })
      : Promise.resolve(Response.json({ experiment: "judgment", entryFields })),
  );
  start();
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  assert.equal(calls, 1);
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  await setImmediate();
  release(Response.json({ experiment: "pgg", entryFields }));
  await tick(15000);
  assert.deepEqual(states, [
    { code: "TEST22", experiment: "judgment", entryFields },
  ]);
  assert.equal(calls, 2);
});

test("changing codes cancels backoff, and a missing room waits for correction", async (t) => {
  const { page, states, start, tick } = setup(t);
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    urls.push(url);
    return Response.json(
      { error: "unavailable" },
      { status: urls.length === 1 ? 503 : 404 },
    );
  });
  const stop = start();
  await setImmediate();
  assert.equal(states.at(-1)?.status, "retrying");
  stop();
  start("NEXT33");
  await setImmediate();
  page.dispatchEvent(new Event("online"));
  await tick(15000);
  assert.deepEqual(states.at(-1), { code: "NEXT33", status: "invalid" });
  assert.deepEqual(urls, [
    "/api/rooms/TEST22/entry",
    "/api/rooms/NEXT33/entry",
  ]);
});

test("teacher defaults collect a nickname and student ID without a reentry PIN", () => {
  assert.deepEqual(entryFields, {
    nickname: true,
    studentId: true,
    pin: false,
  });
  const student = { nickname: "Hana", studentId: "1234567" };
  assert.equal(entryIssue(entryFields, student, true), undefined);
  assert.equal(
    entryIssue(entryFields, { ...student, pin: "1234" }, false),
    "ENTRY_FIELDS_MISMATCH",
  );
  assert.equal(entryIssue(LEGACY_ENTRY_FIELDS, student, false), "PIN_REQUIRED");
});

test("room admission rules have six valid combinations and reject hidden values", () => {
  let valid = 0;
  for (const nickname of [true, false])
    for (const studentId of [true, false])
      for (const pin of [true, false]) {
        const fields = { nickname, studentId, pin };
        assert.equal(isEntryFields(fields), studentId || pin);
        if (!isEntryFields(fields)) continue;
        valid++;
        const input = {
          ...(nickname ? { nickname: "桜" } : {}),
          ...(studentId ? { studentId: "1234567" } : {}),
          ...(pin ? { pin: "1234" } : {}),
        };
        assert.equal(entryIssue(fields, input, true), undefined);
        for (const key of ["nickname", "studentId", "pin"] as const) {
          const error = entryIssue(fields, { ...input, [key]: "" }, false);
          assert.equal(
            error,
            !fields[key]
              ? "ENTRY_FIELDS_MISMATCH"
              : key === "studentId"
                ? "STUDENT_ID_REQUIRED"
                : key === "nickname"
                  ? "NICKNAME_REQUIRED"
                  : "PIN_REQUIRED",
          );
        }
      }
  assert.equal(valid, 6);
  assert.equal(
    entryIssue(entryFields, { studentId: "1234567" }, false),
    undefined,
  );
  assert.equal(
    entryIssue(
      LEGACY_ENTRY_FIELDS,
      { studentId: "1234567", pin: "1234" },
      false,
    ),
    "NICKNAME_REQUIRED",
  );
  assert.equal(isEntryFields({ ...entryFields, pin: "false" }), false);
  assert.equal(
    entryIssue(entryFields, { studentId: "ABC", nickname: "A" }, true),
    "STUDENT_ID_INVALID",
  );
  assert.equal(
    entryIssue(entryFields, { studentId: "ABC", nickname: "A" }, false),
    undefined,
  );
  assert.equal(
    entryIssue(
      LEGACY_ENTRY_FIELDS,
      { studentId: "AB", nickname: "A", pin: "abcd" },
      false,
    ),
    "PIN_INVALID",
  );
  assert.equal(idHeader("1234567"), "student_id");
  assert.equal(idHeader("#1234567"), "participant_no");
});

test("an incomplete room response never enables guessing the entry fields", async (t) => {
  const { states, start, tick } = setup(t);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      calls++
        ? { experiment: "matching", entryFields }
        : { experiment: "matching" },
    ),
  );
  start();
  await setImmediate();
  assert.equal(states.at(-1)?.status, "retrying");
  await tick(1500);
  assert.deepEqual(states.at(-1), {
    code: "TEST22",
    experiment: "matching",
    entryFields,
  });
});
