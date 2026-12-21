"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUp, ArrowDown, CopyPlus, ListOrdered, X } from "lucide-react";
import { seriesLabel, type SeriesItem } from "@/lib/series-presets";
import { MAX_SERIES_SIZE, seriesHref } from "@/lib/experiment-series";
import { translator } from "@/lib/ui-language";
import { useExperimentLanguage } from "./experiment-language";
import { ExperimentCards } from "./experiment-cards";
import styles from "./series.module.css";

export function ExperimentPicker({
  mode,
  children,
  actions,
}: {
  mode: "demo" | "teacher";
  children: ReactNode;
  actions?: ReactNode;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [editing, setEditing] = useState(false);
  const [ids, setIds] = useState<SeriesItem[]>([]);
  const demo = mode === "demo";
  const full = ids.length >= MAX_SERIES_SIZE;
  function toggle(id: SeriesItem) {
    if (ids.includes(id)) setIds(ids.filter((item) => item !== id));
    else if (!full) setIds([...ids, id]);
  }
  function move(i: number, delta: number) {
    const next = [...ids];
    const [id] = next.splice(i, 1);
    next.splice(i + delta, 0, id);
    setIds(next);
  }
  const action = t("組み合わせを設定", "设置组合", "Configure series");
  return (
    <>
      <div className={styles.heading}>
        {children}
        <div className={styles.actions}>
          <button
            type="button"
            className={
              "button small-button " + (editing ? "secondary" : "primary")
            }
            aria-pressed={editing}
            onClick={() => {
              setIds([]);
              setEditing(!editing);
            }}
          >
            {editing ? <X size={16} /> : <ListOrdered size={16} />}
            {editing
              ? t("キャンセル", "取消组合", "Cancel")
              : t("実験を組み合わせる", "组合实验", "Combine experiments")}
          </button>
          {!editing && actions}
        </div>
      </div>
      {editing && (
        <section
          className={styles.plan}
          aria-label={t("実施順", "实验顺序", "Experiment order")}
        >
          <div className={styles.split}>
            <h2 aria-live="polite">
              {t("実施順", "实验顺序", "Experiment order")} · {ids.length} /{" "}
              {MAX_SERIES_SIZE}
            </h2>
            {ids.length < 2 ? (
              <button
                type="button"
                className="button primary small-button"
                disabled
              >
                {action}
              </button>
            ) : (
              <Link
                className="button primary small-button"
                href={
                  demo
                    ? "/demo/series?" +
                      new URLSearchParams({ series: ids.join(",") })
                    : seriesHref(ids)
                }
              >
                {action}
              </Link>
            )}
          </div>
          {!ids.length ? (
            <p>
              {t(
                "同じ実験の中からも、2つ以上選べます。",
                "选择至少两项，可以来自同一实验。",
                "Choose at least two items, including different versions of the same experiment.",
              )}
            </p>
          ) : (
            <ol className={styles.order}>
              {ids.map((id, i) => {
                const name = seriesLabel(id, language);
                const label = (text: string) =>
                  text + " · " + (i + 1) + " " + name;
                return (
                  <li key={i + "-" + id}>
                    <div>
                      <b>{i + 1}</b>
                      <span>{name}</span>
                    </div>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className="button secondary small-button"
                        aria-label={label(t("上へ", "上移", "Move up"))}
                        disabled={!i}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="button secondary small-button"
                        aria-label={label(t("下へ", "下移", "Move down"))}
                        disabled={i === ids.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown size={16} />
                      </button>
                      <button
                        type="button"
                        className="button secondary small-button"
                        title={t("もう一つ追加", "再加一次", "Add another")}
                        aria-label={label(
                          t("もう一つ追加", "再加一次", "Add another"),
                        )}
                        disabled={full}
                        onClick={() =>
                          setIds([
                            ...ids.slice(0, i + 1),
                            id,
                            ...ids.slice(i + 1),
                          ])
                        }
                      >
                        <CopyPlus size={16} />
                      </button>
                      <button
                        type="button"
                        className="button secondary small-button"
                        aria-label={label(t("削除", "移除", "Remove"))}
                        onClick={() => setIds(ids.filter((_, k) => k !== i))}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}
      <ExperimentCards
        mode={mode}
        selection={editing ? { ids, toggle, full } : undefined}
      />
    </>
  );
}
