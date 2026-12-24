"use client";
import { StudentWorkspace } from "@/components/student-recovery";
import { useDemoStep } from "@/components/series-step";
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
import { type BankDataset, extraRounds, getScheduleCounts } from "./bank";
import { RunControl, useDemoControl } from "../components/run-control";
import { advanceDemoRuns, createDemoRuns, extendKpDemo } from "./demo-markets";
import { robotCsv } from "./export";
import { RobotFields } from "./fields";
import {
  paymentRow,
  receipt,
  type StudentReceipt,
} from "@/lib/series-payment-row";
import { RobotParticipant, RobotWaiting } from "./participant";
import {
  hasCompletedDecisions,
  quizProgress,
  DEFAULT_ROBOT_CONFIG,
  normalizeRobotConfig,
  participantState,
  studentPresentation,
  type RobotConfig,
  type Run,
} from "./protocol";
import { RobotTeacher } from "./teacher";
import { Downloads, Observer } from "../observations/client";
import { reportCsv, type Observation } from "../observations/reports";

export function RobotDemo({
  selector,
  dataset,
}: {
  selector: ReactNode;
  dataset: BankDataset;
}) {
  const sequence = useDemoStep();
  const lang = useExperimentLanguage();
  const t = translator(lang);
  const [config, setConfig] = useState<RobotConfig>({
    ...DEFAULT_ROBOT_CONFIG,
    paymentPlan: "custom",
  });
  const [runs, setRuns] = useState<Run[]>([]);
  const [logs] = useState(() => new Map<string, Observation>());
  const [created, setCreated] = useState(false);
  const [arrivals, setArrivals] = useState("1");
  const [chosenSeat, setSeat] = useState<number>();
  const seat =
    chosenSeat ??
    (sequence?.pilotPayments ? Math.max(1, sequence.attendance) : 1);
  const [draft, setDraft] = useState<string | null>(null);
  const control = useDemoControl();
  const [teacher, setTeacher] = useState(false);
  const [ended, setEnded] = useState(false);

  const kp = normalizeRobotConfig(config).kp;
  const studentIndex = kp ? seat - 1 : 0;
  const run = runs[studentIndex];
  const joined = Number(arrivals);
  const validJoined =
    Number.isInteger(joined) &&
    joined > 0 &&
    joined <= MAX_ROOM_PARTICIPANTS &&
    Number.isInteger(studentIndex) &&
    studentIndex >= 0 &&
    studentIndex < joined;

  const participantField = kp && (
    <label className="field">
      {t("操作する参加者番号", "操作的参与者编号", "Participant number")}
      <input
        name="demoParticipant"
        type="number"
        inputMode="numeric"
        min={1}
        max={sequence?.playing ? sequence.attendance : MAX_ROOM_PARTICIPANTS}
        required
        value={draft ?? String(seat)}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          const value = e.target.value;
          const next = Number(value);
          setDraft(value);
          if (
            !Number.isInteger(next) ||
            next < 1 ||
            next >
              (sequence?.playing ? sequence.attendance : MAX_ROOM_PARTICIPANTS)
          )
            return;
          if (run && next > runs.length)
            setRuns(extendKpDemo(dataset, config, runs, run, next));
          if (next > joined) setArrivals(value);
          setSeat(next);
        }}
      />
    </label>
  );

  if (!created) {
    return (
      <>
        <h1>{t(...SELECTION_TITLE)}</h1>
        <form
          className="panel matching-card"
          onSubmit={(event) => {
            event.preventDefault();
            const launch = (n: number) => {
              if (sequence) setArrivals(String(n));
              setTeacher(true);
              setCreated(true);
              setEnded(false);
              setDraft(null);
            };
            if (sequence)
              sequence.prepare({
                launch,
                osf: config.paymentPlan === "osf-v1",
                min: chosenSeat ?? 1,
                max: MAX_ROOM_PARTICIPANTS,
                item: "matching.robot",
              });
            else launch(joined);
          }}
        >
          {selector}
          <RobotFields
            standalone={!sequence}
            config={config}
            change={setConfig}
          />
          {participantField}
          <button type="submit" className="button primary">
            {sequence && !sequence.playing
              ? sequence.label
              : t("デモを作成", "创建演示", "Create demo")}
          </button>
        </form>
      </>
    );
  }

  const finished = runs.filter(hasCompletedDecisions).length;
  const seatName = (i: number) =>
    sequence
      ? "D" + String(i + 1).padStart(6, "0")
      : i === studentIndex
        ? kp
          ? `Demo ${i + 1}`
          : "Demo"
        : t(`自動 ${i + 1}`, `自动 ${i + 1}`, `Auto ${i + 1}`);
  const phase = !run
    ? "waiting"
    : ended || finished === runs.length
      ? "finished"
      : "running";
  const totalRounds =
    getScheduleCounts(config.schedule).totalRounds +
    extraRounds(config.regularityExtension);
  function studentReceipt(): StudentReceipt | undefined {
    if (!sequence?.pilotPayments || config.paymentPlan !== "osf-v1") return;
    if (phase !== "finished") return { state: "waiting" };
    if (!config.showPayment) return { state: "hidden" };
    const p = sequence.pilotPayments[studentIndex];
    const summary = run && participantState(dataset, run).summary;
    if (!p || !summary) return { state: "review" };
    const row = paymentRow(
      seatName(studentIndex),
      sequence.savedDemo?.minutes ?? 90,
      p,
      summary,
      "ready",
    );
    return receipt(
      row,
      !!sequence.savedDemo &&
        JSON.stringify(
          JSON.parse(sequence.savedDemo.signature)[studentIndex],
        ) === JSON.stringify(row),
    );
  }

  return (
    <>
      <h1 className={teacher ? styles.studyHeading : undefined}>
        {teacher ? MATCHING_VARIANT_LABELS[lang].robot : "Matching"}
      </h1>
      <StudentWorkspace>
        <RunControl
          student={{}}
          controls={control.state}
          teacher={teacher}
          running={phase === "running"}
          onChange={control.change}
        >
          <MatchingDemoControls
            teacher={teacher}
            onSwitchView={() => setTeacher(!teacher)}
            onBack={() => {
              logs.clear();
              control.reset();
              setRuns([]);
              setCreated(false);
            }}
          >
            {!run && !sequence && (
              <DemoAttendanceField
                value={arrivals}
                onChange={setArrivals}
                onBlur={() => {
                  if (kp && Number(arrivals) < seat) setArrivals(String(seat));
                }}
              />
            )}
            {participantField}
          </MatchingDemoControls>
          {!teacher && run && kp && (
            <Observer
              target={{ logs, participant: studentIndex + 1 }}
              stage={run.stage}
              round={run.round}
              version={run.version}
            />
          )}
          {teacher ? (
            <RobotTeacher
              busy={false}
              v={{
                variant: "robot",
                role: "teacher",
                studyLabel: MATCHING_VARIANT_LABELS[lang].robot,
                config: normalizeRobotConfig(config),
                code: "DEMO",
                title: "Matching",
                phase,
                joined: run ? runs.length : validJoined ? joined : 0,
                capacity: runs.length,
                finished,
                progress: runs.map((r, i) => {
                  const p = participantState(dataset, r);
                  const quiz = quizProgress(r, p.period);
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
                    ...quiz,
                    rankErrors: r.rankErrorCount ?? 0,
                    demoSummary: p.summary,
                    paidRound: p.summary?.paidRound,
                    paidPoints: p.summary?.paidPoints,
                    paidYen: p.summary?.paidYen ?? null,
                  };
                }),
              }}
              command={async (action) => {
                if (action === "finish") return setEnded(true);
                if (!validJoined) return;
                logs.clear();
                control.launch(() => {
                  setRuns(createDemoRuns(config, joined));
                  setTeacher(false);
                });
              }}
              download={
                run && (
                  <>
                    <a
                      className="button secondary small-button"
                      download="matching-kojima-demo.csv"
                      href={
                        "data:text/csv;charset=utf-8," +
                        encodeURIComponent(
                          robotCsv(
                            dataset,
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
                    {kp && (
                      <Downloads
                        generate={(kind) =>
                          reportCsv(
                            kind,
                            "DEMO",
                            normalizeRobotConfig(config),
                            runs.map((run, i) => ({ participant: i + 1, run })),
                            Array.from(logs.values()),
                          )
                        }
                      />
                    )}
                  </>
                )
              }
            />
          ) : !run ? (
            <RobotWaiting />
          ) : (
            <RobotParticipant
              key={studentIndex}
              draftSeat={studentIndex}
              demoReceipt={studentReceipt()}
              demo
              view={{
                variant: "robot",
                role: "student",
                controls: control.state,
                code: "DEMO",
                title: "Matching",
                phase,
                joined: runs.length,
                capacity: runs.length,
                config: normalizeRobotConfig(config),
                participant: studentPresentation(
                  participantState(dataset, run),
                  config.showPayment,
                ),
              }}
              busy={false}
              onEvent={(version, event) => {
                if (version !== run.version) return;
                const next = advanceDemoRuns(
                  dataset,
                  runs,
                  event,
                  phase === "running",
                  studentIndex,
                  control.state.pauses,
                );
                setRuns((current) => (current === runs ? next : current));
              }}
            />
          )}{" "}
        </RunControl>
      </StudentWorkspace>
    </>
  );
}
