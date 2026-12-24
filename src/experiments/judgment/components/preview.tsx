"use client";
import { useEffect, useRef, useState } from "react";
import { teacherText, useTeacherLanguage } from "./teacher-language";
import { Header } from "@/components/shell";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import type { PreviewProtocol } from "../types";
import {
  StudentApp,
  type AppHandle,
  type PreviewProgress,
} from "./student-app";
export function JudgmentPreview({
  protocols,
  onClose,
  demo = false,
}: {
  protocols: PreviewProtocol[];
  onClose: () => void;
  demo?: boolean;
}) {
  const language = useTeacherLanguage();
  const t = (text: string) => teacherText(text, language);
  const [ending, setEnding] = useState(false);
  const [languageDisabled, setLanguageDisabled] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    handle = useRef<AppHandle | null>(null);
  const [progress, setProgress] = useState<PreviewProgress>({
    index: 0,
    total: 0,
    status: "active",
  });
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="judgment-preview"
      aria-label={t(demo ? "DEMOモード" : "学生画面のプレビュー")}
      lang={language === "zh" ? "zh-CN" : language}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <Header
        homeHref={demo ? "/judgment/demo" : "/teacher"}
        onHome={onClose}
        demoLabel={demo ? t("DEMOモード") : undefined}
        demoExitLabel={t("DEMOモードを終了")}
        demoExitHref={DEMO_TEACHER_HREFS.judgment}
        languageDisabled={languageDisabled}
      />
      <div className="judgment-preview-toolbar">
        {!demo && <strong>{t("プレビュー")}</strong>}
        <span>{t("回答は保存されません。制限時間は停止しています。")}</span>
        <div>
          <button
            className="button secondary"
            disabled={progress.index === 0}
            onClick={() => handle.current?.move(-1)}
          >
            {t("前のページ")}
          </button>
          <button
            className="button secondary"
            disabled={progress.index >= progress.total}
            onClick={() => handle.current?.move(1, true)}
          >
            {t("スキップ")}
          </button>
          {demo ? (
            <EndExperimentButton
              label={t("実験を終了")}
              onClick={() => setEnding(true)}
            />
          ) : (
            <button className="button primary" onClick={onClose}>
              {t("閉じる")}
            </button>
          )}
        </div>
      </div>
      <StudentApp
        protocols={protocols}
        handle={handle}
        onProgress={setProgress}
        onLanguageDisabled={setLanguageDisabled}
      />
      {ending && (
        <ConfirmDialog
          danger
          title={t("実験を終了")}
          message={
            t("未完了") +
            " " +
            (progress.status === "active" ? 1 : 0) +
            " · " +
            t("デモを終了して実験設定に戻ります。")
          }
          confirmLabel={t("終了する")}
          cancelLabel={t("戻る")}
          pendingLabel={t("処理中…")}
          onCancel={() => setEnding(false)}
          onConfirm={async () => onClose()}
        />
      )}
    </dialog>
  );
}
