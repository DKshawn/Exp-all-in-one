"use client";
import { useState, type ReactNode, type FormEvent } from "react";
import { useExperimentLanguage } from "./experiment-language";
import { EntryFieldSettings, readEntryFields } from "./entry-field-settings";
import { SeriesStepContext } from "./series-step";
import { api, errorMessage } from "@/lib/client";
import {
  experimentOf,
  seriesItem,
  seriesLabel,
  type SeriesItem,
} from "@/lib/series-presets";
import type { SeriesChoice } from "@/lib/experiment-series";
import { teacherRoomHref } from "@/lib/room-navigation";
import { translator } from "@/lib/ui-language";
import styles from "./series.module.css";

export function SeriesSetup({
  ids,
  panels,
}: {
  ids: SeriesItem[];
  panels: ReactNode[];
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [items, setItems] = useState(ids);
  const judgment = ids.some((id) => experimentOf(id) === "judgment");
  const [step, setStep] = useState(0);
  const [choices, setChoices] = useState<SeriesChoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState("");
  const last = ids.length;
  const common = t("共通設定", "共用设置", "Shared settings");
  function show(i: number) {
    setError("");
    setStep(i);
    window.scrollTo(0, 0);
  }
  function save(input: Record<string, unknown>) {
    const options = { ...input };
    delete options.password;
    delete options.entryFields;
    setChoices([
      ...choices.slice(0, step),
      { experiment: experimentOf(ids[step]), options },
      ...choices.slice(step + 1),
    ]);
    show(step + 1);
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || choices.length !== last) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const key =
      requestId ||
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
    setRequestId(key);
    try {
      const result = await api<{ code: string }>("/api/rooms/series", {
        password: data.get("password"),
        entryFields: readEntryFields(data),
        steps: choices,
        requestId: key,
      });
      window.location.assign(teacherRoomHref(result.code));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <>
      <section className={`${styles.plan} ${styles.wizard}`}>
        <div className={styles.split}>
          <h2>
            {t("実験の組み合わせ", "组合实验", "Experiment series")}
            {step !== last && " · " + (step + 1) + " / " + last}
          </h2>
          {step > 0 && (
            <button
              type="button"
              className="button secondary small-button"
              disabled={busy}
              onClick={() => show(step - 1)}
            >
              {t("前の設定", "上一步", "Previous")}
            </button>
          )}
        </div>
        <ol className={styles.steps}>
          {[...items, null].map((id, i) => (
            <li key={i}>
              <button
                type="button"
                aria-current={i === step ? "step" : undefined}
                className={
                  "button small-button " +
                  (i === step ? "primary" : "secondary")
                }
                disabled={busy || i > step}
                onClick={() => show(i)}
              >
                {id ? i + 1 + ". " + seriesLabel(id, language) : common}
              </button>
            </li>
          ))}
        </ol>
      </section>
      {panels.map((panel, i) =>
        i <= Math.max(choices.length, step) ? (
          <div key={i} hidden={i !== step}>
            <SeriesStepContext.Provider
              value={{
                item: ids[i],
                name:
                  items[i] === experimentOf(ids[i])
                    ? undefined
                    : seriesLabel(items[i], language),
                setPreset: (preset) =>
                  setItems((current) =>
                    current.map((item, index) =>
                      index === i
                        ? seriesItem(experimentOf(item), preset)
                        : item,
                    ),
                  ),
                label:
                  i === last - 1
                    ? t("共通設定へ", "前往共用设置", "Set up entry")
                    : t(
                        "次の実験を設定",
                        "设置下一个实验",
                        "Set up next experiment",
                      ),
                save,
              }}
            >
              {panel}
            </SeriesStepContext.Provider>
          </div>
        ) : null,
      )}
      <form
        hidden={step !== last}
        onSubmit={create}
        method="post"
        className={styles.common}
      >
        <h2>{t("共通の入室設定", "统一入室设置", "Shared entry settings")}</h2>
        <label className="field">
          {t("教員パスワード", "教师房间密码", "Room password")}
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            placeholder={t(
              "8文字以上で設定",
              "至少 8 个字符",
              "At least 8 characters",
            )}
          />
        </label>
        <EntryFieldSettings judgment={judgment} />
        {judgment && (
          <p>
            {t(
              "学生証番号を使う場合は全実験で数字7桁です。",
              "启用学号时，整个组合统一使用 7 位数字。",
              "If enabled, student IDs must be seven digits throughout this series.",
            )}
          </p>
        )}
        <p>
          {t(
            "学生は共通コードで一度入室します。全実験に空席が必要です。",
            "学生用同一个代码入室一次。每个实验都需有空位。",
            "Students join once with a shared code. Each experiment needs an available seat.",
          )}
        </p>
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        <button className="button primary" disabled={busy}>
          {busy
            ? t("作成中…", "正在创建…", "Creating…")
            : t("一括作成", "创建组合", "Create series")}
        </button>
      </form>
    </>
  );
}
