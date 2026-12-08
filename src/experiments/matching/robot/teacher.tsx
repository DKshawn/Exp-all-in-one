"use client";
import { useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { translator } from "@/lib/ui-language";
import { stageLabel } from "./participant";
import { marketStructureName } from "../components/labels";
import {
  resolveFeedbackMode,
  resolveRiskTask,
  resolveScoring,
  resolveStructures,
  resolveTimeLimit,
  type RobotView,
} from "./protocol";
import type { Grouping } from "../grouping";
import { CompanyGroupingForm } from "./grouping-form";
import styles from "../components/room.module.css";

export function RobotTeacher({
  v,
  command,
  forceGroup,
  busy,
  download,
}: {
  v: Extract<RobotView, { role: "teacher" }>;
  command: (op: "start" | "finish", grouping?: Grouping) => Promise<void>;
  forceGroup?: (group: number) => Promise<void>;
  busy: boolean;
  download: ReactNode;
}) {
  const t = translator(useExperimentLanguage()),
    [confirm, setConfirm] = useState(false);
  const openAdmission = v.phase === "waiting" && v.capacity === 0;
  const groupingPending = openAdmission && !!v.config.humanGroupSize;
  const structures = resolveStructures(v.config.structures);
  const feedbackMode = resolveFeedbackMode(v.config);
  const scoring = resolveScoring(v.config.scoring);
  const riskTask = resolveRiskTask(v.config.riskTask);
  const timeLimit = resolveTimeLimit(v.config.roundTimeLimitSec);
  const roundsPerStructure = v.config.rounds / structures.length;

  const feedbackText =
    feedbackMode === "balanced"
      ? t("比較無作為1:1", "对照 1:1 随机", "1:1 random feedback")
      : feedbackMode === "both"
        ? t("比較結果あり", "显示对照结果", "Full-acceptance feedback")
        : t("実際の結果のみ", "仅实际结果", "Actual feedback only");

  const scoringText =
    scoring.mode === "sample"
      ? t(
          `各構造${scoring.perStructure}回抽出`,
          `每结构抽 ${scoring.perStructure} 轮`,
          `Draw ${scoring.perStructure}/structure`,
        )
      : t("全ラウンド合計", "全轮累计", "Sum all rounds");

  const riskText =
    riskTask.mode === "off"
      ? t("くじなし", "无彩票", "No lottery")
      : `${riskTask.mode === "eg6" ? "EG 6" : t("2択", "2 选 1", "Binary")} (${
          riskTask.scored
            ? t("加算", "计分", "Scored")
            : t("仮想", "假设", "Hypothetical")
        })`;

  return (
    <section className="panel matching-card">
      <h2>{t("企業の採用範囲", "公司录用范围", "Hiring cutoffs")}</h2>
      <p>
        {v.config.humanGroupSize
          ? t(
              "参加者が経営 · グループ企業数",
              "真人经营 · 每组公司数",
              "Student-run · Firms per group",
            )
          : t("企業数 N", "公司数 N", "Firms (N)")}{" "}
        ·{" "}
        {v.config.humanGroupSize ??
          (v.config.size === "balanced"
            ? "10 / 50 / 200 / 1000"
            : v.config.size)}{" "}
        ·{" "}
        {Number.isInteger(roundsPerStructure)
          ? t(
              `各市場構造${roundsPerStructure}ラウンド（計${v.config.rounds}ラウンド）`,
              `每种市场结构 ${roundsPerStructure} 轮（共 ${v.config.rounds} 轮）`,
              `${roundsPerStructure} ${roundsPerStructure === 1 ? "round" : "rounds"} per structure (${v.config.rounds} total)`,
            )
          : t(
              `総ラウンド数 ${v.config.rounds}`,
              `总轮数 ${v.config.rounds}`,
              `Total rounds ${v.config.rounds}`,
            )}{" "}
        ·{" "}
        {structures
          .map((structure) =>
            marketStructureName(structure, v.config.marketParameters, t),
          )
          .join(t("、", "、", ", "))}{" "}
        · {feedbackText} · {scoringText} · {riskText}
        {timeLimit ? ` · ${timeLimit}s` : ""}
      </p>
      <p role="status">
        {t("入室", "已入室", "Joined")} {v.joined}
        {!openAdmission && (
          <>
            {" "}
            / {v.capacity} · {t("完了", "已完成", "Finished")} {v.finished} /{" "}
            {v.capacity}
          </>
        )}
      </p>
      {openAdmission && v.config.humanGroupSize && (
        <CompanyGroupingForm
          joined={v.joined}
          target={v.config.humanGroupSize}
          structures={structures}
          surplusPercent={v.config.marketParameters.surplusPercent}
          listLength={v.config.marketParameters.listLength}
          busy={busy}
          start={(setting) => command("start", setting)}
        />
      )}
      <div className="matching-actions">
        {v.phase === "waiting" &&
          !(openAdmission && v.config.humanGroupSize) && (
            <button
              type="button"
              className="button primary"
              disabled={
                busy ||
                v.joined === 0 ||
                (!openAdmission && v.joined !== v.capacity)
              }
              onClick={() => void command("start")}
            >
              {t("実験を開始", "开始实验", "Start experiment")}
            </button>
          )}
        {v.phase === "running" && (
          <EndExperimentButton
            label={t("実験を終了", "结束实验", "End experiment")}
            disabled={busy}
            onClick={() => setConfirm(true)}
          />
        )}
        {download}
      </div>

      {v.groups && v.groups.length > 0 && v.phase !== "waiting" && (
        <div
          className={styles.teacherGroups}
          tabIndex={0}
          role="region"
          aria-label={t("グループ進行状況", "各组实时进度", "Group progress")}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{t("組", "组", "Group")}</th>
                <th scope="col">N</th>
                <th scope="col">{t("回", "轮", "Rnd")}</th>
                <th scope="col">{t("待機/提出", "就绪/已交", "Ready/Sub")}</th>
                <th scope="col">{t("完了", "完成", "Done")}</th>
                {v.phase === "running" && forceGroup && (
                  <th scope="col">{t("操作", "控制", "Control")}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {v.groups.map((g) => {
                const allDone = g.done === g.size;
                const activeCount =
                  g.round === 0
                    ? `${g.ready}/${g.size}`
                    : `${g.submitted}/${g.size}`;
                return (
                  <tr key={g.group}>
                    <td>{g.group}</td>
                    <td>{g.size}</td>
                    <td>
                      {g.round} / {v.config.rounds}
                    </td>
                    <td>{activeCount}</td>
                    <td>
                      {g.done}/{g.size}
                    </td>
                    {v.phase === "running" && forceGroup && (
                      <td>
                        <button
                          type="button"
                          className="button secondary small-button"
                          disabled={busy || allDone}
                          onClick={() => void forceGroup(g.group)}
                        >
                          {g.round === 0
                            ? t("強制開始", "强制开局", "Force start")
                            : t("強制進行", "强制推进", "Force next")}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {v.progress.length > 0 && (
        <details>
          <summary className="button secondary small-button">
            {t("参加者の進捗", "参与者进度", "Participant progress")}
          </summary>
          <table>
            <thead>
              <tr>
                {[
                  t("参加者", "参与者", "Participant"),
                  ...(v.config.humanGroupSize && !groupingPending
                    ? [
                        t("グループ", "组别", "Group"),
                        t("企業", "公司", "Firm"),
                      ]
                    : []),
                  ...(groupingPending ? [] : ["N"]),
                  ...(feedbackMode === "balanced" && !groupingPending
                    ? [t("比較", "对照", "Feedback")]
                    : []),
                  t("段階", "阶段", "Stage"),
                  t("回答済", "已提交轮数", "Rounds"),
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {v.progress.map((row) => (
                <tr key={row.nickname}>
                  <td>{row.nickname}</td>
                  {v.config.humanGroupSize && !groupingPending && (
                    <>
                      <td>{row.group}</td>
                      <td>{row.firm}</td>
                    </>
                  )}
                  {!groupingPending && <td>{row.n}</td>}
                  {feedbackMode === "balanced" && !groupingPending && (
                    <td>
                      {row.feedback
                        ? t("あり", "有", "Yes")
                        : t("なし", "无", "No")}
                    </td>
                  )}
                  <td>{stageLabel(row.stage, t)}</td>
                  <td>{row.completed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      {confirm && (
        <ConfirmDialog
          title={t(
            "実験を終了しますか？",
            "结束实验？",
            "End this experiment?",
          )}
          message={t(
            "全員の進行を終了し、提出済みの回答を保存します。",
            "结束所有人的流程，保留已提交的数据。",
            "End all runs and keep submitted data.",
          )}
          danger
          confirmLabel={t("終了する", "确认结束", "End experiment")}
          cancelLabel={t("戻る", "返回", "Back")}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            await command("finish");
            setConfirm(false);
          }}
        />
      )}
    </section>
  );
}
