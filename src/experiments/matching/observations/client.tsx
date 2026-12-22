"use client";
import { useEffect, useRef } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { roomApiHref } from "@/lib/room-session";
import {
  reports,
  buildInfo,
  type Report,
  type Observation,
  type Sample,
} from "./reports";

export function Downloads({
  code,
  generate,
}: {
  code?: string;
  generate?: (kind: Report) => string;
}) {
  const t = translator(useExperimentLanguage());
  const labels = [
    t("実施記録", "场次记录", "Session"),
    t("操作記録", "操作记录", "Interactions"),
    t("練習結果", "练习结果", "Practice"),
  ];
  return (
    <>
      {reports.map((kind, i) =>
        generate ? (
          <button
            key={kind}
            type="button"
            className="button secondary small-button"
            onClick={() => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(
                new Blob([generate(kind)], { type: "text/csv;charset=utf-8" }),
              );
              link.download = kind + ".csv";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 10000);
            }}
          >
            {labels[i]} CSV
          </button>
        ) : (
          <a
            key={kind}
            className="button secondary small-button"
            download
            href={
              roomApiHref(code!, "teacher", "/matching/observations") +
              "&report=" +
              kind
            }
          >
            {labels[i]} CSV
          </a>
        ),
      )}
    </>
  );
}

type Target =
  | { code: string; sessionTag: string }
  | { logs: Map<string, Observation>; participant: number };
function channel(target: Target) {
  const pending = new Map<string, Sample>();
  let timer: number | undefined;
  const flush = () => {
    window.clearTimeout(timer);
    timer = undefined;
    if (!pending.size || !("code" in target)) return;
    const samples = Array.from(pending.values());
    pending.clear();
    const payload = JSON.stringify({ sessionTag: target.sessionTag, samples });
    const send = async () =>
      fetch(roomApiHref(target.code, "student", "/matching/observations"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
        signal:
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(8000)
            : undefined,
      }).then((r) => {
        if (r.status >= 500) throw Error();
      });
    void send().catch(() =>
      window.setTimeout(() => void send().catch(() => {}), 1500),
    );
  };
  return {
    flush,
    save(s: Sample, urgent: boolean) {
      if ("logs" in target) {
        target.logs.set(s.id, {
          sample: { ...s },
          participant: target.participant,
          visit: "demo",
          build: buildInfo(),
        });
        return;
      }
      pending.set(s.id, { ...s });
      if (urgent || pending.size >= 8) flush();
      else timer ??= window.setTimeout(flush, 15000);
    },
  };
}

let countedReload = false;
export function Observer({
  target,
  stage,
  round,
  version,
}: {
  target: Target;
  stage: string;
  round: number;
  version: number;
}) {
  const pipe = useRef<ReturnType<typeof channel> | null>(null);
  const code = "code" in target ? target.code : undefined;
  const tag = "sessionTag" in target ? target.sessionTag : undefined;
  const logs = "logs" in target ? target.logs : undefined;
  const participant = "participant" in target ? target.participant : undefined;
  useEffect(() => {
    const output = channel(
      code && tag
        ? { code, sessionTag: tag }
        : { logs: logs!, participant: participant! },
    );
    pipe.current = output;
    return () => {
      pipe.current = null;
      output.flush();
    };
  }, [code, tag, logs, participant]);
  useEffect(() => {
    const output = pipe.current;
    if (!output || !window.crypto?.randomUUID) return;
    const now = () => performance.now();
    const start = now();
    let hiddenAt = document.hidden ? start : null,
      hidden = 0;
    const reload =
      !countedReload &&
      (
        performance.getEntriesByType("navigation")[0] as
          PerformanceNavigationTiming | undefined
      )?.type === "reload";
    const ua = navigator.userAgent;
    const s: Sample = {
      id: crypto.randomUUID(),
      stage,
      round,
      version,
      started: Date.now(),
      elapsed: 0,
      device:
        /iPad|Tablet/i.test(ua) ||
        (/Android/i.test(ua) && !/Mobile/i.test(ua)) ||
        (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
          ? "tablet"
          : /Mobile|iPhone/i.test(ua)
            ? "phone"
            : "desktop",
      width: innerWidth,
      height: innerHeight,
      touch: 0,
      mouse: 0,
      keyboard: 0,
      pen: 0,
      scrolls: 0,
      depth: 0,
      hidden: 0,
      changes: 0,
      reload: Number(reload),
      offline: 0,
      online: 0,
    };
    function save(urgent = false) {
      const time = now();
      s.elapsed = Math.round(time - start);
      s.hidden = Math.round(hidden + (hiddenAt === null ? 0 : time - hiddenAt));
      if (s.reload) countedReload = true;
      output!.save(s, urgent);
    }
    function scroll() {
      s.scrolls++;
      const range = document.documentElement.scrollHeight - innerHeight;
      if (range > 0)
        s.depth = Math.max(
          s.depth,
          Math.min(100, Math.round((100 * window.scrollY) / range)),
        );
    }
    function visibility() {
      s.changes++;
      if (document.hidden) {
        hiddenAt = now();
        save(true);
      } else if (hiddenAt !== null) {
        hidden += now() - hiddenAt;
        hiddenAt = null;
        save();
      }
    }
    const events = new AbortController(),
      opts = { signal: events.signal, passive: true, capture: true };
    window.addEventListener(
      "pointerdown",
      (e) => {
        if (
          e.pointerType === "touch" ||
          e.pointerType === "mouse" ||
          e.pointerType === "pen"
        )
          s[e.pointerType]++;
      },
      opts,
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (!e.repeat) s.keyboard++;
      },
      opts,
    );
    window.addEventListener("scroll", scroll, {
      signal: events.signal,
      passive: true,
    });
    window.addEventListener(
      "offline",
      () => {
        s.offline++;
      },
      opts,
    );
    window.addEventListener(
      "online",
      () => {
        s.online++;
        save(true);
      },
      opts,
    );
    window.addEventListener(
      "pagehide",
      () => {
        if (!document.hidden) save(true);
      },
      opts,
    );
    document.addEventListener("visibilitychange", visibility, opts);
    // Defer initial capture past React development-mode effect replay.
    let initialized = false;
    const init = window.setTimeout(() => {
      initialized = true;
      save(
        stage === "done" ||
          stage === "extension_notice" ||
          stage === "waiting" ||
          !!s.reload,
      );
    }, 0);
    return () => {
      clearTimeout(init);
      events.abort();
      if (initialized || s.changes || s.touch || s.mouse || s.keyboard)
        save(pipe.current !== output);
    };
  }, [stage, round, version, code, tag, logs, participant]);
  return null;
}
