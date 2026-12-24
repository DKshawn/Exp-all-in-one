import assert from "node:assert/strict";
import test from "node:test";
import {
  StudentStore,
  studentChange,
  studentMessage,
} from "../src/lib/student-recovery";
import { translator } from "../src/lib/ui-language";

test("teacher corrections are announced once, in context, without changing ordinary rounds", () => {
  const pending = { waiting: true, starting: true };
  const open = { waiting: true };
  assert.equal(studentChange(undefined, open), undefined);
  assert.equal(studentChange(pending, pending), undefined);
  assert.equal(studentChange(pending, open), "cancel");
  assert.equal(studentChange(pending, { ...open, preTask: true }), "preTask");
  assert.equal(studentChange(pending, { ...open, submitted: true }), "saved");
  assert.equal(studentChange(pending, { task: 1 }), undefined);
  assert.equal(
    studentChange(
      { waiting: true, task: 1, deadline: null },
      { task: 1, deadline: 150 },
    ),
    undefined,
  );
  assert.equal(studentChange({ position: 0 }, { position: 1 }), "next");
  assert.equal(studentChange({ position: 1 }, { position: 0 }), "back");
  assert.equal(studentChange({ withdrawn: true }, open), "restored");
  assert.equal(studentChange({ assigned: true }, open), "assigned");
  assert.equal(studentChange({}, { ended: true }), "ended");
  assert.equal(studentChange({}, { interrupted: true }), "interrupted");
});

test("resuming a timer does not look like a deadline extension or a second submission", () => {
  const active = { task: 1, deadline: 120 };
  const paused = { ...active, paused: true };
  assert.equal(studentChange(active, paused), "pause");
  assert.equal(studentChange(paused, { ...active, deadline: 130 }), "resume");
  assert.equal(
    studentChange(paused, { ...active, submitted: true }),
    "resumeSubmitted",
  );
  assert.equal(studentChange(paused, { task: 2 }), undefined);
  assert.equal(studentChange(active, { ...active, deadline: 150 }), "deadline");
  const closing = { ...active, deadline: 30, forced: true };
  assert.equal(studentChange(active, closing), "closing");
  assert.equal(
    studentChange(closing, { ...active, deadline: null }),
    "undoClose",
  );
  assert.equal(studentChange(closing, { ...active, task: 2 }), undefined);
  assert.equal(
    studentChange(closing, { ...active, submitted: true }),
    undefined,
  );
  for (const lang of ["ja", "zh-CN", "en"] as const) {
    const t = translator(lang);
    assert.ok(studentMessage("preTask", t));
    assert.notEqual(
      studentMessage("resume", t),
      studentMessage("resumeSubmitted", t),
    );
    assert.equal(studentMessage(undefined, t), "");
  }
});

test("drafts stay scoped to the current participant and task, including zero and blank values", () => {
  const demo = new StudentStore();
  demo.save("seat.1", "r1", { cutoff: 0, blank: "", ranking: ["B", "A"] });
  assert.equal(demo.draft("seat.2", "r1"), undefined);
  assert.equal(demo.draft("seat.1", "r2"), undefined);
  assert.equal(new StudentStore().draft("seat.1", "r1"), undefined);
  assert.deepEqual(demo.draft("seat.1", "r1"), {
    cutoff: 0,
    blank: "",
    ranking: ["B", "A"],
  });
  demo.save("seat.1", "r2", { cutoff: 35 });
  demo.discard("seat.1", "r1");
  assert.equal(demo.draft("seat.1", "r2")?.cutoff, 35);
  demo.discard("seat.1", "r2");
  assert.equal(demo.draft("seat.1", "r2"), undefined);
});

test("same-tab restore is isolated by admission, with an in-memory fallback", () => {
  const previous = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  const items = new Map<string, string>();
  try {
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
        removeItem: (key: string) => items.delete(key),
      },
    });
    new StudentStore("first.room").save("pgg", "pre", { c0: "0" });
    assert.equal(new StudentStore("first.room").draft("pgg", "pre")?.c0, "0");
    assert.equal(
      new StudentStore("first.other").draft("pgg", "pre"),
      undefined,
    );
    assert.equal(
      new StudentStore("second.room").draft("pgg", "pre"),
      undefined,
    );
    new StudentStore("first.room").discard("pgg");
    assert.equal(items.size, 0);
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      get() {
        throw new Error("disabled");
      },
    });
    const memory = new StudentStore("first.room");
    memory.save("chen", "r1", { ranking: ["C"] });
    assert.deepEqual(memory.draft("chen", "r1")?.ranking, ["C"]);
  } finally {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});
