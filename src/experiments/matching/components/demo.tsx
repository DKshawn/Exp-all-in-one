"use client";
import { RunControl, useDemoControl } from "./run-control";
import { resumeClock } from "../control";
import { useDemoStep } from "@/components/series-step";
import { useSeriesPreset } from "@/components/series-step";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { Header } from "@/components/shell";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import { gradeStudyRound } from "../engine";
import {
  changeClock,
  expired,
  MAX_ROUND_SECONDS,
  openRound,
} from "../round-clock";
import { randomInt } from "@/experiments/double-auction/lib/random";
import {
  designFor,
  drawPermutation,
  drawLottery,
  type Ranking,
} from "../design";
import { VariantField } from "../robot/fields";
import {
  MATCHING_VARIANT_LABELS,
  type MatchingVariant,
} from "../variant-labels";
import type { BankDataset } from "../robot/bank";
import { RobotDemo } from "../robot/demo";
import {
  planGrouping,
  studentsInGroup,
  validGrouping,
  type Grouping,
  type GroupingUpdate,
} from "../grouping";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import {
  defaultStudy,
  CONDITIONS,
  applicantStudy,
  methodFor,
  ORDERS,
  studyCsv,
  studyMatrix,
  studyGroupDesign,
  studentRecord,
  type Study,
  type History,
} from "../study";
import { applicantCompanies } from "../information";
import type { Market, Phase } from "../model";
import { ApplicantHeader, ApplicantPanel, TeacherPanel } from "./panels";
import { useSubmissionReceipt } from "./use-submission-receipt";
import { DemoAttendanceField, MatchingDemoControls } from "./demo-controls";
import { SELECTION_TITLE } from "./labels";
import styles from "./room.module.css";

// Repeated Chen steps in one demo series have independent settings.
function demoSettingsKey() {
  const query = new URLSearchParams(window.location.search);
  return JSON.stringify([
    "matching.chen.settings",
    query.get("series"),
    query.get("seriesIndex"),
  ]);
}

type DemoSettings = Required<Omit<GroupingUpdate, "informationLevel">>;
function validDemoSettings(
  saved: GroupingUpdate | null,
): saved is DemoSettings {
  return (
    !!saved &&
    (saved.by === "size" || saved.by === "count") &&
    saved.companyCount !== undefined &&
    saved.companyCount >= 2 &&
    validGrouping(saved, saved.companyCount) &&
    saved.condition !== undefined &&
    CONDITIONS.includes(saved.condition) &&
    saved.order !== undefined &&
    Number.isInteger(saved.order) &&
    !!ORDERS[saved.order] &&
    saved.roundSeconds !== undefined &&
    Number.isInteger(saved.roundSeconds) &&
    saved.roundSeconds >= 0 &&
    saved.roundSeconds <= MAX_ROUND_SECONDS
  );
}

function readDemoSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(demoSettingsKey()) ?? "null");
    if (validDemoSettings(saved)) return saved;
  } catch {
    // A blocked or damaged browser store must not prevent a new demo.
  }
}

type DemoMarket = Extract<Market, { mechanism: "all" }> & {
  fitSeed: number;
  pendingApplicant?: number;
  publishedLottery: number[];
  history: History[];
};

function botSeats(size: number, students: number, player: number) {
  return Array.from({ length: size }, (_, i) => i + 1)
    .filter((id) => id !== player)
    .slice(students - 1);
}

function prepareDemoRound(
  market: DemoMarket,
  base: ReturnType<typeof designFor>,
  study: Study,
  player?: number,
): DemoMarket {
  const design = studyGroupDesign(
      base,
      study,
      market.fitSeed,
      market.roleOrder,
    ),
    method = methodFor(study);
  const history = design.truth.map((truth, i) => {
    const seat = { ...market.history[i] };
    if (i + 1 === player) delete seat[method];
    else seat[method] = { report: truth, submittedAt: null };
    return seat;
  });
  const grades = { ...market.grades };
  if (!player)
    grades[method] = gradeStudyRound(
      method,
      design.truth,
      design,
      market.publishedLottery,
    );
  return {
    ...market,
    history,
    grades,
    submitted: design.truth.length - (player ? 1 : 0),
    pendingApplicant: player,
  };
}

