"use client";
import { StudentNotice } from "./student-recovery";
import { Activity, useState, type ReactNode } from "react";
import {
  DemoStepContext,
  type DemoLaunch,
  type DemoPilotPayment,
} from "./series-step";
import { seriesLabel, type SeriesItem } from "@/lib/series-presets";
import { translator } from "@/lib/ui-language";
import { useExperimentLanguage } from "./experiment-language";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { Header } from "./shell";
import { ConfirmDialog } from "./confirm-dialog";
import styles from "./series.module.css";

export function DemoSequence({
  ids,
  panels,
}: {
  ids: SeriesItem[];
  panels: ReactNode[];
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [plans, setPlans] = useState<DemoLaunch[]>([]);
  const [index, setIndex] = useState(0);
  const [lastStarted, setLastStarted] = useState(-1);
  const [confirm, setConfirm] = useState(false);
  const [turnout, setTurnout] = useState("");
  const [savedDemo, saveDemo] = useState<{
    minutes: number;
    signature: string;
  }>();
  const [payments, setPayments] = useState<DemoPilotPayment[]>();
  const playing = lastStarted >= 0;
  const common = index === ids.length;
  const min = Math.max(1, ...plans.map((p) => p.min ?? 1));
  const max = Math.min(
    MAX_ROOM_PARTICIPANTS,
    ...plans.map((p) => p.max ?? MAX_ROOM_PARTICIPANTS),
  );
  const attendance = Number(turnout);
  const valid =
    attendance >= min && attendance <= max && Number.isInteger(attendance);
  function show(i: number) {
    setIndex(i);
    window.scrollTo(0, 0);
  }
  function launch(i: number) {
    setConfirm(false);
    plans[i].launch(attendance);
    setLastStarted(i);
    show(i);
  }
  const next = t("次の実験へ", "进入下一个实验", "Next experiment");
  const shared = t("共通設定", "共用设置", "Shared settings");
  const bar = (
    <nav
      className="series-bar"
      aria-label={t("実施順", "实验顺序", "Experiment order")}
    >
      <strong>
        {playing
          ? t("デモ", "演示", "Demo")
          : t("実験の組み合わせ", "组合实验", "Experiment series")}{" "}
        {common ? shared : index + 1 + " / " + ids.length}
      </strong>
      <div className="series-bar-group">
        {!playing && index > 0 && (
          <button
            type="button"
            className="button secondary small-button"
            onClick={() => show(index - 1)}
          >
            {t("前の設定", "上一步", "Previous")}
          </button>
        )}
        {playing && index > 0 && (
          <button
            type="button"
            className="button secondary small-button"
            onClick={() => show(index - 1)}
          >
            {t("前のデモ", "上一个演示", "Previous demo")}
          </button>
        )}
        {playing &&
          (index === ids.length - 1 ? (
            <a className="button secondary small-button" href="/demo/select">
              {t("実験選択へ", "返回实验选择", "Choose a demo")}
            </a>
          ) : (
            <button
              type="button"
              className="button primary small-button"
              onClick={() =>
                index < lastStarted ? show(index + 1) : setConfirm(true)
              }
            >
              {next}
            </button>
          ))}
      </div>
    </nav>
  );
  return (
    <>
      <StudentNotice name="seriesDemo" state={{ position: index }} />
      {panels.map(
        (panel, i) =>
          i <= plans.length && (
            <Activity key={i} mode={i === index ? "visible" : "hidden"}>
              <DemoStepContext.Provider
                value={{
                  item: ids[i],
                  index: i,
                  playing,
                  bar,
                  attendance,
                  label:
                    i === ids.length - 1
                      ? t("共通設定へ", "前往共用设置", "Set up entry")
                      : t(
                          "次の実験を設定",
                          "设置下一个实验",
                          "Set up next experiment",
                        ),
                  prepare(plan) {
                    if (playing) {
                      plan.launch(attendance);
                      return;
                    }
                    const updated = [
                      ...plans.slice(0, i),
                      plan,
                      ...plans.slice(i + 1),
                    ];
                    setPlans(updated);
                    if (plan.count !== undefined || !turnout)
                      setTurnout(
                        String(
                          plan.count ??
                            Math.max(1, ...updated.map((p) => p.min ?? 1)),
                        ),
                      );
                    else if ((plan.min ?? 1) > attendance)
                      setTurnout(String(plan.min));
                    show(i + 1);
                  },
                  deferPayment:
                    ids.length === 2 &&
                    i === 0 &&
                    !!plans[0]?.pilot &&
                    !!plans[1]?.osf,
                  onPilotDone: setPayments,
                  savedDemo,
                  saveDemo,
                  pilotPayments:
                    ids.length === 2 && i === 1 && plans[0]?.pilot
                      ? (payments ?? [])
                      : undefined,
                }}
              >
                {panel}
              </DemoStepContext.Provider>
            </Activity>
          ),
      )}
      {common && (
        <>
          <Header demoLabel={t("DEMOモード", "演示模式", "Demo mode")} />
          <main className="narrow-main teacher-setup-main">
            {bar}
            <form
              className={styles.common}
              onSubmit={(e) => {
                e.preventDefault();
                if (valid) launch(0);
              }}
            >
              <h2>{shared}</h2>
              <ol className={styles.steps}>
                {ids.map((id, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className="button secondary small-button"
                      onClick={() => show(i)}
                    >
                      {i + 1}. {seriesLabel(plans[i]?.item ?? id, lang)}
                    </button>
                  </li>
                ))}
              </ol>
              {plans.some((p) => p.max || p.min) && (
                <label className="field">
                  {t("デモ入室人数", "模拟到场人数", "Demo attendance")}
                  <input
                    name="demoAttendance"
                    type="number"
                    min={min}
                    max={max}
                    value={turnout}
                    onChange={(e) => setTurnout(e.target.value)}
                    required
                  />
                </label>
              )}
              {!valid && (
                <p role="alert">
                  {t(
                    "参加人数を確認してください。",
                    "请检查参加人数。",
                    "Check the participant count.",
                  )}{" "}
                  ({min}–{max})
                </p>
              )}
              <button
                type="submit"
                disabled={!valid}
                className="button primary"
              >
                {t("一括作成", "创建组合", "Create series")}
              </button>
            </form>
          </main>
        </>
      )}
      {confirm && (
        <ConfirmDialog
          title={next}
          message={
            t(
              "現在のデモを残したまま次へ進みます。前のデモに戻れます。",
              "保留当前演示并进入下一项，之后可返回。",
              "Keep this demo and start the next one? You can return.",
            ) +
            " " +
            seriesLabel(plans[index + 1]?.item ?? ids[index + 1], lang)
          }
          confirmLabel={next}
          cancelLabel={t("戻る", "取消", "Cancel")}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => launch(index + 1)}
        />
      )}
    </>
  );
}
