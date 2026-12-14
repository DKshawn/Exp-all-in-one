"use client";
import { createContext, useContext } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { parseSeries } from "@/lib/experiment-series";
import { EXPERIMENT_CATALOG } from "@/lib/experiment-catalog";
import type { Experiment } from "@/lib/server/experiment-registry";
import { presetOf, type SeriesItem } from "@/lib/series-presets";

export const SeriesStepContext = createContext<{
  label: string;
  item: SeriesItem;
  name?: string;
  setPreset: (preset?: string) => void;
  save: (options: Record<string, unknown>) => void;
} | null>(null);
export const useSeriesStep = () => useContext(SeriesStepContext);

export function useSeriesPreset<E extends Experiment>(experiment: E) {
  const teacher = useSeriesStep();
  const path = usePathname();
  const query = useSearchParams();
  const item =
    teacher?.item ??
    (path === EXPERIMENT_CATALOG[experiment].demoHref
      ? parseSeries(query.get("series"))?.[Number(query.get("seriesIndex"))]
      : undefined);
  return presetOf(item, experiment);
}
