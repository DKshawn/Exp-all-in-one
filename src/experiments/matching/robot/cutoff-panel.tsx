"use client";
import { useId, useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { SCORE_CUTOFFS } from "./market";
import styles from "../components/room.module.css";

export function CutoffPanel({
  histogram,
  busy,
  onChoose,
  onSubmit,
}: {
  histogram: readonly number[];
  busy: boolean;
  onChoose: (cutoff: number) => void;
  onSubmit: (cutoff: number) => void;
}) {
  const t = translator(useExperimentLanguage());
  const [cutoff, setCutoff] = useState<number | null>(null);
  const id = useId();
  const bands = SCORE_CUTOFFS.map((low, i) => {
    const first = Math.max(1, low);
    const last = (SCORE_CUTOFFS[i + 1] ?? 101) - 1;
    const count = histogram
      .slice(first - 1, last)
      .reduce((sum, n) => sum + n, 0);
    return { low, first, last, count };
  }).reverse();
  const largest = Math.max(1, ...bands.map((b) => b.count));
  return (
    <div className={styles.ruleBody}>
      <h2>
        {t(
          "応募者2000人の評価点の分布",
          "2000 名申请者的评分分布",
          "Scores of all 2,000 applicants",
        )}
      </h2>
      <p>
        {t(
          "基準点を選んでください。それ以上の応募者を評価点の高い順に受け入れ、それより低い応募者を断ります。",
          "请选择分数线。达到分数线的申请者按评分从高到低排列，低于分数线的人将被拒绝。",
          "Choose a cutoff. Rank applicants at or above it by score and decline those below it.",
        )}
      </p>
      <table className={styles.cutoffTable}>
        <thead>
          <tr>
            <th scope="col">{t("評価点", "评分", "Score")}</th>
            <th scope="col">{t("人数", "人数", "Applicants")}</th>
            <th scope="col">{t("基準点", "分数线", "Cutoff")}</th>
          </tr>
        </thead>
        <tbody>
          {bands.map(({ low, first, last, count }) => (
            <tr key={low}>
              <th scope="row">
                {first}–{last}
              </th>
              <td>
                <span className={styles.histogramCount}>
                  <span aria-hidden="true">
                    <i style={{ width: `${(100 * count) / largest}%` }} />
                  </span>
                  {count}
                </span>
              </td>
              <td>
                <label>
                  <input
                    type="radio"
                    name={id}
                    value={low}
                    checked={low === cutoff}
                    disabled={busy}
                    onChange={() => {
                      setCutoff(low);
                      onChoose(low);
                    }}
                  />
                  {t(`${low}点`, `${low} 分`, `${low} pts`)}
                </label>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="matching-actions">
        <button
          type="button"
          className="button primary"
          disabled={busy || cutoff === null}
          onClick={() => {
            if (cutoff !== null) onSubmit(cutoff);
          }}
        >
          {t("この内容で確定する", "确认提交", "Confirm decision")}
        </button>
      </div>
    </div>
  );
}