export function MatchingDemo({ dataset }: { dataset: BankDataset }) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const sequence = useDemoStep();
  const preset = useSeriesPreset("matching");
  const [variant, setVariant] = useState<MatchingVariant>(preset ?? "chen");
  const [companyCount, setCompanyCount] = useState(3);
  const [study, setStudy] = useState<Study>(defaultStudy);
  const [setting, setSetting] = useState<Grouping>({ by: "size", value: 3 });
  const [arrivals, setArrivals] = useState("1");
  const [markets, setMarkets] = useState<DemoMarket[]>([]);
  const [group, setGroup] = useState(1);
  const joined = Number(arrivals);
  const validJoined =
    Number.isInteger(joined) && joined >= 1 && joined <= MAX_ROOM_PARTICIPANTS;
  const plan = planGrouping(validJoined ? joined : 0, companyCount, setting);
  const [applicants, setApplicants] = useState<Record<number, number>>({});
  const [drafts, setDrafts] = useState<Record<string, Ranking>>({});
  const [receipt, setReceipt] = useSubmissionReceipt();
  const size = plan.size;
  const market = markets[group - 1];
  const roleOrder = market?.roleOrder;
  const baseDesign = designFor("formal", companyCount, size);
  const fitSeed = market?.fitSeed;
  const design = useMemo(
    () =>
      fitSeed === undefined
        ? baseDesign
        : studyGroupDesign(baseDesign, study, fitSeed, roleOrder),
    [baseDesign, fitSeed, study, roleOrder],
  );
  const selectedApplicant = applicants[group] ?? 1;
  const seatKey = group + "/" + selectedApplicant + "/" + study.round;
  const companies = useMemo(
    () => applicantCompanies(design, selectedApplicant, "zero"),
    [design, selectedApplicant],
  );
  const matrix = useMemo(
    () =>
      market && studyMatrix(design, study.condition, market.publishedLottery),
    [design, study.condition, market],
  );
  const control = useDemoControl((ms) => setStudy((s) => resumeClock(s, ms)));
  const [phase, setPhase] = useState<Phase | null>(null),
    [teacher, setTeacher] = useState(true);
  const variantField = <VariantField value={variant} change={setVariant} />;
  const method = methodFor(study);
  const base = {
    profile: design.profile,
    study,
    informationLevel: "zero" as const,
    companyCount: design.companies.length,
    groupSize: size,
    code: "DEMO",
    title: "Matching",
    phase: phase ?? "waiting",
    byAttendance: true,
    capacity: phase === "waiting" ? 0 : size * plan.groups,
    joined: validJoined ? joined : 0,
  };
  function updateMarket(changes: Partial<DemoMarket>) {
    setMarkets((previous) =>
      previous.map((g) => (g.market === group ? { ...g, ...changes } : g)),
    );
  }

  function chooseApplicant(id: number) {
    setApplicants((previous) => ({ ...previous, [group]: id }));
    if (
      phase === "running" &&
      study.round === 1 &&
      market.pendingApplicant !== undefined
    ) {
      const students = studentsInGroup(
        joined,
        setting,
        markets.length,
        group - 1,
      );
      updateMarket({
        ...prepareDemoRound(market, baseDesign, study, id),
        bots: botSeats(size, students, id),
      });
    }
    setTeacher(false);
  }

  function closeRound(ranking?: Ranking) {
    // The first group's player may be looking at the teacher or another
    // group's preview when time runs out.
    const active = markets[0];
    const player = active?.pendingApplicant;
    if (phase !== "running" || !player) return;
    const now = Date.now();
    const late = expired(study, now);
    if (
      !late &&
      (!ranking || active !== market || player !== selectedApplicant)
    )
      return;
    const groupDesign = studyGroupDesign(
      baseDesign,
      study,
      active.fitSeed,
      active.roleOrder,
    );
    const reports = active.history.map((seat, i) =>
      i + 1 === player ? (late ? null : ranking!) : seat[method]!.report,
    );
    const grade = gradeStudyRound(
      method,
      reports,
      groupDesign,
      active.publishedLottery,
      late ? (study.forced ? "teacher_forced" : "timeout") : undefined,
    );
    const row = grade.rows[player - 1];
    setReceipt(
      late ? undefined : { round: study.round, group, applicant: player },
    );
    const history = active.history.map((seat, i) =>
      i + 1 === player
        ? {
            ...seat,
            [method]: row.autoFill
              ? {
                  report: row.report,
                  submittedAt: null,
                  autoFill: row.autoFill,
                }
              : studentRecord(study, row.report, now),
          }
        : seat,
    );
    const grades = {
      ...active.grades,
      [method]: grade,
    };
    const updated = markets.map((g) =>
      g === active
        ? {
            ...g,
            history,
            grades,
            submitted: size - Number(late),
            pendingApplicant: undefined,
          }
        : g,
    );
    if (study.round === 3) {
      setMarkets(updated);
      setPhase("finished");
    } else {
      const next = openRound(
        { ...study, round: study.round + 1 },
        late ? study.deadlineAt! : now,
      );
      setMarkets(
        updated.map((g) =>
          prepareDemoRound(
            g,
            baseDesign,
            next,
            g.market === active.market ? player : undefined,
          ),
        ),
      );
      setStudy(next);
    }
  }

  const timeout = useEffectEvent(() => closeRound());
  useEffect(() => {
    const deadline = study.deadlineAt;
    if (
      control.state.pausedAt !== undefined ||
      phase !== "running" ||
      deadline === undefined
    )
      return;
    // Browser timers can wake just before the wall-clock deadline.
    // Re-arm in that case instead of dropping the only expiry notification.
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const remaining = deadline - Date.now();
      if (remaining > 0) timer = setTimeout(check, remaining);
      else timeout();
    };
    timer = setTimeout(check, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [phase, study.deadlineAt, control.state.pausedAt]);

  function reset() {
    control.reset();
    setMarkets([]);
    setGroup(1);
    setApplicants({});
    setDrafts({});
    setReceipt(undefined);
    setPhase(null);
    setTeacher(true);
  }
  function applySettings(saved?: DemoSettings) {
    const initial = defaultStudy();
    setCompanyCount(saved?.companyCount ?? 3);
    setSetting(
      saved ? { by: saved.by, value: saved.value } : { by: "size", value: 3 },
    );
    setStudy(
      saved
        ? {
            ...initial,
            order: saved.order,
            condition: saved.condition,
            roundSeconds: saved.roundSeconds,
          }
        : initial,
    );
  }
  return (
    <div className={`demo-theme ${styles.frame}`}>
      <Header
        demoLabel={t("DEMOモード", "演示模式", "Demo mode")}
        demoExitLabel={t("DEMOモードを終了", "退出演示", "Exit demo")}
        demoExitHref={DEMO_TEACHER_HREFS.matching}
        leading={<DemoSelectionLink label={t("戻る", "返回", "Back")} />}
      />
      <main className={styles.room} lang={lang}>
        {variant === "chen" &&
          (phase && !teacher ? (
            <ApplicantHeader
              submittedRound={
                receipt?.group === group &&
                receipt.applicant === selectedApplicant
                  ? receipt.round
                  : undefined
              }
            />
          ) : (
            <h1 className={phase && teacher ? styles.studyHeading : undefined}>
              {!phase
                ? t(...SELECTION_TITLE)
                : MATCHING_VARIANT_LABELS[lang].chen}
            </h1>
          ))}
        {variant === "robot" ? (
          <RobotDemo dataset={dataset} selector={variantField} />
        ) : !phase ? (
          <section className="panel matching-card">
            {variantField}
            <p>
              {t(
                "選択した応募者以外は、得点順に申告します。",
                "除你操作的应聘者外，其他人按各自的得分排序。",
                "The other applicants rank companies by their own points.",
              )}
            </p>
            <button
              className="button primary"
              onClick={() => {
                const settings = readDemoSettings();
                const launch = (n: number) => {
                  applySettings(settings);
                  setArrivals(String(n));
                  setPhase("waiting");
                };
                if (sequence)
                  sequence.prepare({
                    launch,
                    min: 1,
                    max: MAX_ROOM_PARTICIPANTS,
                    item: "matching.chen",
                  });
                else launch(1);
              }}
            >
              {sequence && !sequence.playing
                ? sequence.label
                : t("デモを作成", "创建演示", "Create demo")}
            </button>
          </section>
        ) : (
          <>
            <RunControl
              student={{
                task: study.round,
                forced: study.forced,
                deadline: study.deadlineAt ?? null,
              }}
              controls={control.state}
              teacher={teacher}
              running={phase === "running"}
              onChange={control.change}
            >
              <MatchingDemoControls
                teacher={teacher}
                onSwitchView={() => setTeacher(!teacher)}
                onBack={reset}
              >
                {phase === "waiting" ? (
                  !sequence && (
                    <DemoAttendanceField
                      value={arrivals}
                      onChange={setArrivals}
                    />
                  )
                ) : (
                  <>
                    <label className="field">
                      {t("グループ", "组别", "Group")}
                      <select
                        value={group}
                        onChange={(e) => {
                          setGroup(Number(e.target.value));
                          setTeacher(false);
                        }}
                      >
                        {markets.map((g) => (
                          <option key={g.market} value={g.market}>
                            {g.market}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      {t("応募者", "应聘者", "Applicant")}
                      <select
                        value={selectedApplicant}
                        onChange={(e) =>
                          chooseApplicant(Number(e.target.value))
                        }
                      >
                        {design.truth.map((_, i) => (
                          <option key={i} value={i + 1}>
                            {i + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              </MatchingDemoControls>
              {teacher ? (
                <TeacherPanel
                  v={{
                    ...base,
                    role: "teacher",
                    grouping: setting,
                    markets,
                  }}
                  busy={false}
                  onSave={async (next) => {
                    if (!validDemoSettings(next))
                      throw new Error("Invalid demo settings");
                    applySettings(next);
                    localStorage.setItem(
                      demoSettingsKey(),
                      JSON.stringify(next),
                    );
                  }}
                  onClock={async (command) => {
                    const now = Date.now();
                    if (expired(study, now)) closeRound();
                    else setStudy(changeClock(study, command, now));
                  }}
                  command={async (action, grouping) => {
                    if (action === "finish") {
                      if (expired(study, Date.now())) return closeRound();
                      setPhase("finished");
                      return;
                    }
                    control.launch(() => {
                      const next = grouping ?? setting;
                      const nextCompanyCount =
                        grouping?.companyCount ?? companyCount;
                      const nextStudy = openRound(
                        {
                          ...study,
                          roundSeconds:
                            grouping?.roundSeconds ?? study.roundSeconds,
                          condition: grouping?.condition ?? study.condition,
                          order: grouping?.order ?? study.order,
                        },
                        Date.now(),
                      );
                      const preview = planGrouping(
                        joined,
                        nextCompanyCount,
                        next,
                      );
                      if (!validJoined || !preview.ready) return;
                      setCompanyCount(nextCompanyCount);
                      setStudy(nextStudy);
                      setSetting(next);
                      const d = designFor(
                        "formal",
                        nextCompanyCount,
                        preview.size,
                      );
                      setMarkets(
                        Array.from({ length: preview.groups }, (_, i) => {
                          const humans = studentsInGroup(
                            joined,
                            next,
                            preview.groups,
                            i,
                          );
                          const order = drawPermutation(
                            preview.size,
                            randomInt,
                          );
                          return prepareDemoRound(
                            {
                              market: i + 1,
                              fitSeed: randomInt(2 ** 31),
                              roleOrder: order,
                              mechanism: "all",
                              result: null,
                              submitted: 0,
                              history: [],
                              bots: botSeats(preview.size, humans, 1),
                              publishedLottery: drawLottery(d, randomInt),
                            },
                            d,
                            nextStudy,
                            i === 0 ? 1 : undefined,
                          );
                        }),
                      );
                      setPhase("running");
                      setTeacher(false);
                    });
                  }}
                  download={
                    <button
                      className="button secondary small-button"
                      onClick={() => {
                        const data = studyCsv(
                          "DEMO",
                          study,
                          baseDesign,
                          markets.map((g) => ({
                            market: g.market,
                            fit_seed: g.fitSeed,
                            role_order: g.roleOrder!,
                            published_lottery: g.publishedLottery,
                            grades:
                              phase === "finished" ? (g.grades ?? {}) : {},
                            seats: g.history.map((history, i) => ({
                              applicant: i + 1,
                              nickname: null,
                              is_bot: g.bots?.includes(i + 1) ?? false,
                              history,
                            })),
                          })),
                        );
                        const url = URL.createObjectURL(
                          new Blob([data], { type: "text/csv;charset=utf-8" }),
                        );
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = "matching-demo.csv";
                        link.click();
                        setTimeout(() => URL.revokeObjectURL(url), 1000);
                      }}
                    >
                      {t("CSVを保存", "下载 CSV", "Download CSV")}
                    </button>
                  }
                />
              ) : (
                <ApplicantPanel
                  v={{
                    ...base,
                    role: "student",
                    study: applicantStudy(study, base.companyCount),
                    market: group,
                    applicant: selectedApplicant,
                    bots: market?.bots,
                    truth: design.truth[selectedApplicant - 1],
                    companies,
                    matrix,
                    report:
                      market?.history[selectedApplicant - 1]?.[method]
                        ?.report ?? null,
                    roundOutcomes:
                      phase === "finished" && market?.grades
                        ? Object.fromEntries(
                            ORDERS[study.order].flatMap((m) =>
                              market.grades?.[m]
                                ? [
                                    [
                                      m,
                                      market.grades[m].rows[
                                        selectedApplicant - 1
                                      ],
                                    ],
                                  ]
                                : [],
                            ),
                          )
                        : undefined,
                    result: null,
                  }}
                  busy={false}
                  draftRanking={drafts[seatKey] ?? []}
                  onDraftChange={(r) =>
                    setDrafts((prev) => ({ ...prev, [seatKey]: r }))
                  }
                  submit={closeRound}
                />
              )}
            </RunControl>
          </>
        )}
      </main>
    </div>
  );
}
