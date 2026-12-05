"use client";
import { useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { randomInt } from "@/experiments/double-auction/lib/random";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import styles from "../components/room.module.css";
import { RobotFields } from "./fields";
import {
  newRun,
  participantState,
  transition,
  type RobotConfig,
  type Run,
} from "./protocol";
import { RobotParticipant } from "./participant";
import { RobotTeacher } from "./teacher";
import { robotCsv } from "./export";
export function RobotDemo({ selector }: { selector: ReactNode }) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    [config, setConfig] = useState<RobotConfig>({ size: 50, feedback: false }),
    [perBlock, setPerBlock] = useState<1 | 20>(1),
    [run, setRun] = useState<Run | null>(null),
    [teacher, setTeacher] = useState(false),
    [ended, setEnded] = useState(false);
  if (!run)
    return (
      <>
        <h1>Matching</h1>
        <section className="panel matching-card">
          {selector}
          <RobotFields config={config} change={setConfig} demo />
          <label className="field">
            {t("ラウンド数", "轮数", "Rounds")}
            <select
              name="rounds"
              value={perBlock}
              onChange={(e) => setPerBlock(e.target.value === "1" ? 1 : 20)}
            >
              <option value="1">
                {t("短縮・3回", "快速体验 · 3 轮", "Quick · 3 rounds")}
              </option>
              <option value="20">
                {t("本実験と同じ60回", "正式流程 · 60 轮", "Full · 60 rounds")}
              </option>
            </select>
          </label>
          <button
            className="button primary"
            onClick={() => {
              setTeacher(false);
              setEnded(false);
              setRun(
                newRun(
                  config.size === "balanced" ? 50 : config.size,
                  perBlock,
                  config.feedback,
                  randomInt(2 ** 32),
                ),
              );
            }}
          >
            {t("デモを開始", "开始演示", "Start demo")}
          </button>
        </section>
      </>
    );
  const phase = ended || run.stage === "done" ? "finished" : "running";
  return (
    <>
      <h1 className={teacher ? styles.studyHeading : undefined}>
        {teacher ? MATCHING_VARIANT_LABELS[lang].robot : "Matching"}
      </h1>
      <div className="matching-actions">
        <button
          className="button secondary small-button"
          onClick={() => setTeacher(!teacher)}
        >
          {teacher
            ? t("企業画面を見る", "查看公司界面", "View firm")
            : t("教員画面を見る", "查看教师界面", "View teacher")}
        </button>
        <button
          className="button secondary small-button"
          onClick={() => setRun(null)}
        >
          {t("設定に戻る", "返回设置", "Back to setup")}
        </button>
      </div>
      {teacher ? (
        <RobotTeacher
          busy={false}
          v={{
            variant: "robot",
            role: "teacher",
            studyLabel: MATCHING_VARIANT_LABELS[lang].robot,
            config,
            code: "DEMO",
            title: "Matching",
            phase,
            joined: 1,
            capacity: 1,
            finished: Number(run.stage === "done"),
            progress: [
              {
                nickname: "Demo",
                n: run.n,
                stage: run.stage,
                round: run.round,
                completed: run.records.length,
              },
            ],
          }}
          command={async () => setEnded(true)}
          download={
            <a
              className="button secondary small-button"
              download="matching-robot-demo.csv"
              href={
                "data:text/csv;charset=utf-8," +
                encodeURIComponent(
                  robotCsv("DEMO", [
                    { nickname: "Demo", market: 1, robot_state: run },
                  ]),
                )
              }
            >
              {t("CSVを保存", "下载 CSV", "Download CSV")}
            </a>
          }
        />
      ) : (
        <RobotParticipant
          key={run.version}
          state={participantState(run)}
          phase={phase}
          busy={false}
          send={(e) => setRun(transition(run, run.version, e, Date.now()))}
        />
      )}
    </>
  );
}
