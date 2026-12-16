"use client";
import { useSeriesPreset, useSeriesStep } from "@/components/series-step";
import {
  EntryFieldSettings,
  readEntryFields,
} from "@/components/entry-field-settings";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useExperimentLanguage } from "@/components/experiment-language";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
import { translator } from "@/lib/ui-language";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import { VariantField, RobotFields } from "../robot/fields";
import type { MatchingVariant } from "../variant-labels";
import { DEFAULT_ROBOT_CONFIG, type RobotConfig } from "../robot/protocol";
import { SELECTION_TITLE } from "./labels";
import styles from "./room.module.css";

export function MatchingSetup({ ready }: { ready: boolean }) {
  const lang = useExperimentLanguage();
  const t = translator(lang);
  const series = useSeriesStep();
  const router = useRouter();
  const preset = useSeriesPreset("matching");
  const [variant, setVariant] = useState<MatchingVariant>(preset ?? "chen");
  const [config, setConfig] = useState<RobotConfig>({
    ...DEFAULT_ROBOT_CONFIG,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <section className={`panel ${styles.setup}`} lang={lang}>
      <h1>{t(...SELECTION_TITLE)}</h1>
      <form
        className="join-form"
        method="post"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          const data = new FormData(e.currentTarget);
          try {
            const options =
              variant === "robot"
                ? {
                    variant,
                    entryFields: readEntryFields(data),
                    title: data.get("title"),
                    password: data.get("password"),
                    schedule: config.schedule,
                    context: config.context,
                    formatOrder: config.formatOrder,
                    baseYenPerPoint: config.baseYenPerPoint,
                    softPromptSec: config.softPromptSec,
                    quizEnabled: config.quizEnabled,
                    practiceEnabled: config.practiceEnabled,
                    showPayment: config.showPayment,
                  }
                : {
                    entryFields: readEntryFields(data),
                    title: data.get("title"),
                    password: data.get("password"),
                    grouping: "attendance",
                  };
            if (series) {
              setBusy(false);
              return series.save(options);
            }
            const { code } = await api<{ code: string }>(
              "/api/matching/rooms",
              options,
            );
            router.push(teacherRoomHref(code));
          } catch (e) {
            setError(errorMessage(e));
            setBusy(false);
          }
        }}
      >
        <VariantField
          value={variant}
          change={(next) => {
            setVariant(next);
            series?.setPreset(next);
          }}
        />
        <label className="field">
          {t("ルーム名", "房间名", "Room name")}
          <input
            name="title"
            defaultValue={series?.name ?? "Matching"}
            maxLength={60}
            required
          />
        </label>
        {!series && (
          <>
            {" "}
            <label className="field">
              {t("再入室用パスワード", "教师重入密码", "Room password")}
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
              />
              <TeacherPasswordHelp language={lang} />
            </label>
            <EntryFieldSettings />{" "}
          </>
        )}
        {variant === "robot" && (
          <>
            <RobotFields config={config} change={setConfig} />
            <p className="field-help">
              {t(
                "各自が1社を担当し、10組の事前計算済み問題セットへ均等に割り付けられます。標準は28ラウンド（第1期・第2期）です。",
                "每人独立担任 1 家接收方，自动均匀分配至 不同序列与 10 组预计算市场题库。标准方案共 28 轮（第 1、2 阶段）。",
                "Each participant runs one receiver independently, balanced across sequences and 10 precomputed market banks (28 main rounds by default).",
              )}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        <button className="button primary" disabled={!ready || busy}>
          {series?.label ?? t("ルームを作成", "创建房间", "Create room")}
        </button>
      </form>
    </section>
  );
}
