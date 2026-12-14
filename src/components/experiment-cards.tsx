"use client";

import Link from "next/link";
import {
  SERIES_PRESETS,
  seriesItem,
  seriesLabel,
  type SeriesItem,
} from "@/lib/series-presets";
import styles from "./series.module.css";
import { EXPERIMENT_CATALOG } from "@/lib/experiment-catalog";
import { translator } from "@/lib/ui-language";
import { useExperimentLanguage } from "./experiment-language";

const descriptions = {
  institutions: [
    "交换商品，比较市场制度与价格形成。",
    "Trade goods and compare market institutions and price formation.",
  ],
  emh: [
    "交易股息不同的证券，观察信息与资产价格的关系。",
    "Trade securities with different dividends and observe how information relates to prices.",
  ],
  judgment: [
    "通过概率判断和决策观察认知偏差。",
    "Explore cognitive biases through probability judgments and decisions.",
  ],
  matching: [
    "比较志愿匹配机制，或代表公司决定录用范围。",
    "Compare matching mechanisms or choose a firm’s hiring cutoff.",
  ],
  pgg: [
    "五人一组决定公共品投入，观察分组与合作行为。",
    "Choose contributions in groups of five and observe cooperation as group membership changes.",
  ],
  evolution: [
    "每轮更换配对，观察选择和收益的变化。",
    "Draw a partner each round and observe how choices and payoffs change.",
  ],
} satisfies Record<keyof typeof EXPERIMENT_CATALOG, [string, string]>;

export function ExperimentCards({
  mode,
  selection,
}: {
  mode: "teacher" | "demo";
  selection?: {
    ids: SeriesItem[];
    toggle: (id: SeriesItem) => void;
    full: boolean;
  };
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const ids = Object.keys(
    EXPERIMENT_CATALOG,
  ) as (keyof typeof EXPERIMENT_CATALOG)[];
  return (
    <div
      className={`experiment-grid${mode === "demo" ? " demo-experiment-grid" : ""}`}
      lang={language}
    >
      {ids.map((id) => {
        const experiment = EXPERIMENT_CATALOG[id];
        if (selection) {
          const presets = Object.keys(SERIES_PRESETS[id]);
          const option = (item: SeriesItem, label: string) => {
            const selected = selection.ids.includes(item);
            return (
              <label
                key={item}
                className={`button secondary small-button ${styles.choice}`}
              >
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={selection.full && !selected}
                  onChange={() => selection.toggle(item)}
                />
                <span>{label}</span>
              </label>
            );
          };
          const choices = presets.map((preset) => {
            const item = seriesItem(id, preset);
            return option(item, seriesLabel(item, language));
          });
          return (
            <section
              key={id}
              className={styles.options}
              aria-labelledby={`choices-${id}`}
            >
              <h2 id={`choices-${id}`} lang="en">
                {experiment.title}
              </h2>
              <div className={styles.variants}>
                {id === "institutions" &&
                  option(
                    id,
                    t(
                      "複数制度をまとめる",
                      "多种制度同场",
                      "Multiple institutions",
                    ),
                  )}
                {id === "judgment" ? (
                  <>
                    {option(
                      id,
                      t(
                        "複数課題をまとめる",
                        "多项任务同场",
                        "Multiple studies",
                      ),
                    )}
                    <details>
                      <summary className="button secondary small-button">
                        {t(
                          "課題を個別に選択",
                          "单独选择任务",
                          "Select studies",
                        )}
                      </summary>
                      <div className={styles.variants}>{choices}</div>
                    </details>
                  </>
                ) : (
                  choices
                )}
              </div>
            </section>
          );
        }
        return (
          <Link
            key={id}
            className="experiment-card"
            href={
              mode === "demo" ? experiment.demoHref : experiment.teacherHref
            }
          >
            <h2 lang="en">{experiment.title}</h2>
            <p>{t(experiment.description, ...descriptions[id])}</p>
            {id === "emh" ? (
              <span>
                {t(
                  experiment.detail ?? "",
                  "资产市场实验",
                  "Asset market experiment",
                )}
              </span>
            ) : (
              experiment.detail && <span lang="en">{experiment.detail}</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
