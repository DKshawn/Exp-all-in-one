import { useDemoStep } from "@/components/series-step";
import { paymentRow } from "@/lib/series-payment-row";
import { useSeriesCode } from "@/components/series-room";
import { api, errorMessage } from "@/lib/client";
import type { CombinedPayments } from "@/lib/server/series-payments";
import { useEffect, useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { csv } from "@/experiments/double-auction/lib/csv";
import { matchingBonus, type RobotView } from "./protocol";
import styles from "../components/room.module.css";

type Teacher = Extract<RobotView, { role: "teacher" }>;

function amount(input: string) {
  return /^\d{1,8}$/.test(input) ? Number(input) : null;
}

export function PaymentSheet({ view }: { view: Teacher }) {
  const demo = useDemoStep();
  const code = useSeriesCode() ?? (demo?.pilotPayments ? "DEMO" : undefined);
  return code && view.config.paymentPlan === "osf-v1" ? (
    <CombinedSheet view={view} code={code} />
  ) : (
    <ManualSheet view={view} allowExtras={Boolean(code || demo)} />
  );
}
function ManualSheet({
  view,
  allowExtras,
}: {
  view: Teacher;
  allowExtras: boolean;
}) {
  const t = translator(useExperimentLanguage());
  const [open, setOpen] = useState(false);
  const [fee, setFee] = useState("");
  const [extras, setExtras] = useState("");
  const base = amount(fee);
  const ids = new Set(view.progress.map((p) => p.nickname));
  const other = new Map<string, number>();
  let invalid = ids.size !== view.progress.length;
  for (const line of allowExtras ? extras.split(/\r?\n/) : []) {
    if (!line.trim()) continue;
    const parts = line.trim().split(/[\t,]/);
    const id = parts[0].trim();
    const yen = amount(parts[1]?.trim() ?? "");
    if (parts.length !== 2 || !ids.has(id) || other.has(id) || yen === null) {
      invalid = true;
      break;
    }
    other.set(id, yen);
  }
  const missing = other.size > 0 && other.size !== ids.size;
  const { paymentPlan, baseYenPerPoint: rate } = view.config;
  const rows = view.progress.map((p) => {
    const bonus =
      p.paidPoints == null
        ? null
        : matchingBonus(p.paidPoints, rate, paymentPlan);
    const extra = other.get(p.nickname) ?? 0;
    const total =
      base === null || p.paidYen === null || invalid || missing
        ? null
        : base + p.paidYen + extra;
    return [
      view.code,
      p.nickname,
      paymentPlan ?? "legacy",
      p.paidRound,
      p.paidPoints,
      rate,
      bonus?.rawYen,
      bonus?.paymentUnits,
      p.paidYen,
      base,
      ...(allowExtras ? [extra] : []),
      total,
    ];
  });
  const ready = !invalid && !missing && base !== null;
  const complete = view.progress.every((p) => p.paidYen !== null);
  return (
    <details
      className={styles.teacherProgressDetails}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="button secondary small-button">
        {t("支払一覧", "统一发放清单", "Payment sheet")}
      </summary>
      {open && (
        <>
          <p>
            {t(
              "入力内容は保存されません。未完了者の合計は空欄です。",
              "输入仅用于本次导出。未完成者的合计留空。",
              "Inputs are temporary. Incomplete participants have a blank total.",
            )}
          </p>
          <label className="field">
            {t(
              "参加報酬（円／人）",
              "参与费（日元／人）",
              "Participation fee (JPY/person)",
            )}
            <input
              name="participationFee"
              inputMode="numeric"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
            />
          </label>
          {allowExtras && (
            <label className="field">
              {t(
                "他の報酬（任意）",
                "其他已结算报酬（可选）",
                "Other final payments (optional)",
              )}
              <textarea
                rows={3}
                name="otherPayments"
                value={extras}
                onChange={(e) => setExtras(e.target.value)}
                placeholder={t(
                  "参加者IDと金額（円）を2列で全員分貼り付け",
                  "粘贴全员两列数据，参与者ID和金额（日元）",
                  "Paste two columns for everyone, participant ID and JPY",
                )}
              />
            </label>
          )}
          {(invalid || missing) && (
            <p role="alert">
              {t(
                "全員のIDと整数の金額を重複なく入力してください。",
                "请核对全员 ID 和整数金额，每人一行，不得重复。",
                "Enter each listed ID once with a whole yen amount.",
              )}
            </p>
          )}
          <div className={styles.teacherGroups}>
            <table>
              <thead>
                <tr>
                  {[
                    t("参加者", "参与者", "Participant"),
                    "Matching",
                    t("参加報酬", "参与费", "Fee"),
                    ...(allowExtras ? [t("その他", "其他", "Other")] : []),
                    t("合計", "合计", "Total"),
                  ].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={String(row[1])}>
                    <td>{row[1]}</td>
                    <td>{row[8] ?? "—"}</td>
                    <td>{base ?? "—"}</td>
                    {allowExtras && (
                      <td>{invalid || missing ? "—" : row[10]}</td>
                    )}
                    <td>{row.at(-1) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="button secondary small-button"
            disabled={!ready}
            onClick={() => {
              const content = csv([
                [
                  "room",
                  "participant_id",
                  "payment_plan",
                  "paid_round",
                  "points",
                  "yen_per_point",
                  "raw_matching_yen",
                  "matching_units",
                  "matching_yen",
                  "participation_yen",
                  ...(allowExtras ? ["other_yen"] : []),
                  "total_yen",
                ],
                ...rows,
              ]);
              download(
                content,
                (complete ? "matching-payments-" : "matching-review-") +
                  view.code +
                  ".csv",
              );
            }}
          >
            {complete
              ? t("支払CSVを保存", "导出发放 CSV", "Download payment CSV")
              : t("確認用CSVを保存", "导出核对 CSV", "Download review CSV")}
          </button>
        </>
      )}
    </details>
  );
}

function download(content: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function CombinedSheet({ code, view }: { code: string; view: Teacher }) {
  const t = translator(useExperimentLanguage());
  const path = "/api/rooms/" + code + "/series?session=teacher&export=payments";
  const demo = useDemoStep();
  const [live, setReport] = useState<CombinedPayments>();
  function preview(minutes: number) {
    const rows = view.progress.map((seat, i) => {
      const p = demo?.pilotPayments?.[i] ?? null;
      return paymentRow(
        seat.nickname,
        minutes,
        p,
        seat.demoSummary ?? null,
        !p ? "review_pgg" : !seat.demoSummary ? "pending_matching" : "ready",
      );
    });
    const signature = JSON.stringify(rows);
    return {
      minutes,
      base: Math.round((minutes * 1280) / 60),
      rows,
      signature,
      saved: signature === demo?.savedDemo?.signature ? "demo" : null,
    };
  }
  const report = demo ? preview(demo.savedDemo?.minutes ?? 90) : live;
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || demo) return;
    const ctrl = new AbortController();
    api<{ report: CombinedPayments }>(path, undefined, ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) {
          setReport(result.report);
          setError("");
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorMessage(e));
      });
    return () => ctrl.abort();
  }, [path, view.finished, open, retry, demo]);
  if (report === null) return <ManualSheet view={view} allowExtras />;
  const minutes = Number(draft ?? report?.minutes);
  const valid =
    draft !== "" &&
    Number.isInteger(minutes) &&
    minutes >= 0 &&
    minutes <= 1440 &&
    minutes % 5 === 0;
  const base = valid ? Math.round((minutes * 1280) / 60) : null;
  const ready =
    !!report?.rows.length && report.rows.every((r) => r.status === "ready");
  const pending = report?.rows.filter((r) => r.status !== "ready").length;
  const saved = report?.saved && report.minutes === minutes;
  const statuses = {
    review_pgg: t("PGG要確認", "核对PGG", "Check PGG"),
    pending_matching: t("未完了", "未完成", "Incomplete"),
    unmatched: t("ID要確認", "核对ID", "Check ID"),
    ready: t("完了", "完成", "Complete"),
  };
  return (
    <details
      className={styles.teacherProgressDetails}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="button secondary small-button">
        {t("合同支払一覧", "统一发放清单", "Combined payments")}
      </summary>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            type="button"
            className="button secondary small-button"
            onClick={() => setRetry((x) => x + 1)}
          >
            {t("再読込", "重新读取", "Retry")}
          </button>
        </p>
      )}
      {!report && !error && (
        <p role="status">{t("読込中…", "读取中…", "Loading…")}</p>
      )}
      {report && (
        <>
          <div className={styles.inlineFields}>
            <label className="field">
              {t("参加時間（分）", "参加时间（分钟）", "Attendance (minutes)")}
              <input
                type="number"
                name="attendanceMinutes"
                min={0}
                max={1440}
                step={5}
                disabled={busy}
                value={draft ?? report.minutes}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            <div className="field">
              {t(
                "参加報酬（円／人）",
                "参与费（日元／人）",
                "Base fee (JPY/person)",
              )}
              <strong>{base ?? "—"}</strong>
            </div>
          </div>
          <div className={styles.teacherGroups}>
            <table>
              <thead>
                <tr>
                  {[
                    t("参加者ID", "参与者ID", "Participant ID"),
                    "PGG",
                    "Matching",
                    t("合計（円）", "合计（日元）", "Total (JPY)"),
                    t("状態", "状态", "Status"),
                  ].map((h) => (
                    <th scope="col" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.participant_id}>
                    <td>{r.participant_id}</td>
                    <td>{r.pgg_yen ?? "—"}</td>
                    <td>{r.matching_yen ?? "—"}</td>
                    <td>
                      {r.bonus_yen !== null && base !== null
                        ? r.bonus_yen + base
                        : "—"}
                    </td>
                    <td>{statuses[r.status as keyof typeof statuses]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p role="status">
            {!valid
              ? t(
                  "5分単位で入力してください。",
                  "请按5分钟为单位填写。",
                  "Use five-minute increments.",
                )
              : ready
                ? t("支払総額", "发放总额", "Grand total") +
                  " " +
                  report.rows
                    .reduce((n, r) => n + base! + r.bonus_yen!, 0)
                    .toLocaleString() +
                  " JPY"
                : t("未完了・要確認", "未完成或待核对", "Pending review") +
                  " " +
                  pending}
          </p>
          <div className="matching-actions">
            <button
              type="button"
              className="button primary small-button"
              disabled={!ready || !valid || busy || !!error || !!saved}
              onClick={async () => {
                if (demo) {
                  demo.saveDemo({
                    minutes,
                    signature: preview(minutes).signature,
                  });
                  setDraft(undefined);
                  return;
                }
                setBusy(true);
                try {
                  const result = await api<{ report: CombinedPayments }>(path, {
                    minutes,
                  });
                  setReport(result.report);
                  setDraft(undefined);
                  setError("");
                } catch (e) {
                  setError(errorMessage(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {saved
                ? t("保存済み", "已保存", "Saved")
                : t("支払一覧を保存", "保存发放清单", "Save payments")}
            </button>
            <button
              type="button"
              className="button secondary small-button"
              disabled={
                report.rows.length === 0 ||
                minutes !== report.minutes ||
                (ready && !saved) ||
                busy ||
                !!error
              }
              onClick={() => {
                const output = report.rows.map((r) => ({ series: code, ...r }));
                download(
                  csv([
                    Object.keys(output[0]),
                    ...output.map((r) => Object.values(r)),
                  ]),
                  (ready ? "series-payments-" : "series-review-") +
                    code +
                    ".csv",
                );
              }}
            >
              {ready
                ? t("支払CSVを保存", "导出发放 CSV", "Download payment CSV")
                : t("確認用CSVを保存", "导出核对 CSV", "Download review CSV")}
            </button>
          </div>
        </>
      )}
    </details>
  );
}
