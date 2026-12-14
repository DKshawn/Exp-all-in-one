import { isParticipantNo } from "@/lib/entry-fields";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import type { AttendanceEntry, Phase } from "../model";
import { ORDERS, type Study } from "../study";
import { fillLabel } from "./study-labels";
import styles from "./room.module.css";

export function AttendanceTable({
  entries,
  study,
  phase,
}: {
  entries: AttendanceEntry[];
  study: Study;
  phase: Phase;
}) {
  const t = translator(useExperimentLanguage());
  const title = t("出席表", "出席表", "Attendance");
  const methods = ORDERS[study.order];
  return (
    <aside className="panel matching-card" aria-label={title}>
      <div className={styles.attendanceHeading}>
        <h2>{title}</h2>
        <span>
          {t("入室済み", "已入室", "Joined")} {entries.length}
        </span>
      </div>
      {entries.length > 0 && (
        <div
          className={styles.dashboardScroll}
          role="region"
          aria-label={title}
          tabIndex={0}
        >
          <table aria-label={title}>
            <thead>
              <tr>
                <th scope="col">
                  {isParticipantNo(entries[0]?.nickname)
                    ? t("参加番号", "参与编号", "Participant no.")
                    : t("学籍番号", "学号", "Student ID")}
                </th>
                {methods.map((method, i) => (
                  <th key={method} scope="col">
                    {t(`第${i + 1}回`, `第 ${i + 1} 轮`, `Round ${i + 1}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.admissionOrder}>
                  <th scope="row">{entry.nickname?.trim() || "—"}</th>
                  {methods.map((method, i) => (
                    <td key={method}>
                      {entry.autoFilled?.[method] ? (
                        <strong className={styles.autoFilled}>
                          {fillLabel(entry.autoFilled[method], t)}
                        </strong>
                      ) : entry.submitted.includes(method) ? (
                        <strong className={styles.submitted}>
                          {t("提出済み", "已提交", "Submitted")}
                        </strong>
                      ) : phase === "waiting" || i + 1 > study.round ? (
                        t("未開始", "未开始", "Not started")
                      ) : (
                        t("未提出", "未提交", "Not submitted")
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </aside>
  );
}
