"use client";

import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { Header } from "@/components/shell";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import { demoHref, demoSelection, demoSessionKey } from "../demo";
import {
  fixedGroupCount,
  forecastRounds,
  integratedProtocol,
  integratedSizes,
  isPaired,
  professorProtocol,
  protocolNames,
  seniorProtocol,
  studyWindows,
} from "../protocol";
import styles from "./setup.module.css";

function onPageShow(refresh: () => void) {
  window.addEventListener("pageshow", refresh);
  return () => window.removeEventListener("pageshow", refresh);
}

export function PggDemoHeader({ settingsHref }: { settingsHref?: string }) {
  const t = translator(useExperimentLanguage());
  return (
    <Header
      demoLabel={t("DEMOモード", "演示模式", "Demo mode")}
      demoExitLabel={t("DEMOモードを終了", "退出演示", "Exit demo")}
      demoExitHref={DEMO_TEACHER_HREFS.pgg}
      leading={
        settingsHref ? (
          <Link className="button secondary small-button" href={settingsHref}>
            {t("実験設定に戻る", "返回实验设置", "Back to settings")}
          </Link>
        ) : (
          <DemoSelectionLink label={t("戻る", "返回", "Back")} />
        )
      }
    />
  );
}

export function PggDemoSettings() {
  const language = useExperimentLanguage();
  const t = translator(language);
  const query = useSearchParams();
  const selection = demoSelection(query.get("preset"), query.get("size"));
  const { protocol, size } = selection;
  const integrated = protocol === integratedProtocol;
  const paired = isPaired(protocol);
  const fixed = integrated ? fixedGroupCount(size) : 0;
  const pairs = (size / 5 - fixed) / 2;
  const exchanges = paired ? studyWindows.map((w) => w.exchange) : [9];
  const presets = {
    [integratedProtocol]: t(
      protocolNames[integratedProtocol],
      "综合版（5 个条件）",
      "Integrated (5 conditions)",
    ),
    [professorProtocol]: t(
      protocolNames[professorProtocol],
      "教授版（A/B/C）",
      "Professor (A/B/C)",
    ),
    [seniorProtocol]: t(
      protocolNames[seniorProtocol],
      "前辈版（两次换人）",
      "Senior (2 exchanges)",
    ),
  };
  const resume = useSyncExternalStore(
    onPageShow,
    () => Boolean(sessionStorage.getItem(demoSessionKey(selection))),
    () => false,
  );

  function select(preset: string, capacity?: string) {
    window.history.replaceState(
      null,
      "",
      demoHref(demoSelection(preset, capacity)),
    );
  }

  return (
    <main lang={language} className={`narrow-main ${styles.demoMain}`}>
      <section className={styles.setup}>
        <h1>{t("公共財ゲーム", "公共品博弈", "Public Goods Games")}</h1>
        <div className={styles.form}>
          <h2 className={styles.settingsTitle}>
            <SlidersHorizontal size={18} aria-hidden="true" />
            {t("実験設定", "实验设置", "Experiment settings")}
          </h2>
          <div className={styles.pair}>
            <label className="field">
              {t("実験プリセット", "实验方案", "Preset")}
              <select
                id="preset"
                value={protocol}
                onChange={(e) => select(e.target.value)}
              >
                {Object.entries(presets).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {t("定員", "人数", "Seats")}
              {integrated ? (
                <select
                  id="presetSize"
                  value={size}
                  onChange={(e) => select(protocol, e.target.value)}
                >
                  {integratedSizes.map((n) => (
                    <option key={n} value={n}>
                      {t(`${n}人`, `${n} 人`, String(n))}
                      {n < 100 && t("（動作確認）", "（试跑）", " (pilot)")}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  readOnly
                  value={t(
                    `${size}人（固定）`,
                    `${size} 人（固定）`,
                    `${size} (fixed)`,
                  )}
                />
              )}
            </label>
          </div>
          <dl className={styles.demoSummary} aria-live="polite">
            <div>
              <dt>{t("グループ", "分组", "Groups")}</dt>
              <dd>
                {t(
                  `5人 × ${size / 5}組`,
                  `每组 5 人，共 ${size / 5} 组`,
                  `${size / 5} × 5 players`,
                )}
              </dd>
            </div>
            <div>
              <dt>{t("参加者", "参与者", "Players")}</dt>
              <dd>
                {t(
                  `自分1人・自動${size - 1}人`,
                  `你和 ${size - 1} 个模拟席位`,
                  `You + ${size - 1} bots`,
                )}
              </dd>
            </div>
            <div>
              <dt>{t("回数", "轮数", "Rounds")}</dt>
              <dd>
                {protocol === seniorProtocol
                  ? t("本番24回", "正式 24 轮", "24 main")
                  : t(
                      "練習2回・本番24回",
                      "练习 2 轮，正式 24 轮",
                      "2 practice + 24 main",
                    )}
              </dd>
            </div>
            <div>
              <dt>{t("組の再編成", "重新分组", "Regrouping")}</dt>
              <dd>
                {t(
                  `第${exchanges.join("・")}回`,
                  `第 ${exchanges.join("、")} 轮`,
                  paired ? `Rounds ${exchanges.join(" & ")}` : "Round 9",
                )}
              </dd>
            </div>
            {integrated && (
              <div>
                <dt>{t("組の内訳", "分组安排", "Allocation")}</dt>
                <dd>
                  {t(
                    `固定${fixed}組・交換${pairs}ペア`,
                    `固定 ${fixed} 组，交换 ${pairs} 对`,
                    `${fixed} fixed · ${pairs} pairs`,
                  )}
                </dd>
              </div>
            )}
            {paired && (
              <div>
                <dt>{t("予想", "预测", "Forecasts")}</dt>
                <dd>
                  {t(
                    `${forecastRounds.length}回`,
                    `${forecastRounds.length} 次`,
                    String(forecastRounds.length),
                  )}
                </dd>
              </div>
            )}
          </dl>
          <div className={styles.actions}>
            <Link className="button primary" href={demoHref(selection, true)}>
              {resume
                ? t("デモを再開", "继续演示", "Resume demo")
                : t("参加説明へ", "查看参与说明", "Review consent")}
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
