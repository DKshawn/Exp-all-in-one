"use client";
import { useState, type ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { translator } from "@/lib/ui-language";
import { robotStageLabel, scheduleName } from "../components/labels";
import styles from "../components/room.module.css";
import { getScheduleCounts, extraRounds } from "./bank";
import { PaymentSheet } from "./payment-sheet";
import type { RobotView } from "./protocol";

export function RobotTeacher({
  v,
  command,
  busy,
  download,
}: {
  v: Extract<RobotView, { role: "teacher" }>;
  command: (op: "start" | "finish") => Promise<void>;
  busy: boolean;
  download: ReactNode;
}) {
  const t = translator(useExperimentLanguage());
  const [confirm, setConfirm] = useState(false);
  const openAdmission = v.phase === "waiting" && v.capacity === 0;
  const counts = getScheduleCounts(
    v.config.schedule,
    v.config.thresholdDesign,
    v.config.kp,
  );
  const yen3 = v.config.baseYenPerPoint * 3;

  const orderLabel = v.config.kp
    ? t("18系列", "18 序列", "18 sequences")
    : v.config.formatOrder === "balanced"
      ? v.config.thresholdDesign
        ? t("半数入替（8系列）", "对半平衡（8序列）", "50/50 (8 seq)")
        : t("半数入替（12系列）", "对半平衡（12序列）", "50/50 (12 seq)")
      : v.config.formatOrder === "T_first"
        ? t("線引き先行", "先划线后列表", "Line first")
        : t("リスト作成先行", "先列表后划线", "List first");

  const contextLabel =
    v.config.context === "neutral"
      ? t("中立語", "中性语境", "Neutral")
      : t("就職文脈", "求职语境", "Job context");

  return (
    <section className="panel matching-card">
      <h2>
        {v.config.kp
          ? "Kojima–Pathak"
          : t(
              "Kojima–Pathak・リスト処理実験",
              "Kojima–Pathak 与列表操作实验",
              "Kojima–Pathak & List-Effort",
            )}
      </h2>
      <div className={styles.marketInfoPills}>
        <span className={`${styles.infoPill} ${styles.infoPillAccent}`}>
          {v.config.regularityExtension
            ? v.config.regularityExtension === "regularity+akl"
              ? t("全52回（36＋16）", "共52轮（36＋16）", "52 rounds (36 + 16)")
              : t("全48回（36＋12）", "共48轮（36＋12）", "48 rounds (36 + 12)")
            : !v.config.kp &&
                (v.config.schedule === "full" || v.config.schedule === "short")
              ? t(
                  `${counts.totalRounds}ラウンド`,
                  `${counts.totalRounds}轮`,
                  `${counts.totalRounds} rounds`,
                )
              : scheduleName(v.config.schedule, t)}
        </span>
        {v.config.regularityExtension && (
          <span className={styles.infoPill}>
            {v.config.regularityExtension === "regularity+akl"
              ? t(
                  "KP＋AKL 4市場 × 4回",
                  "KP＋AKL 4 个市场 × 4 轮",
                  "KP + AKL · 4 markets × 4 rounds",
                )
              : t(
                  "KP追加 3市場 × 4回",
                  "KP 追加 3 个市场 × 4 轮",
                  "KP extension · 3 markets × 4 rounds",
                )}
          </span>
        )}
        <span className={styles.infoPill}>{contextLabel}</span>
        <span className={styles.infoPill}>{orderLabel}</span>
        <span className={styles.infoPill}>
          {v.config.regularityExtension
            ? t(
                "本番36回は1点＝8円",
                "前36轮每分8日元",
                "8 JPY/point for rounds 1–36",
              )
            : v.config.thresholdDesign
              ? t(
                  `1点＝${v.config.baseYenPerPoint}円`,
                  `1 分＝${v.config.baseYenPerPoint} 日元`,
                  `${v.config.baseYenPerPoint} JPY/point`,
                )
              : t(
                  `1倍=${v.config.baseYenPerPoint}円 / 3倍=${yen3}円`,
                  `1倍=${v.config.baseYenPerPoint}日元 / 3倍=${yen3}日元`,
                  `1x=${v.config.baseYenPerPoint} / 3x=${yen3} JPY`,
                )}
        </span>
        {v.config.softPromptSec && (
          <span className={styles.infoPill}>
            {t(
              `促し ${v.config.softPromptSec}秒`,
              `提示 ${v.config.softPromptSec}秒`,
              `Prompt ${v.config.softPromptSec}s`,
            )}
          </span>
        )}
      </div>

      <p role="status">
        {t("入室", "已入室", "Joined")} {v.joined}
        {!openAdmission && (
          <>
            {" "}
            / {v.capacity} · {t("完了", "已完成", "Finished")} {v.finished} /{" "}
            {v.capacity}
          </>
        )}
        {" · "}
        {v.config.regularityExtension
          ? v.config.regularityExtension === "regularity+akl"
            ? t(
                "基準点方式・全13市場",
                "分数线方式 · 共13个市场",
                "Score cutoff · 13 markets",
              )
            : t(
                "基準点方式・全12市場",
                "分数线方式 · 共12个市场",
                "Score cutoff · 12 markets",
              )
          : v.config.kp
            ? t(
                `基準点方式・9市場 × ${counts.perBlock}回`,
                `分数线方式 · 9 个市场 × ${counts.perBlock} 轮`,
                `Score cutoff · 9 markets × ${counts.perBlock} rounds`,
              )
            : v.config.thresholdDesign
              ? t(
                  `線引き ${counts.perBlock * 2}回・基準点 ${counts.perBlock * 2}回・リスト ${counts.lPeriodRounds}回`,
                  `划线 ${counts.perBlock * 2} 轮、分数线 ${counts.perBlock * 2} 轮、列表 ${counts.lPeriodRounds} 轮`,
                  `${counts.perBlock * 2} line, ${counts.perBlock * 2} score-cutoff and ${counts.lPeriodRounds} list rounds`,
                )
              : t(
                  `T=${counts.tPeriodRounds}回 / L+LS=${counts.lPeriodRounds}回`,
                  `T=${counts.tPeriodRounds}轮 / L+LS=${counts.lPeriodRounds}轮`,
                  `T=${counts.tPeriodRounds} / L+LS=${counts.lPeriodRounds}`,
                )}
      </p>

      {!v.config.kp && (
        <p className={styles.stageNote}>
          {t(
            "略語：T＝線引き方式 / L＝リスト作成方式（無作為順） / LS＝リスト作成方式（評価点降順） / S＝系列 / B＝問題セット",
            "缩写说明：T＝划线方式 / L＝列表编制方式（乱序） / LS＝列表编制方式（按评分降序） / S＝序列 / B＝题库",
            "Legend: T = Line format · L = List format (random) · LS = List format (sorted) · S = Sequence · B = Bank",
          )}
        </p>
      )}

      <div className="matching-actions">
        {v.phase === "waiting" && (
          <button
            type="button"
            className="button primary"
            disabled={
              busy ||
              v.joined === 0 ||
              (!openAdmission && v.joined !== v.capacity)
            }
            onClick={() => {
              const rounds =
                counts.totalRounds + extraRounds(v.config.regularityExtension);
              if (
                window.confirm(
                  t(
                    "入室 " +
                      v.joined +
                      "人・全" +
                      rounds +
                      "ラウンドで開始しますか？",
                    "已入室 " +
                      v.joined +
                      " 人，共 " +
                      rounds +
                      " 轮，确认开始？",
                    "Start " +
                      rounds +
                      " rounds with " +
                      v.joined +
                      " participants?",
                  ),
                )
              )
                void command("start");
            }}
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
        {download}
      </div>

      {v.progress.length > 0 && (
        <details open className={styles.teacherProgressDetails}>
          <summary className="button secondary small-button">
            {t("参加者の進捗", "参与者进度", "Participant progress")}
          </summary>
          <div className={styles.teacherGroups}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t("参加者", "参与者", "Participant")}</th>
                  <th scope="col">{t("系列", "序列", "Seq")}</th>
                  <th scope="col">{t("問題セット", "题库", "Bank")}</th>
                  {!v.config.kp && (
                    <th scope="col">{t("順", "顺序", "Order")}</th>
                  )}
                  <th scope="col">{t("段階", "阶段", "Stage")}</th>
                  <th scope="col">{t("進捗", "进度", "Done")}</th>
                  <th scope="col">{t("誤答", "错题", "Quiz err")}</th>
                  {!v.config.kp && (
                    <th scope="col">{t("順位誤", "排序错", "Rank err")}</th>
                  )}
                  <th scope="col">{t("報酬", "报酬", "Pay")}</th>
                </tr>
              </thead>
              <tbody>
                {v.progress.map((row) => (
                  <tr key={row.nickname}>
                    <td>{row.nickname}</td>
                    <td>{row.sequenceId ? `S${row.sequenceId}` : "-"}</td>
                    <td>{row.bankId ? `B${row.bankId}` : "-"}</td>
                    {!v.config.kp && (
                      <td>{row.formatOrder === "L_first" ? "L→T" : "T→L"}</td>
                    )}
                    <td>
                      {v.config.kp && row.stage.includes("quiz")
                        ? t("確認テスト", "理解测试", "Quiz")
                        : v.config.kp && row.stage.includes("practice")
                          ? t("練習", "练习", "Practice")
                          : robotStageLabel(row.stage, t)}
                    </td>
                    <td>
                      {row.completed} / {row.totalRounds}
                    </td>
                    <td>{row.quizErrorsTotal}</td>
                    {!v.config.kp && <td>{row.rankErrors}</td>}
                    <td>
                      {row.paidYen !== null
                        ? t(
                            `${row.paidYen.toLocaleString()}円`,
                            `${row.paidYen.toLocaleString()}日元`,
                            `${row.paidYen.toLocaleString()} JPY`,
                          )
                        : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {v.config.regularityExtension && (
        <p>
          {t(
            "金額は本番36回分のみです。追加分は結果CSVの paid_round_ext に該当する回の得点から別途計算してください。",
            "金额仅含原36轮。追加奖金请按结果 CSV 中 paid_round_ext 对应轮次的得分另算。",
            "Amounts cover the original 36 rounds only. Use the score for paid_round_ext in the results CSV to calculate the extra bonus separately.",
          )}
        </p>
      )}
      {v.config.kp &&
        !v.config.regularityExtension &&
        v.phase !== "waiting" &&
        v.progress.length > 0 && <PaymentSheet key={v.code} view={v} />}
      {confirm && (
        <ConfirmDialog
          title={t(
            "実験を終了しますか？",
            "结束实验？",
            "End this experiment?",
          )}
          message={t(
            "全員の進行を終了し、提出済みの回答を保存します。",
            "结束所有人的流程，保留已提交的数据。",
            "End all runs and keep submitted data.",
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
    </section>
  );
}
