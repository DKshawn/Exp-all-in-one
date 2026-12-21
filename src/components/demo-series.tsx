"use client";
import { useDemoStep } from "./series-step";
import { usePathname, useSearchParams } from "next/navigation";
import { parseSeries, seriesHref } from "@/lib/experiment-series";
import { experimentOf } from "@/lib/series-presets";
import { EXPERIMENT_CATALOG } from "@/lib/experiment-catalog";
import { translator } from "@/lib/ui-language";
import { useExperimentLanguage } from "./experiment-language";
export function DemoSeries() {
  const stepContext = useDemoStep();
  const path = usePathname();
  const query = useSearchParams();
  const ids = parseSeries(query.get("series"));
  const step = Number(query.get("seriesIndex"));
  const t = translator(useExperimentLanguage());
  if (stepContext) return stepContext.bar;
  if (
    !ids ||
    !ids[step] ||
    EXPERIMENT_CATALOG[experimentOf(ids[step])].demoHref !== path
  )
    return null;
  const last = step === ids.length - 1;
  return (
    <nav
      className="series-bar"
      aria-label={t("実施順", "实验顺序", "Experiment order")}
    >
      <strong>
        {t("デモ", "演示", "Demo")} {step + 1} / {ids.length}
      </strong>
      <div className="series-bar-group">
        {step > 0 && (
          <a
            className="button secondary small-button"
            href={seriesHref(ids, step - 1)}
          >
            {t("前のデモ", "上一个演示", "Previous demo")}
          </a>
        )}
        <a
          className="button primary small-button"
          href={last ? "/demo/select" : seriesHref(ids, step + 1)}
        >
          {last
            ? t("実験選択へ", "返回实验选择", "Choose a demo")
            : t("次のデモ", "下一个演示", "Next demo")}
        </a>
      </div>
    </nav>
  );
}
