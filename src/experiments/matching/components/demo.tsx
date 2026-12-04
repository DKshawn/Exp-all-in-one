"use client";
import { useState } from "react";
import { Header } from "@/components/shell";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import {
  MECHANISMS,
  TRUE_RANKS,
  evaluate,
  type Mechanism,
  type Ranking,
} from "../engine";
import { resultsCsv } from "../export";
import type { Market, Phase } from "../model";
import { ApplicantPanel, TeacherPanel } from "./panels";
import { mechanismName } from "./labels";
import styles from "./room.module.css";
export function MatchingDemo() {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [m, setM] = useState<Mechanism>("boston"),
    [phase, setPhase] = useState<Phase | null>(null),
    [report, setReport] = useState<Ranking | null>(null),
    [teacher, setTeacher] = useState(true);
  const reports = [report, TRUE_RANKS[1], TRUE_RANKS[2]] as const;
  const result = report ? evaluate(m, [report, ...TRUE_RANKS.slice(1)]) : null;
  const market: Market = {
    market: 1,
    mechanism: m,
    result,
    submitted: phase === "waiting" ? 0 : report ? 3 : 2,
  };
  const base = {
    code: "DEMO",
    title: "Matching",
    phase: phase ?? "waiting",
    capacity: 3,
    joined: 3,
  };
  function reset() {
    setReport(null);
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
        <h1>Matching</h1>
        {!phase ? (
          <section className="panel matching-card">
            <p>
              {t(
                "応募者1を操作します。他の2人は得点順に申告します。",
                "你扮演应聘者 1，另外两人按各自的真实得分排序。",
                "You are applicant 1. The other two applicants rank companies by their own points.",
              )}
            </p>
            <label className="field">
              {t("採用方式", "录用机制", "Hiring mechanism")}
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
                v={{ ...base, role: "teacher", markets: [market] }}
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
                          reports.map((r, i) => ({
                            market: 1,
                            mechanism: m,
                            applicant: i + 1,
                            nickname: null,
                            report: phase === "waiting" ? null : r,
                            submitted_at: null,
                            result,
                          })),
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
                  mechanism: m,
                  truth: TRUE_RANKS[0],
                  report,
                  result: result?.rows[0] ?? null,
                }}
                busy={false}
                submit={(r) => {
                  setReport(r);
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
