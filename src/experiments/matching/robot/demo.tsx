"use client";
import { useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import {
  DemoAttendanceField,
  MatchingDemoControls,
} from "../components/demo-controls";
import { SELECTION_TITLE } from "../components/labels";
import styles from "../components/room.module.css";
import { getScheduleCounts } from "./bank";
import { advanceDemoRuns, createDemoRuns } from "./demo-markets";
import { robotCsv } from "./export";
import { RobotFields } from "./fields";
import { RobotParticipant, RobotWaiting } from "./participant";
import {
  computeFinalSummary,
  DEFAULT_ROBOT_CONFIG,
  participantState,
  type RobotConfig,
  type Run,
} from "./protocol";
import { RobotTeacher } from "./teacher";

export function RobotDemo({ selector }: { selector: ReactNode }) {
  const lang = useExperimentLanguage();
  const t = translator(lang);
  const [config, setConfig] = useState<RobotConfig>({
    ...DEFAULT_ROBOT_CONFIG,
    schedule: "quick",
  });
  const [runs, setRuns] = useState<Run[]>([]);
  const [created, setCreated] = useState(false);
  const [arrivals, setArrivals] = useState("1");
  const [teacher, setTeacher] = useState(false);
  const [ended, setEnded] = useState(false);

  const run = runs[0];
  const joined = Number(arrivals);
  const validJoined =
    Number.isInteger(joined) && joined > 0 && joined <= MAX_ROOM_PARTICIPANTS;

  if (!created) {
    return (
      <>
        <h1>{t(...SELECTION_TITLE)}</h1>
        <form
          className="panel matching-card"
          onSubmit={(event) => {
            event.preventDefault();
            setTeacher(true);
            setCreated(true);
            setEnded(false);
            setArrivals("1");
          }}
        >
          {selector}
          <RobotFields config={config} change={setConfig} />
          <button type="submit" className="button primary">
            {t("デモを作成", "创建演示", "Create demo")}
          </button>
        </form>
      </>
    );
  }

  const finished = runs.filter((r) => r.stage === "done").length;
  const seatName = (i: number) =>
    i === 0 ? "Demo" : t(`自動 ${i + 1}`, `自动 ${i + 1}`, `Auto ${i + 1}`);
  const phase = !run
    ? "waiting"
    : ended || finished === runs.length
      ? "finished"
      : "running";
  const totalRounds = getScheduleCounts(config.schedule).totalRounds;

  return (
    <>
      <h1 className={teacher ? styles.studyHeading : undefined}>
        {teacher ? MATCHING_VARIANT_LABELS[lang].robot : "Matching"}
      </h1>
      <MatchingDemoControls
        teacher={teacher}
        onSwitchView={() => setTeacher(!teacher)}
        onBack={() => {
          setRuns([]);
          setCreated(false);
        }}
      >
        {!run && (
          <DemoAttendanceField value={arrivals} onChange={setArrivals} />
        )}
      </MatchingDemoControls>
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
            joined: run ? runs.length : validJoined ? joined : 0,
            capacity: runs.length,
            finished,
            progress: runs.map((r, i) => {
              const p = participantState(r);
              const summary =
                r.stage === "done" ? computeFinalSummary(r) : null;
              return {
                nickname: seatName(i),
                sequenceId: r.sequenceId,
                bankId: r.bankId,
                formatOrder: r.formatOrder,
                period: p.period,
                stage: r.stage,
                round: r.round,
                completed: r.records.length,
                totalRounds,
                quizErrorsTotal: r.quizErrors.reduce((s, x) => s + x, 0),
                quizFirstTryCorrect: r.quizEnabled
                  ? r.quizErrors.filter((x) => x === 0).length
                  : 0,
                rankErrors: r.rankErrorCount ?? 0,
                paidYen: summary ? summary.paidYen : null,
              };
            }),
          }}
          command={async (action) => {
            if (action === "finish") return setEnded(true);
            if (!validJoined) return;
            setRuns(createDemoRuns(config, joined));
            setTeacher(false);
          }}
          download={
            run && (
              <a
                className="button secondary small-button"
                download="matching-kojima-demo.csv"
                href={
                  "data:text/csv;charset=utf-8," +
                  encodeURIComponent(
                    robotCsv(
                      "DEMO",
                      runs.map((r, i) => ({
                        nickname: seatName(i),
                        market: i + 1,
                        robot_state: r,
                      })),
                    ),
                  )
                }
              >
                {t("CSVを保存", "下载 CSV", "Download CSV")}
              </a>
            )
          }
        />
      ) : !run ? (
        <RobotWaiting />
      ) : (
        <RobotParticipant
          view={{
            variant: "robot",
            role: "student",
            code: "DEMO",
            title: "Matching",
            phase,
            joined: runs.length,
            capacity: runs.length,
            config,
            participant: participantState(run),
          }}
          busy={false}
          onEvent={(_ver, event) =>
            setRuns((cur) => advanceDemoRuns(cur, event))
          }
        />
      )}
    </>
  );
}
