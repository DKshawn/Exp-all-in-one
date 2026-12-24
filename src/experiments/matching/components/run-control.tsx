"use client";
import { StudentNotice } from "@/components/student-recovery";
import type { StudentStatus } from "@/lib/student-recovery";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { launchMs, type Controls } from "../control";

export function RunControl({
  student,
  controls,
  serverNow,
  teacher,
  running,
  busy,
  onChange,
  children,
}: {
  student?: StudentStatus;
  controls?: Controls;
  serverNow?: number;
  teacher: boolean;
  running: boolean;
  busy?: boolean;
  onChange: (action: "cancelStart" | "pause" | "resume") => void;
  children: ReactNode;
}) {
  const t = translator(useExperimentLanguage());
  const [remaining, setRemaining] = useState(5);
  const starts = controls?.startsAt;
  const paused = controls?.pausedAt !== undefined;
  useEffect(() => {
    if (starts === undefined) return;
    const left = starts - (serverNow ?? Date.now()),
      base = performance.now();
    const tick = () =>
      setRemaining(
        Math.max(0, Math.ceil((left + base - performance.now()) / 1000)),
      );
    const timer = setInterval(tick, 150);
    tick();
    return () => clearInterval(timer);
  }, [starts, serverNow]);
  const hidden = paused || starts !== undefined;
  return (
    <>
      <StudentNotice
        name="matching"
        hidden={teacher}
        state={
          student
            ? {
                ...student,
                waiting: !running,
                starting: starts !== undefined,
                paused,
                pauseShown: true,
              }
            : null
        }
      />
      {(hidden || (teacher && running)) && (
        <div className="matching-actions">
          {hidden && (
            <strong role="status">
              {paused
                ? t("一時停止中", "已暂停", "Paused")
                : t("開始まで", "即将开始", "Starting in") +
                  " " +
                  remaining +
                  " s"}
            </strong>
          )}
          {teacher && (
            <button
              className="button secondary small-button"
              type="button"
              disabled={busy || (starts !== undefined && !remaining)}
              onClick={() =>
                onChange(
                  paused
                    ? "resume"
                    : starts !== undefined
                      ? "cancelStart"
                      : "pause",
                )
              }
            >
              {paused
                ? t("再開", "继续", "Resume")
                : starts !== undefined
                  ? t("開始を取り消す", "取消开始", "Cancel start")
                  : t("一時停止", "暂停", "Pause")}
            </button>
          )}
        </div>
      )}
      <div style={{ display: hidden ? "none" : "contents" }} inert={hidden}>
        {children}
      </div>
    </>
  );
}
export function useDemoControl(onResume?: (duration: number) => void) {
  const [state, setState] = useState<Controls>({ revision: 0 });
  const pending = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (state.startsAt === undefined) return;
    const timer = setTimeout(
      () => {
        const start = pending.current;
        if (!start) return;
        pending.current = null;
        setState({ revision: 2 });
        start();
      },
      Math.max(0, state.startsAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [state.startsAt]);
  function reset() {
    pending.current = null;
    setState({ revision: 0 });
  }
  function launch(start: () => void) {
    pending.current = start;
    setState({ revision: 1, startsAt: Date.now() + launchMs });
  }
  function change(action: "pause" | "resume" | "cancelStart") {
    const now = Date.now();
    if (action === "cancelStart") return reset();
    if (action === "pause") setState({ ...state, pausedAt: now });
    else if (state.pausedAt !== undefined) {
      const from = state.pausedAt;
      onResume?.(now - from);
      setState({
        ...state,
        pausedAt: undefined,
        pauses: [...(state.pauses ?? []), { from, to: now }],
      });
    }
  }
  return { state, change, launch, reset };
}
