"use client";
import { useMemo, useState } from "react";
import { Header } from "@/components/shell";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import { evaluateAll } from "../engine";
import { randomInt } from "@/experiments/double-auction/lib/random";
import {
  assignRoles,
  designFor,
  drawPermutation,
  drawLottery,
  profileForSize,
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
import { resultsCsv } from "../export";
import {
  applicantCompanies,
  fullInformation,
  DEFAULT_INFORMATION,
  type InformationLevel,
} from "../information";
import type { Market, Phase } from "../model";
import { ApplicantPanel, TeacherPanel } from "./panels";
import { BACK_TO_SELECTION, SELECTION_TITLE } from "./labels";
import styles from "./room.module.css";

type DemoMarket = Extract<Market, { mechanism: "all" }> & {
  pendingApplicant?: number;
  publishedLottery?: number[];
};

function botSeats(size: number, students: number, player: number) {
  return Array.from({ length: size }, (_, i) => i + 1)
    .filter((id) => id !== player)
    .slice(students - 1);
}

export function MatchingDemo() {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [variant, setVariant] = useState<MatchingVariant>("chen");
  const [companyCount, setCompanyCount] = useState(3);
  const [informationLevel, setInformationLevel] =
    useState<InformationLevel>(DEFAULT_INFORMATION);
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
  const profile = profileForSize(size, companyCount);
  const market = markets[group - 1];
  const roleOrder = market?.roleOrder;
  const { baseDesign, design } = useMemo(() => {
    const baseDesign = designFor(profile, companyCount, size);
    return { baseDesign, design: assignRoles(baseDesign, roleOrder) };
  }, [profile, companyCount, size, roleOrder]);
  const selectedApplicant = applicants[group] ?? 1;
  const seatKey = group + "/" + selectedApplicant;
  const companies = useMemo(
    () => applicantCompanies(design, selectedApplicant, informationLevel),
    [design, selectedApplicant, informationLevel],
  );
  const matrix = useMemo(
    () => fullInformation(design, informationLevel),
    [design, informationLevel],
  );
  const [phase, setPhase] = useState<Phase | null>(null),
    [teacher, setTeacher] = useState(true);
  const variantField = <VariantField value={variant} change={setVariant} />;
  const row = market?.result?.rows[selectedApplicant - 1];
  const base = {
    profile,
    informationLevel,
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
    if (phase === "running" && market.pendingApplicant !== undefined) {
      const students = studentsInGroup(
        joined,
        setting,
        markets.length,
        group - 1,
      );
      updateMarket({
        pendingApplicant: id,
        bots: botSeats(size, students, id),
      });
    }
    setTeacher(false);
  }

  function submitRanking(ranking: Ranking) {
    if (phase !== "running" || market.pendingApplicant !== selectedApplicant)
      return;
    const reports = design.truth.map((truth, i) =>
      i + 1 === selectedApplicant ? ranking : truth,
    );
    const result = evaluateAll(
      reports,
      design,
      market.publishedLottery ?? drawLottery(design, randomInt),
    );
    updateMarket({ pendingApplicant: undefined, result, submitted: size });
    setPhase("finished");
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
                setInformationLevel(DEFAULT_INFORMATION);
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
            <section
              className={`demo-panel ${styles.debug}`}
              aria-label={t("デモ操作", "演示调试面板", "Demo controls")}
            >
              <div className="demo-controls">
                <div className="demo-options">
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
                  <button
                    className="button secondary small-button"
                    onClick={() => setTeacher(!teacher)}
                  >
                    {teacher
                      ? t(
                          "応募者画面を見る",
                          "查看应聘者界面",
                          "View applicant",
                        )
                      : t("教員画面を見る", "查看教师界面", "View teacher")}
                  </button>
                </div>
                <div className="demo-actions">
                  <button
                    className="button secondary small-button"
                    onClick={reset}
                  >
                    {t(...BACK_TO_SELECTION)}
                  </button>
                </div>
              </div>
            </section>
            {teacher ? (
              <TeacherPanel
                v={{
                  ...base,
                  role: "teacher",
                  grouping: setting,
                  markets,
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
                  const nextInformation =
                    grouping?.informationLevel ?? informationLevel;
                  const preview = planGrouping(joined, nextCompanyCount, next);
                  if (!validJoined || !preview.ready) return;
                  setCompanyCount(nextCompanyCount);
                  setInformationLevel(nextInformation);
                  setSetting(next);
                  const d = designFor(
                    profileForSize(preview.size, nextCompanyCount),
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
                      const order = drawPermutation(preview.size, randomInt);
                      const groupDesign = assignRoles(d, order);
                      const publishedLottery =
                        nextInformation === "full"
                          ? drawLottery(d, randomInt)
                          : undefined;
                      // The other groups submit their point-based rankings at the start.
                      const result =
                        i === 0
                          ? null
                          : evaluateAll(
                              groupDesign.truth,
                              groupDesign,
                              publishedLottery ?? drawLottery(d, randomInt),
                            );
                      return {
                        market: i + 1,
                        roleOrder: order,
                        mechanism: "all",
                        pendingApplicant: i === 0 ? 1 : undefined,
                        publishedLottery,
                        submitted: result ? preview.size : preview.size - 1,
                        bots: botSeats(preview.size, humans, 1),
                        result,
                      };
                    }),
                  );
                  setPhase("running");
                  setTeacher(false);
                }}
                download={
                  <a
                    className="button secondary small-button"
                    download="matching-demo.csv"
                    href={
                      "data:text/csv;charset=utf-8," +
                      encodeURIComponent(
                        resultsCsv(
                          "DEMO",
                          markets.flatMap((g) =>
                            assignRoles(baseDesign, g.roleOrder).truth.map(
                              (truth, i) => ({
                                role_order: g.roleOrder,
                                is_bot: g.bots?.includes(i + 1),
                                market: g.market,
                                mechanism: g.mechanism,
                                applicant: i + 1,
                                nickname: null,
                                report:
                                  g.result?.rows[i].report ??
                                  (g.pendingApplicant === i + 1 ? null : truth),
                                submitted_at: null,
                                result: g.result,
                                published_lottery: g.publishedLottery,
                              }),
                            ),
                          ),
                          profile,
                          true,
                          design.companies.length,
                          size,
                          informationLevel,
                        ),
                      )
                    }
                  >
                    {t("CSVを保存", "下载 CSV", "Download CSV")}
                  </a>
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
                  publishedLottery: market?.publishedLottery,
                  fullInformation: matrix,
                  report:
                    row?.report ??
                    (market && market.pendingApplicant !== selectedApplicant
                      ? design.truth[selectedApplicant - 1]
                      : null),
                  result: row ?? null,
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
