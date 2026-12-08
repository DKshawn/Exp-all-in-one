"use client";
import { useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { companyGroupSizes } from "../grouping";
import { advanceDemo, createDemoMarkets } from "./demo-markets";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import {
  DemoAttendanceField,
  MatchingDemoControls,
} from "../components/demo-controls";
import { SELECTION_TITLE } from "../components/labels";
import styles from "../components/room.module.css";
import { RobotFields } from "./fields";
import { DEFAULT_MARKET_PARAMETERS, STRUCTURES } from "./market";
import {
  DEFAULT_ROUNDS_PER_STRUCTURE,
  DEFAULT_SCORING_CONFIG,
  participantState,
  robotRunConfig,
  type HumanGroupSummary,
  type RobotSetup,
  type Run,
} from "./protocol";
import { DEFAULT_RISK_CONFIG } from "./tasks";
import { RobotParticipant, RobotWaiting } from "./participant";
import { RobotTeacher } from "./teacher";
import { robotCsv } from "./export";

export function RobotDemo({ selector }: { selector: ReactNode }) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    [settings, setSettings] = useState<RobotSetup>({
      size: 50,
      structures: [...STRUCTURES],
      feedback: false,
      feedbackMode: "actual",
      scoring: DEFAULT_SCORING_CONFIG,
      riskTask: DEFAULT_RISK_CONFIG,
      roundTimeLimitSec: null,
      practiceEnabled: true,
      roundsPerStructure: DEFAULT_ROUNDS_PER_STRUCTURE,
      marketParameters: DEFAULT_MARKET_PARAMETERS,
    }),
    [markets, setMarkets] = useState<Run[][]>([]),
    [created, setCreated] = useState(false),
    [arrivals, setArrivals] = useState("1"),
    [teacher, setTeacher] = useState(false),
    [ended, setEnded] = useState(false);
  const config = robotRunConfig(settings);
  const runs = markets.flat();
  const run = runs[0];
  const joined = Number(arrivals);
  const validJoined =
    Number.isInteger(joined) && joined > 0 && joined <= MAX_ROOM_PARTICIPANTS;
  if (!created)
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
          <RobotFields config={settings} change={setSettings} />
          <button type="submit" className="button primary">
            {t("デモを作成", "创建演示", "Create demo")}
          </button>
        </form>
      </>
    );
  const finished = runs.filter((r) => r.stage === "done").length;
  const seatName = (i: number) =>
    i === 0 ? "Demo" : t(`自動 ${i + 1}`, `自动 ${i + 1}`, `Auto ${i + 1}`);
  const phase = !run
    ? "waiting"
    : ended || finished === runs.length
      ? "finished"
      : "running";
  const demoGroups: HumanGroupSummary[] | undefined = run?.company
    ? markets.map((groupRuns, idx) => ({
        group: idx + 1,
        size: groupRuns.length,
        round: Math.max(0, ...groupRuns.map((r) => r.round)),
        ready: groupRuns.filter((r) => r.stage === "ready").length,
        submitted: groupRuns.filter((r) => r.stage === "submitted").length,
        inDecision: groupRuns.filter((r) => r.stage === "decision").length,
        inResult: groupRuns.filter((r) => r.stage === "result").length,
        done: groupRuns.filter((r) => r.stage === "done").length,
        deadline: groupRuns[0]?.stageDeadline ?? null,
        resultDeadline: null,
      }))
    : undefined;
  return (
    <>
      <h1 className={teacher ? styles.studyHeading : undefined}>
        {teacher ? MATCHING_VARIANT_LABELS[lang].robot : "Matching"}
      </h1>
      <MatchingDemoControls
        teacher={teacher}
        onSwitchView={() => setTeacher(!teacher)}
        onBack={() => {
          setMarkets([]);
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
            config: run?.company
              ? { ...config, humanGroupSize: run.company.target }
              : config,
            code: "DEMO",
            title: "Matching",
            phase,
            joined: run ? runs.length : validJoined ? joined : 0,
            capacity: runs.length,
            finished,
            ...(demoGroups ? { groups: demoGroups } : {}),
            progress: runs.map((r, i) => ({
              nickname: seatName(i),
              n: r.n,
              group: r.company?.group,
              firm: r.company?.firm,
              feedback: r.feedback,
              stage: r.stage,
              round: r.round,
              completed: r.records.length,
            })),
          }}
          command={async (action, setting) => {
            if (action === "finish") return setEnded(true);
            if (!validJoined) return;
            const sizes = setting && companyGroupSizes(joined, setting);
            if (sizes && !sizes.length) return;
            const target = setting?.by === "size" ? setting.value : sizes?.[0];
            setMarkets(
              createDemoMarkets(
                { ...config, humanGroupSize: target },
                joined,
                sizes,
              ),
            );
            setTeacher(false);
          }}
          download={
            run && (
              <a
                className="button secondary small-button"
                download="matching-robot-demo.csv"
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
          key={run.version}
          simulatedPeers={!!run.company}
          state={participantState(run)}
          phase={phase}
          busy={false}
          send={(e) => setMarkets(advanceDemo(markets, e))}
        />
      )}
    </>
  );
}
