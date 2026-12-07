"use client";
import { useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { translator } from "@/lib/ui-language";
import { stageLabel } from "./participant";
import { marketStructureName } from "../components/labels";
import { STRUCTURES } from "./market";
import type { RobotView } from "./protocol";
import type { Grouping } from "../grouping";
import { CompanyGroupingForm } from "./grouping-form";
export function RobotTeacher({
  v,
  command,
  busy,
  download,
}: {
  v: Extract<RobotView, { role: "teacher" }>;
  command: (op: "start" | "finish", grouping?: Grouping) => Promise<void>;
  busy: boolean;
  download: ReactNode;
}) {
  const t = translator(useExperimentLanguage()),
    [confirm, setConfirm] = useState(false);
  const openAdmission = v.phase === "waiting" && v.capacity === 0;
  const groupingPending = openAdmission && !!v.config.humanGroupSize;
  const roundsPerStructure = v.config.rounds / STRUCTURES.length;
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
        {STRUCTURES.map((structure) =>
          marketStructureName(structure, v.config.marketParameters, t),
        ).join(t("、", "、", ", "))}{" "}
        ·{" "}
        {v.config.feedback
          ? t("比較結果あり", "显示对照结果", "Full-acceptance feedback")
          : t("実際の結果のみ", "仅实际结果", "Actual feedback only")}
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
          surplusPercent={v.config.marketParameters.surplusPercent}
          busy={busy}
          start={(setting) => command("start", setting)}
        />
      )}
      <div className="matching-actions">
        {v.phase === "waiting" &&
          !(openAdmission && v.config.humanGroupSize) && (
            <button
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
