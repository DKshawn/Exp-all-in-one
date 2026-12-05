"use client";
import { useState } from "react";
import { Header } from "@/components/shell";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import { MECHANISMS, evaluate, type Mechanism } from "../engine";
import { randomInt } from "@/experiments/double-auction/lib/random";
import {
  designFor,
  drawLottery,
  profileForSize,
  validGroupSize,
  type Ranking,
} from "../design";
import { VariantField, type Variant } from "../robot/fields";
import { RobotDemo } from "../robot/demo";
import { CompanyField } from "./company-field";
import { planGrouping, studentsInGroup, type Grouping } from "../grouping";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { resultsCsv } from "../export";
import type { Market, Phase } from "../model";
import { ApplicantPanel, TeacherPanel } from "./panels";
import { MATCHING_VARIANT_LABELS, mechanismName } from "./labels";
import styles from "./room.module.css";
export function MatchingDemo() {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [variant, setVariant] = useState<Variant>("chen");
  const [companies, setCompanies] = useState("3");
  const [setting, setSetting] = useState<Grouping>({ by: "size", value: 3 });
  const [arrivals, setArrivals] = useState("1");
  const [otherMarkets, setOtherMarkets] = useState<Market[]>([]);
  const companyCount = validGroupSize(Number(companies))
    ? Number(companies)
    : 3;
  const joined = Number(arrivals);
  const validJoined =
    Number.isInteger(joined) && joined >= 1 && joined <= MAX_ROOM_PARTICIPANTS;
  const plan = planGrouping(validJoined ? joined : 0, companyCount, setting);
  const [applicant, setApplicant] = useState(1);
  const [finishedApplicant, setFinishedApplicant] = useState<number | null>(
    null,
  );
  const [drafts, setDrafts] = useState<Record<number, Ranking>>({});
  const size = Math.max(companyCount, Math.min(150, plan.size));
  const profile = profileForSize(size, companyCount);
  const design = designFor(profile, companyCount, size);
  const [m, setM] = useState<Mechanism>("boston"),
    [phase, setPhase] = useState<Phase | null>(null),
    [result, setResult] = useState<ReturnType<typeof evaluate> | null>(null),
    [teacher, setTeacher] = useState(true);
  const variantField = <VariantField value={variant} change={setVariant} />;
  const report = result?.rows[applicant - 1]?.report ?? null;
  const humanApplicant = Math.min(finishedApplicant ?? applicant, size);
  const firstGroupStudents = studentsInGroup(joined, setting, plan.groups, 0);
  const bots = design.truth
    .map((_, i) => i + 1)
    .filter((id) => id !== humanApplicant)
    .slice(Math.max(0, firstGroupStudents - 1));
  const reports = result
    ? result.rows.map((row) => row.report)
    : design.truth.map((truth, i) => (i + 1 === humanApplicant ? null : truth));
  const market: Market = {
    market: 1,
    bots: phase === "waiting" ? [] : bots,
    mechanism: m,
    result,
    submitted: phase === "waiting" ? 0 : result ? size : size - 1,
  };
  const base = {
    profile,
    companyCount: design.companies.length,
    groupSize: size,
    code: "DEMO",
    title: "Matching",
    phase: phase ?? "waiting",
    byAttendance: true,
    capacity: phase === "waiting" ? 0 : size * plan.groups,
    joined: validJoined ? joined : 0,
  };
  function reset() {
    setResult(null);
    setOtherMarkets([]);
    setFinishedApplicant(null);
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
        <h1>
          {variant === "robot" ? MATCHING_VARIANT_LABELS.robot : "Matching"}
        </h1>
        {variant === "robot" ? (
          <RobotDemo selector={variantField} />
        ) : !phase ? (
          <section className="panel matching-card">
            {variantField}
            <CompanyField value={companies} change={setCompanies} />
            <p>
              {t(
                "選択した応募者以外は、得点順に申告します。",
                "除你操作的应聘者外，其他人按各自的得分排序。",
                "The other applicants rank companies by their own points.",
              )}
            </p>
            <label className="field">
              {t("アルゴリズム", "匹配机制", "Matching mechanism")}
              <select
                value={m}
                onChange={(e) => setM(e.target.value as Mechanism)}
              >
                {MECHANISMS.map((v) => (
                  <option key={v} value={v}>
                    {mechanismName(v, lang)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button primary"
              disabled={!validGroupSize(Number(companies))}
              onClick={() => {
                setSetting({ by: "size", value: Math.max(3, companyCount) });
                setArrivals("1");
                setApplicant(1);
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
                  {phase === "waiting" && (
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
                  )}
                  <label className="field">
                    {t("応募者", "应聘者", "Applicant")}
                    <select
                      value={Math.min(applicant, size)}
                      onChange={(e) => {
                        setApplicant(Number(e.target.value));
                        if (phase !== "waiting") setTeacher(false);
                      }}
                    >
                      {design.truth.map((_, i) => (
                        <option key={i} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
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
                    {t("設定に戻る", "返回设置", "Back to setup")}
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
                  markets: phase === "waiting" ? [] : [market, ...otherMarkets],
                }}
                busy={false}
                command={async (action, grouping) => {
                  if (action === "finish") {
                    setPhase("finished");
                    setFinishedApplicant(applicant);
                    return;
                  }
                  const next = grouping ?? setting;
                  const preview = planGrouping(joined, companyCount, next);
                  setSetting(next);
                  setApplicant(Math.min(applicant, preview.size));
                  if (action === "configure" || !validJoined || !preview.ready)
                    return;
                  const d = designFor(
                    profileForSize(preview.size, companyCount),
                    companyCount,
                    preview.size,
                  );
                  setOtherMarkets(
                    Array.from({ length: preview.groups - 1 }, (_, i) => {
                      const humans = studentsInGroup(
                        joined,
                        next,
                        preview.groups,
                        i + 1,
                      );
                      return {
                        market: i + 2,
                        mechanism: m,
                        submitted: preview.size,
                        bots: d.truth.map((_, j) => j + 1).slice(humans),
                        result: evaluate(
                          m,
                          d.truth,
                          d,
                          drawLottery(d, randomInt),
                        ),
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
                          (phase === "waiting"
                            ? []
                            : [market, ...otherMarkets]
                          ).flatMap((g) =>
                            design.truth.map((truth, i) => ({
                              is_bot: g.bots?.includes(i + 1),
                              market: g.market,
                              mechanism: g.mechanism,
                              applicant: i + 1,
                              nickname: null,
                              report: g.market === 1 ? reports[i] : truth,
                              submitted_at: null,
                              result: g.result,
                            })),
                          ),
                          profile,
                          true,
                          design.companies.length,
                          size,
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
                  market: 1,
                  applicant: Math.min(applicant, size),
                  bots: market.bots,
                  mechanism: m,
                  truth: design.truth[Math.min(applicant, size) - 1],
                  report:
                    phase === "finished" ? reports[applicant - 1] : report,
                  result: result?.rows[applicant - 1] ?? null,
                }}
                busy={false}
                draftRanking={drafts[applicant] ?? []}
                onDraftChange={(r) =>
                  setDrafts((prev) => ({ ...prev, [applicant]: r }))
                }
                submit={(r) => {
                  setFinishedApplicant(applicant);
                  setResult(
                    evaluate(
                      m,
                      design.truth.map((truth, i) =>
                        i + 1 === applicant ? r : truth,
                      ),
                      design,
                      drawLottery(design, randomInt),
                    ),
                  );
                  setPhase("finished");
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
