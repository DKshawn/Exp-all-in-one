import type { ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { BACK_TO_SELECTION, VIEW_STUDENT_SCREEN } from "./labels";
import styles from "./room.module.css";

export function MatchingDemoControls({
  teacher,
  onSwitchView,
  onBack,
  children,
}: {
  teacher: boolean;
  onSwitchView: () => void;
  onBack: () => void;
  children?: ReactNode;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <section
      className={`demo-panel ${styles.debug}`}
      aria-label={t("デモ操作", "演示调试面板", "Demo controls")}
    >
      <div className="demo-controls">
        <div className="demo-options">
          {children}
          <button
            type="button"
            className="button secondary small-button"
            onClick={onSwitchView}
          >
            {teacher
              ? t(...VIEW_STUDENT_SCREEN)
              : t("教員画面を見る", "查看教师界面", "View teacher")}
          </button>
        </div>
        <div className="demo-actions">
          <button
            type="button"
            className="button secondary small-button"
            onClick={onBack}
          >
            {t(...BACK_TO_SELECTION)}
          </button>
        </div>
      </div>
    </section>
  );
}
