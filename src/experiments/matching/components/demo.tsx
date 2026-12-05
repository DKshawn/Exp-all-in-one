"use client";
import { useState } from "react";
import { Header } from "@/components/shell";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import { MECHANISMS, evaluate, type Mechanism } from "../engine";
import { randomInt } from "@/experiments/double-auction/lib/random";
import { designFor, drawLottery, type Profile } from "../design";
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
  const design = designFor(profile),
    size = design.truth.length;
  const [m, setM] = useState<Mechanism>("boston"),
    [phase, setPhase] = useState<Phase | null>(null),
    [result, setResult] = useState<ReturnType<typeof evaluate> | null>(null),
    [teacher, setTeacher] = useState(true);
  const variantField = <VariantField value={variant} change={setVariant} />;
  const report = result?.rows[0].report ?? null;
  const reports = [report, ...design.truth.slice(1)];
  const market: Market = {
    market: 1,
    bots: byAttendance && phase !== "waiting" ? [2, 3] : [],
    mechanism: m,
    result,
    submitted: phase === "waiting" ? 0 : report ? size : size - 1,
  };
  const base = {
    profile,
    code: "DEMO",
    title: "Matching",
    phase: phase ?? "waiting",
    byAttendance,
    capacity: byAttendance && phase === "waiting" ? 0 : size,
    joined: byAttendance ? 1 : size,
  };
  function reset() {
    setResult(null);
    setPhase(null);
    setTeacher(true);
  }
  return (
    <div className="demo-theme">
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
            <ProfileField profile={profile} onChange={setProfile} />
            {profile === "practice" && (
              <GroupingField attendance={attendance} change={setAttendance} />
            )}
            <p>
              {t(
                `応募者1を操作します。他の${size - 1}人は得点順に申告します。`,
                `你扮演应聘者 1，其他 ${size - 1} 人按各自的真实得分排序。`,
                `You are applicant 1. The other ${size - 1} applicants rank companies by their own points.`,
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
              onClick={() => setPhase("waiting")}
            >
              {t("デモを作成", "创建演示", "Create demo")}
            </button>
          </section>
        ) : (
          <>
            <div className="matching-actions">
              <button
                className="button secondary small-button"
                onClick={() => setTeacher(!teacher)}
              >
                {teacher
                  ? t("応募者画面を見る", "查看应聘者界面", "View applicant")
                  : t("教員画面を見る", "查看教师界面", "View teacher")}
              </button>
              <button className="button secondary small-button" onClick={reset}>
                {t("設定に戻る", "返回设置", "Back to setup")}
              </button>
            </div>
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
                            is_bot: byAttendance && i > 0,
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
                  applicant: 1,
                  bots: market.bots,
                  mechanism: m,
                  truth: design.truth[0],
                  report,
                  result: result?.rows[0] ?? null,
                }}
                busy={false}
                submit={(r) => {
                  setResult(
                    evaluate(
                      m,
                      [r, ...design.truth.slice(1)],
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
