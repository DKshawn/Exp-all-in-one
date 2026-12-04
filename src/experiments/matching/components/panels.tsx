"use client";
import { useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { StudentWaitingCard } from "@/components/student-waiting-card";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { translator } from "@/lib/ui-language";
import {
  COMPANIES,
  MECHANISMS,
  PRIORITY,
  isRanking,
  type Ranking,
  type Company,
} from "../engine";
import type { ApplicantView, TeacherView, Market } from "../model";
import { mechanismName, rule } from "./labels";

export function ApplicantPanel({
  v,
  busy,
  submit,
}: {
  v: ApplicantView;
  busy: boolean;
  submit: (report: Ranking) => void;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [draft, setDraft] = useState<Company[]>([]);
  if (v.phase === "waiting")
    return (
      <StudentWaitingCard>
        <h2>{t("開始待ち", "等待开始", "Waiting for the start")}</h2>
        <p>
          {t("入室済み", "已入室", "Joined")} {v.joined} / {v.capacity}
        </p>
      </StudentWaitingCard>
    );
  const rank = v.report ?? draft;
  return (
    <>
      <section className="panel matching-card">
        <h2>
          {t(
            `応募者 ${v.applicant}`,
            `应聘者 ${v.applicant}`,
            `Applicant ${v.applicant}`,
          )}
        </h2>
        <p>
          {t(
            "各企業は1人を採用します。得点は実際の採用先で決まります。優先順位は左から高い順です。",
            "每家公司录用一人。你的得分取决于最终录用你的公司。公司优先顺序从左至右递减。",
            "Each company hires one person. Your points depend on who hires you. Priorities run from highest to lowest.",
          )}
        </p>
        <table>
          <thead>
            <tr>
              <th>{t("企業", "公司", "Company")}</th>
              <th>{t("自分の得点", "你的得分", "Your points")}</th>
              <th>{t("企業の優先順位", "公司优先顺序", "Company priority")}</th>
            </tr>
          </thead>
          <tbody>
            {COMPANIES.map((c) => (
              <tr key={c}>
                <th scope="row">{c}</th>
                <td>{30 - 10 * v.truth.indexOf(c)}</td>
                <td>{PRIORITY[c].join(" › ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>{mechanismName(v.mechanism, lang)}</h3>
        <p>{rule(v.mechanism, lang)}</p>
      </section>
      <section className="panel matching-card">
        <h2>{t("志望順位", "申报排序", "Your ranking")}</h2>
        {v.phase === "running" && !v.report ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isRanking(draft)) submit(draft);
            }}
          >
            <p>
              {t(
                "第1志望から順に3社を選び、提出してください。提出は1回です。",
                "从第一志愿开始，依次选择三家公司。确认后只能提交一次。",
                "Choose all three companies, starting with your first choice. You can submit once.",
              )}
            </p>
            <div className="matching-actions">
              {COMPANIES.map((c) => (
                <button
                  className="button secondary"
                  type="button"
                  key={c}
                  disabled={busy || draft.includes(c)}
                  onClick={() => setDraft([...draft, c])}
                >
                  {t(`企業 ${c}`, `公司 ${c}`, `Company ${c}`)}
                </button>
              ))}
            </div>
            <p className="matching-order" aria-live="polite">
              {[0, 1, 2].map((i) => rank[i] ?? "＿").join(" › ")}
            </p>
            <div className="matching-actions">
              <button
                className="button secondary"
                type="button"
                disabled={busy || !draft.length}
                onClick={() => setDraft([])}
              >
                {t("選び直す", "重新选择", "Clear choices")}
              </button>
              <button
                className="button primary"
                disabled={busy || !isRanking(draft)}
              >
                {t("順位を提出", "提交排序", "Submit ranking")}
              </button>
            </div>
          </form>
        ) : (
          <>
            {v.report && (
              <p className="matching-order">{v.report.join(" › ")}</p>
            )}
            {v.result ? (
              <>
                <h3>
                  {t(
                    `採用先 ${v.result.company} · ${v.result.points}点`,
                    `获公司 ${v.result.company} 录用 · ${v.result.points} 分`,
                    `Hired by ${v.result.company} · ${v.result.points} points`,
                  )}
                </h3>
                <p>
                  {t(
                    `他の2人の申告を固定すると、自分が正直に申告した場合は${v.result.truthfulPoints}点、全6通りの最高は${v.result.bestPoints}点です。`,
                    `固定另外两人的申报，你如实申报可得 ${v.result.truthfulPoints} 分，六种申报中的最高得分为 ${v.result.bestPoints} 分。`,
                    `With the other two reports fixed, your truthful ranking earns ${v.result.truthfulPoints} points. The best of your six rankings earns ${v.result.bestPoints}.`,
                  )}
                </p>
              </>
            ) : (
              <p role="status">
                {v.phase === "finished"
                  ? t(
                      "市場が成立する前に終了しました。",
                      "实验已结束，本市场未完成匹配。",
                      "The session ended before this market cleared.",
                    )
                  : t(
                      "提出済みです。同じ市場の他の応募者を待っています。",
                      "已提交，正在等待同一市场的其他应聘者。",
                      "Submitted. Waiting for the other applicants in your market.",
                    )}
              </p>
            )}
          </>
        )}
      </section>
    </>
  );
}

export function MarketPanel({ market: m }: { market: Market }) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    r = m.result;
  return (
    <section className="panel matching-card">
      <h2>{t(`市場 ${m.market}`, `市场 ${m.market}`, `Market ${m.market}`)}</h2>
      <h3>{mechanismName(m.mechanism, lang)}</h3>
      {!r ? (
        <p>
          {t("提出済み", "已提交", "Submitted")} {m.submitted} / 3
        </p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                {[
                  t("応募者", "应聘者", "Applicant"),
                  t("申告", "申报", "Report"),
                  t("採用先", "录用", "Hire"),
                  t("得点", "得分", "Points"),
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.rows.map((row) => (
                <tr key={row.applicant}>
                  <th scope="row">{row.applicant}</th>
                  <td>{row.report.join(" › ")}</td>
                  <td>{row.company}</td>
                  <td>{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="matching-stats">
            {[
              [
                t("正直な申告", "如实申报", "Truthful reports"),
                r.rows.filter((row) => row.truthful).length + " / 3",
              ],
              [t("合計得点", "总得分", "Total points"), r.total],
              [
                t("ブロッキングペア", "阻挡对", "Blocking pairs"),
                r.blocking.length +
                  (r.blocking.length
                    ? " (" +
                      r.blocking
                        .map((b) => b.applicant + "–" + b.company)
                        .join(", ") +
                      ")"
                    : ""),
              ],
              [
                t("パレート効率的", "帕累托有效", "Pareto efficient"),
                r.efficient ? t("はい", "是", "Yes") : t("いいえ", "否", "No"),
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
function Comparisons({ markets }: { markets: Market[] }) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const completed = markets.flatMap((m) =>
    m.result ? [{ mechanism: m.mechanism, result: m.result }] : [],
  );
  if (completed.length < 2) return null;
  return (
    <section className="panel matching-card">
      <h2>{t("方式別の結果", "按机制比较", "Mechanism comparison")}</h2>
      <p>
        {t(
          "成立した市場のみ。得点は応募者1人あたりの平均です。",
          "仅统计已结算市场。均分按应聘者计算。",
          "Cleared markets only. Mean points are per applicant.",
        )}
      </p>
      <table>
        <thead>
          <tr>
            {[
              t("方式", "机制", "Rule"),
              t("市場", "市场", "Markets"),
              t("正直申告", "如实率", "Truthful"),
              t("平均点", "均分", "Mean"),
              t("安定", "稳定", "Stable"),
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MECHANISMS.map((m) => {
            const sample = completed.filter((g) => g.mechanism === m);
            if (!sample.length) return null;
            const rows = sample.flatMap((g) => g.result.rows);
            return (
              <tr key={m}>
                <th scope="row">
                  {m === "boston" ? "Boston" : m.toUpperCase()}
                </th>
                <td>{sample.length}</td>
                <td>
                  {Math.round(
                    (100 * rows.filter((r) => r.truthful).length) / rows.length,
                  )}
                  %
                </td>
                <td>
                  {(
                    sample.reduce((n, g) => n + g.result.total, 0) / rows.length
                  ).toFixed(1)}
                </td>
                <td>
                  {sample.filter((g) => !g.result.blocking.length).length}/
                  {sample.length}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
export function TeacherPanel({
  v,
  busy,
  command,
  download,
}: {
  v: TeacherView;
  busy: boolean;
  command: (action: "start" | "finish") => Promise<void>;
  download?: React.ReactNode;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    [confirm, setConfirm] = useState(false);
  return (
    <>
      <section className="panel matching-card">
        <h2>{t("進行状況", "实验进度", "Session progress")}</h2>
        <p>
          {t("入室済み", "已入室", "Joined")} {v.joined} / {v.capacity} ·{" "}
          {t("成立した市場", "已结算市场", "Cleared markets")}{" "}
          {v.markets.filter((m) => m.result).length} / {v.markets.length}
        </p>
        <div className="matching-actions">
          {v.phase === "waiting" && (
            <button
              className="button primary"
              disabled={busy || v.joined !== v.capacity}
              onClick={() => void command("start")}
            >
              {t("実験を開始", "开始实验", "Start experiment")}
            </button>
          )}
          {v.phase === "running" && (
            <EndExperimentButton
              label={t("実験を終了", "结束实验", "End experiment")}
              disabled={busy}
              onClick={() => setConfirm(true)}
            />
          )}
          {v.phase === "finished" && (
            <strong>{t("実験終了", "实验已结束", "Session finished")}</strong>
          )}
          {download}
        </div>
      </section>
      <Comparisons markets={v.markets} />
      {v.markets.map((m) => (
        <MarketPanel key={m.market} market={m} />
      ))}
      {confirm && (
        <ConfirmDialog
          title={t(
            "実験を終了しますか？",
            "结束实验？",
            "End this experiment?",
          )}
          message={t(
            "未成立の市場は採用先を決めずに終了します。提出済みの順位は保存されます。",
            "未完成的市场将停止匹配，已提交的排序会保留。",
            "Incomplete markets will close without hires. Submitted rankings will be kept.",
          )}
          danger
          confirmLabel={t("終了する", "确认结束", "End experiment")}
          cancelLabel={t("戻る", "返回", "Back")}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            await command("finish");
            setConfirm(false);
          }}
        />
      )}
    </>
  );
}
