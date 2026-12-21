"use client";

import { useDemoStep } from "@/components/series-step";
import { presetOf, seriesItem } from "@/lib/series-presets";
import { PggRoom } from "./room";
import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { keepDemoSeries } from "@/lib/experiment-series";
import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { Header } from "@/components/shell";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import { PggTimingFields } from "./timing-fields";
import { PggAlphaField } from "./alpha-field";
import { validAlpha } from "../allocation";
import { showConsentForm } from "../consent";
import { limitRounds, validTiming } from "../timing";
import {
  demoHref,
  demoSelection,
  demoSessionKey,
  sizesForDemo,
  type DemoSelection,
} from "../demo";
import {
  forecastRounds,
  integratedProtocol,
  pilotProtocol,
  pilotTotal,
  maxSeats,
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

export function PggSequenceDemo() {
  const [active, setActive] = useState<DemoSelection>();
  const [settings, setSettings] = useState<DemoSelection>();
  const t = translator(useExperimentLanguage());
  const step = useDemoStep()!;
  function back() {
    step.onPilotDone([]);
    setActive(undefined);
  }
  return (
    <div className="demo-theme">
      {active ? (
        <>
          <Header
            demoLabel={t("DEMOモード", "演示模式", "Demo mode")}
            demoExitHref={DEMO_TEACHER_HREFS.pgg}
            leading={
              <button className="button secondary small-button" onClick={back}>
                {t("実験設定に戻る", "返回实验设置", "Back to settings")}
              </button>
            }
          />
          <PggRoom role="demo" selection={active} onRestart={back} />
        </>
      ) : (
        <>
          <PggDemoHeader />
          <PggDemoSettings
            initial={settings}
            onCreate={(s) => {
              setSettings(s);
              setActive(s);
            }}
          />
        </>
      )}
    </div>
  );
}
export function PggDemoSettings({
  initial,
  onCreate,
}: { initial?: DemoSelection; onCreate?: (s: DemoSelection) => void } = {}) {
  const step = useDemoStep();
  const language = useExperimentLanguage();
  const t = translator(language);
  // History navigation can restore the cached page with the original server props.
  const query = useSearchParams();
  const [selection, setSelection] = useState(
    () =>
      initial ??
      demoSelection(
        step
          ? new URLSearchParams({
              preset: presetOf(step.item, "pgg") ?? professorProtocol,
            })
          : query,
      ),
  );
  const { protocol, size, rounds, timing, alpha } = selection;
  const valid = validAlpha(alpha) && validTiming(timing, protocol, rounds);

  const paired = isPaired(protocol);
  const pilot = protocol === pilotProtocol;
  const total = pilot ? pilotTotal(size) : size;
  const groups = Math.floor(total / 5);
  const waiting = total % 5;
  const ring = groups % 2;
  const pairs = (groups - ring * 3) / 2;
  const exchanges = paired ? studyWindows.map((w) => w.exchange) : [9];
  const presets = {
    [integratedProtocol]: t(
      protocolNames[integratedProtocol],
      "综合版（隐藏离开者）",
      "Integrated (hidden)",
    ),
    [professorProtocol]: t(
      protocolNames[professorProtocol],
      "教授版（A/B/C）",
      "Professor (A/B/C)",
    ),
    [seniorProtocol]: t(
      protocolNames[seniorProtocol],
      "前辈版（公开离开者）",
      "Senior (visible)",
    ),
    [pilotProtocol]: t(
      protocolNames[pilotProtocol],
      "前辈版 Pilot（自动补位）",
      "Senior pilot (auto-fill)",
    ),
  };
  // The server cannot know whether this demo can resume. Keep settings
  // and navigation inactive until the client has read the session.
  const resume = useSyncExternalStore<boolean | null>(
    onPageShow,
    () => Boolean(sessionStorage.getItem(demoSessionKey(selection))),
    () => null,
  );
  const hydrated = resume !== null;

  function update(next: DemoSelection) {
    setSelection(next);
    if (step) return;
    if (
      validAlpha(next.alpha) &&
      validTiming(next.timing, next.protocol, next.rounds)
    )
      window.history.replaceState(
        null,
        "",
        keepDemoSeries(demoHref(next), query),
      );
  }

  const action =
    resume && valid
      ? t("デモを再開", "继续演示", "Resume demo")
      : showConsentForm
        ? t("同意書へ", "查看同意书", "Review consent")
        : t("実験説明へ", "进入实验说明", "View instructions");

  return (
    <main lang={language} className={`narrow-main ${styles.demoMain}`}>
      <section className={styles.setup}>
        <div className={styles.demoHeading}>
          <h1>{t("公共財ゲーム", "公共品博弈", "Public Goods Games")}</h1>
          <h2 className={styles.settingsTitle}>
            <SlidersHorizontal size={18} aria-hidden="true" />
            {t("実験設定", "实验设置", "Experiment settings")}
          </h2>
        </div>
        <fieldset
          className={styles.form}
          disabled={!hydrated}
          inert={!hydrated}
        >
          <div className={styles.pair}>
            <label className="field">
              {t("実験プリセット", "实验方案", "Preset")}
              <select
                id="preset"
                value={protocol}
                onChange={(e) =>
                  update({
                    ...demoSelection(
                      new URLSearchParams({ preset: e.target.value }),
                    ),
                    alpha,
                  })
                }
              >
                {Object.entries(presets).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {pilot
                ? t("想定参加人数", "模拟到场人数", "Simulated turnout")
                : t("定員", "人数", "Seats")}

              <select
                id="presetSize"
                value={size}
                onChange={(e) =>
                  update({ ...selection, size: Number(e.target.value) })
                }
              >
                {sizesForDemo(protocol).map((n) => (
                  <option key={n} value={n}>
                    {t(`${n}人`, `${n} 人`, String(n))}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {protocol === professorProtocol && (
            <label className="field">
              {t("ラウンド数", "正式轮数", "Main rounds")}
              <select
                name="rounds"
                value={rounds}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  update({
                    ...selection,
                    rounds: n,
                    timing: limitRounds(timing, n),
                  });
                }}
              >
                {Array.from({ length: 24 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <PggAlphaField
            value={alpha}
            onChange={(alpha) => update({ ...selection, alpha })}
          />
          <PggTimingFields
            key={protocol}
            protocol={protocol}
            rounds={rounds}
            timing={timing}
            onChange={(value) => update({ ...selection, timing: value })}
          />
          <dl className={styles.demoSummary} aria-live="polite">
            <div>
              <dt>{t("グループ", "分组", "Groups")}</dt>
              <dd>
                {t(
                  `5人 × ${groups}組`,
                  `每组 5 人，共 ${groups} 组`,
                  `${groups} × 5 players`,
                )}
              </dd>
            </div>
            <div>
              <dt>{t("参加者", "参与者", "Players")}</dt>
              <dd>
                {pilot
                  ? t(
                      `自分1人・模擬${size - 1}人`,
                      `你和 ${size - 1} 个模拟席位`,
                      `You + ${size - 1} simulated`,
                    )
                  : t(
                      `自分1人・自動${size - 1}人`,
                      `你和 ${size - 1} 个模拟席位`,
                      `You + ${size - 1} bots`,
                    )}
              </dd>
            </div>
            <div>
              <dt>{t("回数", "轮数", "Rounds")}</dt>
              <dd>
                {paired
                  ? t("本番24回", "正式 24 轮", "24 main")
                  : t(
                      `練習2回・本番${rounds}回`,
                      `练习 2 轮，正式 ${rounds} 轮`,
                      `2 practice + ${rounds} main`,
                    )}
              </dd>
            </div>
            {pilot && (
              <div>
                <dt>{t("補充ロボット", "补位机器人", "Added robots")}</dt>
                <dd>{total - size}</dd>
              </div>
            )}
            {pilot && (
              <div>
                <dt>{t("成果報酬の上限", "奖金上限", "Bonus cap")}</dt>
                <dd>{t("427円", "427 日元", "427 JPY")}</dd>
              </div>
            )}
            {waiting > 0 && (
              <div>
                <dt>{t("抽選待機", "随机待机", "Standby")}</dt>
                <dd>{t(`${waiting}人`, `${waiting} 人`, String(waiting))}</dd>
              </div>
            )}
            {rounds >= 9 && (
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
            )}
            {paired && (
              <div>
                <dt>{t("組の内訳", "分组安排", "Allocation")}</dt>
                <dd>
                  {t(
                    `${pairs}ペア${ring ? "・3組の輪1つ" : ""}`,
                    `${pairs} 对${ring ? "，另有 3 组循环交换" : ""}`,
                    `${pairs} pairs${ring ? " + 1 cycle of 3" : ""}`,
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
            {step && onCreate ? (
              <button
                type="button"
                className="button primary"
                disabled={!hydrated || !valid}
                onClick={() =>
                  step.prepare({
                    item: seriesItem("pgg", protocol),
                    count: size,
                    min: pilot ? 1 : undefined,
                    max: pilot ? maxSeats : undefined,
                    pilot,
                    launch: (n) =>
                      onCreate({ ...selection, size: pilot ? n : size }),
                  })
                }
              >
                {step.playing
                  ? t("デモを開始", "开始演示", "Start demo")
                  : step.label}
              </button>
            ) : hydrated && valid ? (
              <Link
                className="button primary"
                href={keepDemoSeries(demoHref(selection, true), query)}
              >
                {action}
              </Link>
            ) : (
              <button type="button" className="button primary" disabled>
                {action}
              </button>
            )}
          </div>
        </fieldset>
      </section>
    </main>
  );
}
