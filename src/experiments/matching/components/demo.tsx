"use client";
import { useMemo, useState } from "react";
import { Header } from "@/components/shell";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import { gradeStudyRound } from "../engine";
import { randomInt } from "@/experiments/double-auction/lib/random";
import {
  assignRoles,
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
import { RobotDemo } from "../robot/demo";
import { planGrouping, studentsInGroup, type Grouping } from "../grouping";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import {
  defaultStudy,
  methodFor,
  ORDERS,
  studyCsv,
  studyMatrix,
  tieredDesign,
  type Study,
  type History,
} from "../study";
import { applicantCompanies } from "../information";
import type { Market, Phase } from "../model";
import { ApplicantPanel, TeacherPanel } from "./panels";
import { MatchingDemoControls } from "./demo-controls";
import { SELECTION_TITLE } from "./labels";
import styles from "./room.module.css";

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
  const design = assignRoles(
      tieredDesign(base, market.fitSeed, study.payoffScale),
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

export function MatchingDemo() {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [variant, setVariant] = useState<MatchingVariant>("chen");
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
  const size = plan.size;
  const market = markets[group - 1];
  const roleOrder = market?.roleOrder;
  const baseDesign = designFor("formal", companyCount, size);
  const fitSeed = market?.fitSeed;
  const design = useMemo(
    () =>
      fitSeed === undefined
        ? baseDesign
        : assignRoles(
            tieredDesign(baseDesign, fitSeed, study.payoffScale),
            roleOrder,
          ),
    [baseDesign, fitSeed, study.payoffScale, roleOrder],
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

  function submitRanking(ranking: Ranking) {
    if (phase !== "running" || market.pendingApplicant !== selectedApplicant)
      return;
    const history = market.history.map((seat, i) =>
      i + 1 === selectedApplicant
        ? {
            ...seat,
            [method]: {
              report: ranking,
              submittedAt: new Date().toISOString(),
            },
          }
        : seat,
    );
    const grades = {
      ...market.grades,
      [method]: gradeStudyRound(
        method,
        history.map((seat) => seat[method]!.report),
        design,
        market.publishedLottery,
      ),
    };
    const updated = markets.map((g) =>
      g === market
        ? {
            ...g,
            history,
            grades,
            submitted: size,
            pendingApplicant: undefined,
          }
        : g,
    );
    if (study.round === 3) {
      setMarkets(updated);
      setPhase("finished");
    } else {
      const next = { ...study, round: study.round + 1 };
      setMarkets(
        updated.map((g) =>
          prepareDemoRound(
            g,
            baseDesign,
            next,
            g.market === group ? selectedApplicant : undefined,
          ),
        ),
      );
      setStudy(next);
    }
  }

  function reset() {
    setMarkets([]);
    setGroup(1);
    setApplicants({});
    setDrafts({});
    setPhase(null);
    setTeacher(true);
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
        {variant === "chen" && (
          <h1 className={phase && teacher ? styles.studyHeading : undefined}>
            {!phase
              ? t(...SELECTION_TITLE)
              : teacher
                ? MATCHING_VARIANT_LABELS[lang].chen
                : "Matching"}
          </h1>
        )}
        {variant === "robot" ? (
          <RobotDemo selector={variantField} />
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
                setCompanyCount(3);
                setStudy(defaultStudy());
                setSetting({ by: "size", value: 3 });
                setArrivals("1");
                setPhase("waiting");
              }}
            >
              {t("デモを作成", "创建演示", "Create demo")}
            </button>
          </section>
        ) : (
          <>
            <MatchingDemoControls
              teacher={teacher}
              onSwitchView={() => setTeacher(!teacher)}
              onBack={reset}
            >
              {phase === "waiting" ? (
                <label className="field">
                  {t("デモ入室人数", "模拟到场人数", "Demo attendance")}
                  <input
                    type="number"
                    name="demoAttendance"
                    min={1}
                    max={MAX_ROOM_PARTICIPANTS}
                    step={1}
                    value={arrivals}
                    onChange={(e) => setArrivals(e.target.value)}
                  />
                </label>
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
                      onChange={(e) => chooseApplicant(Number(e.target.value))}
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
                  markets:
                    phase === "finished"
                      ? markets
                      : markets.map((g) => ({ ...g, grades: undefined })),
                }}
                busy={false}
                command={async (action, grouping) => {
                  if (action === "finish") {
                    setPhase("finished");
                    return;
                  }
                  const next = grouping ?? setting;
                  const nextCompanyCount =
                    grouping?.companyCount ?? companyCount;
                  const nextStudy = {
                    ...defaultStudy(),
                    condition: grouping?.condition ?? study.condition,
                    order: grouping?.order ?? study.order,
                  };
                  const preview = planGrouping(joined, nextCompanyCount, next);
                  if (!validJoined || !preview.ready) return;
                  setCompanyCount(nextCompanyCount);
                  setStudy(nextStudy);
                  setSetting(next);
                  const d = designFor("formal", nextCompanyCount, preview.size);
                  setMarkets(
                    Array.from({ length: preview.groups }, (_, i) => {
                      const humans = studentsInGroup(
                        joined,
                        next,
                        preview.groups,
                        i,
                      );
                      const order = drawPermutation(preview.size, randomInt);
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
                          grades: phase === "finished" ? (g.grades ?? {}) : {},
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
                  market: group,
                  applicant: selectedApplicant,
                  bots: market?.bots,
                  truth: design.truth[selectedApplicant - 1],
                  companies,
                  matrix,
                  report:
                    market?.history[selectedApplicant - 1]?.[method]?.report ??
                    null,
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
                submit={submitRanking}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
