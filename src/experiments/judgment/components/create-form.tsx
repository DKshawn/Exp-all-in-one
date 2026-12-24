"use client";
import { useFormReady } from "@/components/use-form-ready";
import { useSeriesPreset, useSeriesStep } from "@/components/series-step";
import {
  EntryFieldSettings,
  readEntryFields,
} from "@/components/entry-field-settings";
import { useTeacherLanguage, teacherText } from "./teacher-language";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { ServerStatus } from "@/lib/server/config";
import { api, errorMessage } from "@/lib/client";
import type { Settings, Study } from "../types";
import { SettingsFields } from "./settings-fields";
import { JUDGMENT_NAME } from "../constants";
export function JudgmentCreateForm({
  status,
  studies,
}: {
  status: ServerStatus;
  studies: Study[];
}) {
  const language = useTeacherLanguage();
  const t = (text: string, values: Record<string, string | number> = {}) =>
    teacherText(text, language, values);
  const hydrated = useFormReady();
  const series = useSeriesStep();
  const router = useRouter();
  const preset = useSeriesPreset("judgment");
  const [settings, setSettings] = useState<Settings>({
    studyIds: preset ? [preset] : [],
    randomizeExperiments: false,
    randomizeChoices: false,
  });
  const [titleDraft, setTitle] = useState<string>(),
    [password, setPassword] = useState("");
  const title = titleDraft ?? series?.name ?? JUDGMENT_NAME;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const options = {
        entryFields: readEntryFields(new FormData(event.currentTarget)),
        title,
        password,
        settings,
      };
      if (series) {
        setBusy(false);
        return series.save(options);
      }
      const result = await api<{ code: string }>(
        "/api/judgment/rooms",
        options,
      );
      router.push(`/room/${result.code}?entry=teacher`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <>
      <form
        inert={!hydrated}
        className="judgment-create"
        onSubmit={create}
        lang={language === "zh" ? "zh-CN" : language}
      >
        <div className="judgment-section-heading">
          <h1>{JUDGMENT_NAME}</h1>
        </div>
        <SettingsFields
          settings={settings}
          studies={studies}
          onChange={(next) => {
            setSettings(next);
            series?.setPreset(
              next.studyIds.length === 1 ? next.studyIds[0] : undefined,
            );
          }}
          disabled={busy}
          language={language}
        >
          <div className="judgment-room-fields">
            <label className="field">
              {t("実験名")}
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={60}
                required
              />
            </label>
            {!series && (
              <>
                {" "}
                <label className="field">
                  {t("教員パスワード")}
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("8文字以上で設定")}
                    minLength={8}
                    maxLength={128}
                    required
                    autoComplete="new-password"
                  />
                  <span className="field-help">
                    {t("再入室に使います。学生には共有しないでください。")}
                  </span>
                </label>{" "}
              </>
            )}
          </div>
          {!series && <EntryFieldSettings judgment />}
          {!status.ready && (
            <p className="error-message" role="alert">
              {t("管理者が接続設定を完了してから作成してください。")}
            </p>
          )}
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          <button
            className="button primary"
            disabled={
              !hydrated || busy || !status.ready || !settings.studyIds.length
            }
          >
            {series?.label ?? t(busy ? "処理中…" : "ルームを作成")}
          </button>
        </SettingsFields>
      </form>
    </>
  );
}
