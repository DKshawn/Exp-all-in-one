import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { formatName, marketTypeName } from "../components/labels";
import styles from "../components/room.module.css";
import type { ParticipantState } from "./protocol";

export function KojimaCompletion({
  demo,
  completed,
  total,
  summary,
}: {
  demo: boolean;
  completed: number;
  total: number;
  summary: ParticipantState["summary"];
}) {
  const lang = useExperimentLanguage();
  const t = translator(lang);
  return (
    <div className={styles.kojimaWorkspace}>
      <section className={`panel ${styles.completionHeader}`}>
        <div>
          <h2>
            {demo
              ? t("デモが終了しました", "演示已结束", "Demo finished")
              : t("実験が終了しました", "实验已结束", "Session finished")}
          </h2>
          <span>{t("終了", "结束", "End")}</span>
        </div>
        <ol aria-label={t("ラウンドの進行", "轮次进度", "Round progress")}>
          {Array.from({ length: total }, (_, i) => (
            <li key={i} data-complete={i < completed}>
              <span>{i + 1}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className={`panel ${styles.completionNotice}`} role="status">
        <p>
          {t(
            "実験にご参加いただき、ありがとうございました。",
            "感谢你参加本次实验。",
            "Thank you for participating in the experiment.",
          )}
        </p>
        <p>
          <strong>
            {t(
              "この画面のまま、担当教員の案内をお待ちください。",
              "请保持当前页面，等待主试老师进一步指示。",
              "Please keep this screen open and wait for the experimenter.",
            )}
          </strong>
        </p>
      </section>
      {summary && (
        <section className={`panel ${styles.payment}`}>
          <h2>{t("この実験の報酬", "本次实验报酬", "Experiment payment")}</h2>
          <dl>
            <div>
              <dt>{t("抽選されたラウンド", "抽中的轮次", "Selected round")}</dt>
              <dd>
                {t(
                  `第 ${summary.paidRound} ラウンド（第${summary.paidPeriod}期）`,
                  `第 ${summary.paidRound} 轮（第 ${summary.paidPeriod} 阶段）`,
                  `Round ${summary.paidRound} (Period ${summary.paidPeriod})`,
                )}
              </dd>
            </div>
            {summary.paidMarketType && (
              <div>
                <dt>{t("市場・方式", "市场与方式", "Market & format")}</dt>
                <dd>
                  {marketTypeName(summary.paidMarketType, t)}
                  {summary.paidFormat &&
                    ` · ${formatName(summary.paidFormat, t)}`}
                </dd>
              </div>
            )}
            <div>
              <dt>{t("そのラウンドの得点", "该轮得分", "Round score")}</dt>
              <dd>
                {summary.paidPoints} {t("点", "分", "pts")}
              </dd>
            </div>
            <div>
              <dt>{t("換算レート", "换算汇率", "Rate per point")}</dt>
              <dd>
                {t(
                  `1点 ${summary.yenPerPoint} 円`,
                  `1 分 ${summary.yenPerPoint} 日元`,
                  `${summary.yenPerPoint} JPY`,
                )}
              </dd>
            </div>
            <div>
              <dt>{t("合計", "合计", "Total")}</dt>
              <dd>
                {summary.paidYen.toLocaleString(lang)} {t("円", "日元", "JPY")}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}
