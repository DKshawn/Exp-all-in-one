import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/client";
import type { GroupingUpdate } from "../grouping";

export type SaveGrouping = (
  setting: GroupingUpdate,
  revision: number,
) => Promise<void>;
type Status = "idle" | "pending" | "saving" | "saved" | "failed" | "conflict";

// Only edits schedule writes. Attendance polling and rendering a saved form never do.
export function useGroupingSave(revision: number, save: SaveGrouping) {
  const [state, setState] = useState<{ revision: number; status: Status }>({
    revision,
    status: "idle",
  });
  const pending = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sequence = useRef(revision);
  const latest = useRef(0);
  function cancel() {
    clearTimeout(timer.current);
    pending.current = null;
    latest.current++;
    setState({
      revision: Math.max(revision, sequence.current),
      status: "idle",
    });
  }
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const write = pending.current;
    pending.current = null;
    write?.();
  }, []);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      flush();
    };
  }, [flush]);

  function schedule(setting: GroupingUpdate, immediate = false) {
    clearTimeout(timer.current);
    const edit = ++latest.current;
    pending.current = async () => {
      const next = Math.max(sequence.current, revision) + 1;
      sequence.current = next;
      setState({ revision: next, status: "saving" });
      try {
        await save(setting, next);
        if (edit === latest.current)
          setState({ revision: next, status: "saved" });
      } catch (error) {
        if (edit !== latest.current) return;
        const conflict =
          error instanceof ApiError && error.code === "SETTINGS_CHANGED";
        setState({ revision: next, status: conflict ? "conflict" : "failed" });
      }
    };
    if (immediate) flush();
    else {
      setState({
        revision: Math.max(revision, sequence.current),
        status: "pending",
      });
      timer.current = setTimeout(flush, 450);
    }
  }
  return { ...state, schedule, flush, cancel };
}
