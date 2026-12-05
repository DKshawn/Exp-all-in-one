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
  validCompanyCount,
  DEFAULT_COMPANY_COUNT,
  type Profile,
  type Ranking,
} from "../design";
import { VariantField, type Variant } from "../robot/fields";
import { RobotDemo } from "../robot/demo";
import { GroupingField } from "./grouping-field";
import { ProfileField } from "./profile-field";
import { resultsCsv } from "../export";
import type { Market, Phase } from "../model";
import { ApplicantPanel, TeacherPanel } from "./panels";
import { MATCHING_VARIANT_LABELS, mechanismName } from "./labels";
import styles from "./room.module.css";
export function MatchingDemo() {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [variant, setVariant] = useState<Variant>("chen");
  const [profile, setProfile] = useState<Profile>("practice");
  const [attendance, setAttendance] = useState(true);
  const byAttendance = profile === "practice" && attendance;
  const [companyCount, setCompanyCount] = useState(
    String(DEFAULT_COMPANY_COUNT),
  );
  const [applicant, setApplicant] = useState(1);
  const [finishedApplicant, setFinishedApplicant] = useState<number | null>(
    null,
  );
  const [drafts, setDrafts] = useState<Record<number, Ranking>>({});
  const count = Number(companyCount);
  const design = designFor(
      profile,
      validCompanyCount(count) ? count : DEFAULT_COMPANY_COUNT,
    ),
    size = design.truth.length;
  const [m, setM] = useState<Mechanism>("boston"),
    [phase, setPhase] = useState<Phase | null>(null),
    [result, setResult] = useState<ReturnType<typeof evaluate> | null>(null),
    [teacher, setTeacher] = useState(true);
  const variantField = <VariantField value={variant} change={setVariant} />;
  const report = result?.rows[applicant - 1].report ?? null;
  const humanApplicant = finishedApplicant ?? applicant;
  const reports = result
    ? result.rows.map((row) => row.report)
    : design.truth.map((truth, i) => (i + 1 === humanApplicant ? null : truth));
  const market: Market = {
    market: 1,
    bots:
      byAttendance && phase !== "waiting"
        ? design.truth
            .map((_, i) => i + 1)
            .filter((id) => id !== humanApplicant)
        : [],
    mechanism: m,
    result,
    submitted: phase === "waiting" ? 0 : result ? size : size - 1,
  };
  const base = {
    profile,
    companyCount: design.companies.length,
    code: "DEMO",
    title: "Matching",
    phase: phase ?? "waiting",
    byAttendance,
    capacity: byAttendance && phase === "waiting" ? 0 : size,
    joined: byAttendance ? 1 : size,
  };
  function reset() {
    setResult(null);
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
            <ProfileField
              profile={profile}
              onChange={(p) => {
                setProfile(p);
                setApplicant(1);
              }}
              companyCount={companyCount}
              onCompanyCountChange={setCompanyCount}
            />
            {profile === "practice" && (
              <GroupingField attendance={attendance} change={setAttendance} />
            )}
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
              disabled={profile === "formal" && !validCompanyCount(count)}
              onClick={() => setPhase("waiting")}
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
                  <label className="field">
                    {t("応募者", "应聘者", "Applicant")}
                    <select
                      value={applicant}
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
                  markets: byAttendance && phase === "waiting" ? [] : [market],
                }}
                busy={false}
                command={async (action) => {
                  setPhase(action === "start" ? "running" : "finished");
                  if (action === "start") setTeacher(false);
                  else setFinishedApplicant(applicant);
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
                          (byAttendance && phase === "waiting"
                            ? []
                            : reports
                          ).map((r, i) => ({
                            is_bot: market.bots?.includes(i + 1),
                            market: 1,
                            mechanism: m,
                            applicant: i + 1,
                            nickname: null,
                            report: phase === "waiting" ? null : r,
                            submitted_at: null,
                            result,
                          })),
                          profile,
                          byAttendance,
                          design.companies.length,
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
                  applicant,
                  bots: market.bots,
                  mechanism: m,
                  truth: design.truth[applicant - 1],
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
