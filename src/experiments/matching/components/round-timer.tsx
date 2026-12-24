"use client";

import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import {
  EXTENSION_SECONDS,
  GRACE_SECONDS,
  WARNING_SECONDS,
  type ClockCommand,
  type RoundClock,
} from "../round-clock";
import { timeoutRule } from "./study-labels";
import styles from "./room.module.css";

type ClockProps = {
  clock: RoundClock & { round: number };
  serverNow?: number;
};

// Only the clock ticks. Large student payoff tables and the teacher roster
// need not re-render every second.
function useSeconds(
  { clock: { deadlineAt }, serverNow }: ClockProps,
  onExpire?: (at: number) => void,
) {
  const [seconds, setSeconds] = useState(() =>
    deadlineAt == null
      ? null
      : Math.max(0, Math.ceil((deadlineAt - (serverNow ?? Date.now())) / 1000)),
  );
  useEffect(() => {
    if (deadlineAt == null) return;
    const offset = serverNow == null ? 0 : serverNow - Date.now();
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      if (deadlineAt == null) return;
      const left = deadlineAt - Date.now() - offset;
      const value = Math.max(0, Math.ceil(left / 1000));
      setSeconds(value);
      if (value === 0) onExpire?.(deadlineAt);
      else timer = setTimeout(tick, left - (value - 1) * 1000);
    }
    tick();
    return () => clearTimeout(timer);
  }, [deadlineAt, serverNow, onExpire]);
  return seconds;
}

function TimeLeft({
  seconds,
  forced,
}: {
  seconds: number | null;
  forced?: boolean;
}) {
  const t = translator(useExperimentLanguage());
  const urgent = seconds !== null && seconds <= WARNING_SECONDS;
  return (
    <div className={styles.timeLeft} data-urgent={urgent}>
      <strong role="status">
        {seconds === null
          ? t("時間無制限", "不限时", "No time limit")
          : seconds === 0
            ? t("集計中", "正在结算", "Calculating results")
            : forced
              ? t("教員による締切まで", "教师收卷倒计时", "Teacher cutoff")
              : urgent
                ? t("まもなく締切", "即将截止", "Time running out")
                : t("残り時間", "剩余时间", "Time left")}
      </strong>
      {seconds !== null && (
        <span role="timer">
          {String(Math.floor(seconds / 60)).padStart(2, "0")}:
          {String(seconds % 60).padStart(2, "0")}
        </span>
      )}
    </div>
  );
}

export function StudentTimer(
  props: ClockProps & { onExpire: (at: number) => void },
) {
  const seconds = useSeconds(props, props.onExpire);
  return <TimeLeft seconds={seconds} forced={props.clock.forced} />;
}

export function TeacherTimer(
  props: ClockProps & {
    busy: boolean;
    missing: number;
    onClock: (command: ClockCommand) => Promise<void>;
  },
) {
  const { clock, busy, missing, onClock } = props;
  const t = translator(useExperimentLanguage());
  const seconds = useSeconds(props);
  const [confirm, setConfirm] = useState(false);
  const [again, setAgain] = useState(false);
  const final = clock.round === 3;
  const advance = final
    ? t("最終回を締め切る", "结束最后一轮", "Close final round")
    : t("次の回に進む", "强制进入下一轮", "Advance round");
  const canAdvance =
    !clock.forced && (seconds === null || seconds > GRACE_SECONDS);
  const send = (action: ClockCommand["action"]) =>
    onClock({
      action,
      round: clock.round,
      deadlineAt: clock.deadlineAt ?? null,
    });
  return (
    <>
      <TimeLeft seconds={seconds} forced={clock.forced} />
      {clock.forced && clock.previousDeadline !== undefined && (
        <div className="matching-actions">
          <strong>
            {t("未提出", "未提交", "Pending")} {missing}
          </strong>
          <button
            className="button secondary"
            disabled={busy || seconds === 0}
            onClick={() => void send("cancelClose")}
          >
            {t("締切を取り消す", "撤销提前收卷", "Cancel early close")}
          </button>
        </div>
      )}
      {!clock.forced && (
        <div className="matching-actions">
          {seconds !== null && (
            <button
              type="button"
              className="button secondary"
              disabled={busy || seconds === 0}
              onClick={() => void send("extend")}
            >
              {t(
                `${EXTENSION_SECONDS}秒延長`,
                `延长 ${EXTENSION_SECONDS} 秒`,
                `Add ${EXTENSION_SECONDS} seconds`,
              )}
            </button>
          )}
          <button
            type="button"
            className="button primary"
            disabled={busy || !canAdvance}
            onClick={() => {
              setAgain(false);
              setConfirm(true);
            }}
          >
            {advance}
          </button>
        </div>
      )}
      {confirm && canAdvance && (
        <ConfirmDialog
          title={
            again
              ? t(
                  "未提出者を自動補完しますか？",
                  "确认自动补齐未提交者？",
                  "Auto-fill missing responses?",
                )
              : advance
          }
          message={
            t(
              `未提出は${missing}人です。${GRACE_SECONDS}秒後に締め切ります。`,
              `还有 ${missing} 人未提交。确认后倒计时 ${GRACE_SECONDS} 秒收卷。`,
              `${missing} pending. Submissions close in ${GRACE_SECONDS} seconds.`,
            ) +
            " " +
            timeoutRule(t)
          }
          confirmLabel={t("締切を設定", "确认收卷", "Start countdown")}
          cancelLabel={t("戻る", "返回", "Back")}
          pendingLabel={t("処理中…", "处理中…", "Saving…")}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            if (!again && missing >= 10) {
              setAgain(true);
              return;
            }
            await send("advance");
            setConfirm(false);
          }}
        />
      )}
    </>
  );
}
