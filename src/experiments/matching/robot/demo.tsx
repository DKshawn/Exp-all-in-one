"use client";
import { useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { randomInt } from "@/experiments/double-auction/lib/random";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import { BACK_TO_SELECTION, SELECTION_TITLE } from "../components/labels";
import styles from "../components/room.module.css";
import { RobotFields } from "./fields";
import { DEFAULT_MARKET_PARAMETERS, SIZES } from "./market";
import {
  DEFAULT_ROUNDS_PER_STRUCTURE,
  newRun,
  participantState,
  robotRunConfig,
  transition,
  type RobotSetup,
  type Run,
} from "./protocol";
import { RobotParticipant } from "./participant";
import { RobotTeacher } from "./teacher";
import { robotCsv } from "./export";
export function RobotDemo({ selector }: { selector: ReactNode }) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    [settings, setSettings] = useState<RobotSetup>({
      size: 50,
      feedback: false,
      roundsPerStructure: DEFAULT_ROUNDS_PER_STRUCTURE,
      marketParameters: DEFAULT_MARKET_PARAMETERS,
    }),
    [run, setRun] = useState<Run | null>(null),
    [teacher, setTeacher] = useState(false),
    [ended, setEnded] = useState(false);
  const config = robotRunConfig(settings);
  if (!run)
    return (
      <>
        <h1>{t(...SELECTION_TITLE)}</h1>
        <form
          className="panel matching-card"
          onSubmit={(event) => {
            event.preventDefault();
            setTeacher(false);
            setEnded(false);
            setRun(
              newRun(
                config.size === "balanced"
                  ? SIZES[randomInt(SIZES.length)]
                  : config.size,
                config.rounds,
                config.feedback,
                randomInt(2 ** 32),
                config.marketParameters,
              ),
            );
          }}
        >
          {selector}
          <RobotFields config={settings} change={setSettings} />
          <button type="submit" className="button primary">
            {t("デモを開始", "开始演示", "Start demo")}
          </button>
        </form>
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
          {t(...BACK_TO_SELECTION)}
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
