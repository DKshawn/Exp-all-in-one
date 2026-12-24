"use client";
import { useId, useState } from "react";
import { Pause, Play, SkipForward } from "lucide-react";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { RoundStrip, clockText } from "@/components/round-strip";
import { AdmissionTimer } from "@/components/admission-timer";
import { translator } from "@/lib/ui-language";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { displayChoices, label, type Key, type Lang } from "../locale";
import { roundedAmount } from "../numbers";
import type { Action, RunControl } from "../engine";
import type { View } from "../views";
import {
  isMemo,
  isMemoV3,
  isNeighborMemo,
  memoAnswerMilliseconds,
  MEMO_LOCK_ROUNDS,
  MEMO_PARTICIPANTS,
  MEMO_ROUNDS,
} from "../settings";
type Teacher = Extract<View, { role: "teacher" }>;
type Act = (action: Action) => void | Promise<void>;

export function SessionOverview({
  view: v,
  lang,
  now,
  busy,
  act,
}: {
  view: View;
  lang: Lang;
  now: number;
  busy: boolean;
  act: Act;
}) {
  const t = (k: Key) => label(lang, k);
  const [confirm, setConfirm] = useState<RunControl | null>(null);
  const timerLabelId = useId();
  const paused = v.pausedAt !== null;
  const settings = v.settings;
  const memo = isMemo(settings);
  const memoV3 = isMemoV3(settings);
  const memoStudent = memo && v.role === "student";
  const locked =
    memo &&
    v.phase === "playing" &&
    (v.memoRound ?? Infinity) <= MEMO_LOCK_ROUNDS;
  const waitingForPairs =
    !memo &&
    v.phase === "playing" &&
    v.role === "student" &&
    v.current?.status === "settled";
  const phaseLabel = paused
    ? "paused"
    : waitingForPairs
      ? "waitingForPairs"
      : locked
        ? "memoLocked"
        : v.phase;
  const decisionEnded =
    memoV3 && (v.phase === "feedback" || v.phase === "finished");
  const timerLabel =
    v.phase === "feedback" && !memoV3
      ? "next"
      : waitingForPairs
        ? "decisionCutoff"
        : "timeLeft";
  const remainingSeconds = decisionEnded
    ? 0
    : Math.max(0, ((v.deadline ?? now) - (v.pausedAt ?? now)) / 1000);
  const remaining = Math.ceil(remainingSeconds);
  const urgent =
    remaining <= 5 &&
    (!memoStudent || (!paused && v.current?.status === "choosing"));
  const showOutcome = memoV3 && v.role === "student";
  const outcome = showOutcome ? v.memoOutcome : null;
  const [beforeChoice, beforePay] =
    t("memoOutcome").split(/\{choice\}|\{pay\}/);
  const phaseHeading = (!memoStudent || phaseLabel !== "playing") && (
    <h2 aria-live={v.role === "student" ? "polite" : undefined}>
      {t(phaseLabel)}
    </h2>
  );
  function control(kind: RunControl["kind"]) {
    if (
      v.role !== "teacher" ||
      (v.phase !== "playing" && v.phase !== "feedback")
    )
      return;
    const a = { kind, round: v.round, phase: v.phase, revision: v.revision };
    if (
      kind === "end" ||
      ((kind === "advance" || kind === "shorten") && v.phase === "playing")
    )
      setConfirm(a);
    else void act(a);
  }
  const translate = translator(lang);
  const impact =
    v.role === "teacher" && v.phase === "playing"
      ? translate("未提出", "未提交", "Pending") +
        " " +
        v.impact.pending +
        (memo
          ? ""
          : " · " +
            translate("未確定ペア", "未结算配对", "Unsettled pairs") +
            " " +
            v.impact.pairs)
      : "";
  const confirmLabel =
    confirm?.kind === "end"
      ? "end"
      : confirm?.kind === "shorten"
        ? "fast"
        : "skip";
  return (
    <div
      className={
        memoStudent
          ? "emh-app ev-overview ev-memo-overview"
          : "emh-app ev-overview"
      }
    >
      <div className="wide">
        <div className="session-overview">
          {v.settings.rounds <= 32 ? (
            <RoundStrip
              rounds={v.settings.rounds}
              current={v.round}
              finished={v.phase === "finished"}
              label={t("round")}
              roundLabel={(n) => t("round") + " " + n}
            />
          ) : (
            <progress
              className="ev-round-progress"
              aria-label={t("round")}
              max={memo ? MEMO_ROUNDS : v.settings.rounds}
              value={
                v.phase === "finished"
                  ? (v.memoRound ?? v.round)
                  : Math.max(0, (v.memoRound ?? v.round) - 1)
              }
            />
          )}
          <div className="session-bar">
            <div className="session-phase">
              <strong>
                {memo && !isNeighborMemo(v.settings)
                  ? `${t("memoBlock")} ${v.memoBlock}/3 · `
                  : ""}
                {t("round")} {v.memoRound ?? v.round}/
                {memo ? MEMO_ROUNDS : v.settings.rounds}
              </strong>
              {phaseHeading}
            </div>
            {(v.deadline !== null || decisionEnded) && (
              <div className="timers">
                <div className={urgent ? "urgent" : ""}>
                  <span id={timerLabelId}>{t(timerLabel)}</span>
                  <strong
                    className="timer"
                    role="timer"
                    aria-labelledby={timerLabelId}
                  >
                    {clockText(remaining)}
                  </strong>
                  <progress
                    aria-labelledby={timerLabelId}
                    max={
                      v.phase === "feedback" && !memoV3
                        ? v.settings.feedbackSeconds
                        : memoV3
                          ? memoAnswerMilliseconds(settings) / 1000
                          : v.settings.seconds
                    }
                    value={memoV3 ? remainingSeconds : remaining}
                  />
                </div>
              </div>
            )}
            {showOutcome && (
              <output className="ev-memo-round-payoff" aria-atomic="true">
                {outcome && (
                  <>
                    <span>
                      {t("memoBlock")} {outcome.block} · {t("round")}{" "}
                      {outcome.round}
                    </span>{" "}
                    <span>
                      {beforeChoice}
                      <b>{displayChoices(lang, settings)[outcome.choice]}</b>
                      {beforePay}
                      <b>{roundedAmount(outcome.pay)}</b>
                    </span>
                  </>
                )}
              </output>
            )}
            {v.role === "teacher" && v.phase !== "finished" && (
              <div className="control-buttons">
                {v.code !== "DEMO" && (
                  <>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => control(paused ? "resume" : "pause")}
                    >
                      {paused ? <Play size={16} /> : <Pause size={16} />}{" "}
                      {t(paused ? "resume" : "pause")}
                    </button>
                    {!memo && (
                      <button
                        className="button secondary"
                        disabled={busy || paused}
                        onClick={() => control("shorten")}
                      >
                        <SkipForward size={16} />
                        {t("fast")}
                      </button>
                    )}
                  </>
                )}
                {!memo && (
                  <button
                    className="button secondary"
                    disabled={busy || paused}
                    onClick={() => control("advance")}
                  >
                    <SkipForward size={16} />
                    {t(v.phase === "feedback" ? "nextRound" : "skip")}
                  </button>
                )}
                <EndExperimentButton
                  label={t("end")}
                  disabled={busy}
                  onClick={() => control("end")}
                />
              </div>
            )}
          </div>
        </div>
      </div>
      {confirm && (
        <ConfirmDialog
          danger={confirm.kind === "end"}
          title={t(confirmLabel)}
          message={
            (impact ? impact + "。 " : "") +
            (confirm.kind === "shorten" && remainingSeconds <= 30
              ? translate(
                  "残り30秒以下のため、今すぐ終了します。",
                  "剩余不超过 30 秒，本轮将立即结束。",
                  "At most 30 seconds remain. This round will end immediately.",
                )
              : t(
                  confirm.kind === "end"
                    ? "endPrompt"
                    : confirm.kind === "shorten"
                      ? "shortenPrompt"
                      : "skipPrompt",
                ))
          }
          cancelLabel={t("back")}
          pendingLabel={t("processing")}
          confirmLabel={t(confirmLabel)}
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await act(confirm);
            } finally {
              setConfirm(null);
            }
          }}
        />
      )}
    </div>
  );
}
export function Admission({
  view: v,
  lang,
  now,
  busy,
  act,
}: {
  view: Teacher;
  lang: Lang;
  now: number;
  busy: boolean;
  act: Act;
}) {
  const t = (k: Key) => label(lang, k),
    [draft, setDraft] = useState<string | null>(null);
  const a = v.admission,
    seconds = draft ?? String(a.seconds),
    running = a.deadline !== null,
    paused = a.remaining !== null;
  const revision = v.revision;
  const memo = isMemo(v.settings);
  const notReady = memo
    ? v.count !== MEMO_PARTICIPANTS
    : v.sizes.some((n) => n < 2);
  return (
    <section className="study-admission" aria-label={t("open")}>
      <div className="study-admission-controls">
        {!memo && (
          <label className="field">
            {t("groups")}
            <select
              disabled={busy || v.phase !== "open"}
              value={v.settings.groups}
              onChange={(e) =>
                act({
                  kind: "setGroups",
                  groups: Number(e.target.value),
                  revision,
                })
              }
            >
              {Array.from({ length: 32 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
        {v.phase === "open" ? (
          <>
            <AdmissionTimer
              seconds={seconds}
              onSeconds={setDraft}
              running={running}
              paused={paused}
              remaining={Math.max(
                0,
                Math.ceil(
                  (a.deadline === null
                    ? (a.remaining ?? 0)
                    : a.deadline - now) / 1000,
                ),
              )}
              disabled={busy}
              canStart={
                Number.isInteger(Number(seconds)) &&
                Number(seconds) >= 5 &&
                Number(seconds) <= 3600
              }
              labels={{
                field: t("timer"),
                counter: t("timer"),
                paused: t("paused"),
                start: t("timerStart"),
                resume: t("timerResume"),
                pause: t("timerPause"),
                reset: t("timerReset"),
              }}
              onStart={() =>
                act(
                  paused
                    ? { kind: "timerResume", revision }
                    : {
                        kind: "timerStart",
                        seconds: Number(seconds),
                        revision,
                      },
                )
              }
              onPause={() => act({ kind: "timerPause", revision })}
              onReset={() => {
                setDraft(null);
                act({ kind: "timerReset", revision });
              }}
            />
            <button
              className="button primary"
              disabled={busy || notReady}
              onClick={() => act({ kind: "close", revision })}
            >
              {t("close")}
            </button>
          </>
        ) : (
          <>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => act({ kind: "reopen", revision })}
            >
              {t("reopen")}
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    translator(lang)(
                      "参加者 " + v.count + "人・グループ別人数 ",
                      "共 " + v.count + " 人，各组人数 ",
                      "Participants " + v.count + " · Group sizes ",
                    ) +
                      v.sizes.join(" / ") +
                      "\n" +
                      t("start") +
                      "?",
                  )
                )
                  void act({ kind: "start", revision });
              }}
            >
              <Play size={16} />
              {t("start")}
            </button>
          </>
        )}
      </div>
      {notReady && (
        <p className="field-help" role="status">
          {a.insufficient ? t("expiredShort") + " " : ""}
          {t(memo ? "memoReady" : "tooFew")}
        </p>
      )}
    </section>
  );
}
