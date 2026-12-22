import { useEffect, useState } from "react";
import { useSeriesCode } from "@/components/series-room";
import type { StudentReceipt } from "@/lib/series-payment-row";
import { api } from "@/lib/client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { formatName, marketTypeName } from "../components/labels";
import styles from "../components/room.module.css";
import type { ParticipantState } from "./protocol";

function useReceipt(code?: string) {
  const [result, setResult] = useState<StudentReceipt | null>();
  useEffect(() => {
    if (!code) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { receipt } = await api<{ receipt: StudentReceipt | null }>(
          "/api/rooms/" + code + "/series?session=student&receipt=1",
          undefined,
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;
        setResult(receipt);
        if (!receipt || receipt.state === "hidden") return;
      } catch {
        if (ctrl.signal.aborted) return;
      }
      timer = setTimeout(refresh, 5000);
    }
    void refresh();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [code]);
  return result;
}
export function KojimaCompletion({
  demoReceipt,
  osf,
  demo,
  completed,
  total,
  summary,
}: {
  demoReceipt?: StudentReceipt;
  osf?: boolean;
  demo: boolean;
  completed: number;
  total: number;
  summary: ParticipantState["summary"];
}) {
  const lang = useExperimentLanguage();
  const t = translator(lang);
  const code = useSeriesCode();
  const live = useReceipt(osf ? code : undefined);
  const bill =
    demoReceipt ??
    (osf && code
      ? live === undefined
        ? { state: "waiting" as const }
        : live
      : null);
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
      {bill?.state === "ready" && (
        <section
          className={`panel ${styles.payment}`}
          data-testid="series-receipt"
          aria-live="polite"
        >
          <h2>
            {bill.confirmed
              ? t("報酬の合計", "报酬合计", "Total payment")
              : t("報酬の見込み", "预计报酬", "Estimated payment")}
          </h2>
          <dl>
            {[
              [t("PGG成果報酬", "PGG 奖金", "PGG bonus"), bill.pgg],
              [
                t("Matching成果報酬", "Matching 奖金", "Matching bonus"),
                bill.matching,
              ],
              [
                t(
                  `参加報酬（${bill.minutes}分）`,
                  `基础参与费（${bill.minutes}分钟）`,
                  `Base fee (${bill.minutes} min)`,
                ),
                bill.base,
              ],
              [t("合計", "合计", "Total"), bill.total],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value?.toLocaleString(lang)} {t("円", "日元", "JPY")}
                </dd>
              </div>
            ))}
          </dl>
          {!bill.confirmed && (
            <p>
              {t(
                "教員が支払一覧を保存すると金額が確定します。",
                "教师保存发放清单后金额将自动确认。",
                "Amounts are confirmed when the instructor saves the payment sheet.",
              )}
            </p>
          )}
        </section>
      )}
      {bill?.state === "waiting" && (
        <p role="status">
          {t(
            "全員の実験終了後に報酬を表示します。",
            "全员结束后将显示报酬。",
            "Payments will appear when everyone has finished.",
          )}
        </p>
      )}
      {bill?.state === "review" && (
        <p role="status">
          {t(
            "報酬を確認中です。担当教員にお声がけください。",
            "报酬待核对，请联系教师。",
            "Payment needs review. Please contact your instructor.",
          )}
        </p>
      )}
      {summary?.extensionDraw && !bill && (
        <section className={`panel ${styles.payment}`}>
          <h2>{t("成果報酬の抽選結果", "报酬抽签结果", "Bonus draws")}</h2>
          <dl>
            {[
              [
                t("本番", "原实验", "Core"),
                summary.paidRound,
                summary.paidPoints,
              ],
              [
                t("追加実験", "追加实验", "Extension"),
                summary.extensionDraw.round,
                summary.extensionDraw.points,
              ],
            ].map(([label, round, points]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {t(
                    `第${round}ラウンド · ${points}点`,
                    `第 ${round} 轮 · ${points} 分`,
                    `Round ${round} · ${points} pts`,
                  )}
                </dd>
              </div>
            ))}
            <div>
              <dt>
                {t(
                  "本番36回分の成果報酬",
                  "原36轮奖金",
                  "Core bonus (36 rounds)",
                )}
              </dt>
              <dd>
                {summary.paidYen.toLocaleString(lang)} {t("円", "日元", "JPY")}
              </dd>
            </div>
          </dl>
          <p>
            {t(
              "追加実験の報酬は別途計算します。",
              "追加实验报酬另行计算。",
              "The extension bonus is calculated separately.",
            )}
          </p>
        </section>
      )}
      {summary && !summary.extensionDraw && !bill && (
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
            {summary.paymentUnits != null && (
              <div>
                <dt>{t("切り上げ前", "取整前", "Before rounding")}</dt>
                <dd>
                  {summary.rawYen} {t("円", "日元", "JPY")} ·{" "}
                  {summary.paymentUnits} {t("単位", "单位", "units")}
                </dd>
              </div>
            )}
            <div>
              <dt>
                {t("マッチング成果報酬", "Matching 奖金", "Matching bonus")}
              </dt>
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
