import type { Experiment } from "./server/experiment-registry";
import { EXPERIMENT_CATALOG } from "./experiment-catalog";

import {
  experimentOf,
  isSeriesItem,
  presetOf,
  type SeriesItem,
} from "./series-presets";

export const MAX_SERIES_SIZE = 6;
export type SeriesStep = {
  experiment: Experiment;
  code: string;
  title: string;
};
export type RoomSeries = {
  code: string;
  position: number;
  steps: SeriesStep[];
};
export type SeriesChoice = {
  experiment: Experiment;
  options: Record<string, unknown>;
};
export function parseSeries(value?: string | null): SeriesItem[] | null {
  if (typeof value !== "string") return null;
  const ids = value.split(",");
  return ids.length >= 2 &&
    ids.length <= MAX_SERIES_SIZE &&
    ids.every(isSeriesItem)
    ? ids
    : null;
}
export function seriesHref(ids: SeriesItem[], demoStep?: number) {
  const query = new URLSearchParams({ series: ids.join(",") });
  if (demoStep === undefined) return "/teacher?" + query;
  query.set("seriesIndex", String(demoStep));
  const item = ids[demoStep];
  const protocol = presetOf(item, "pgg");
  if (protocol) query.set("preset", protocol);
  return EXPERIMENT_CATALOG[experimentOf(item)].demoHref + "?" + query;
}
export function keepDemoSeries(
  href: string,
  query: { get: (name: string) => string | null },
) {
  const ids = parseSeries(query.get("series"));
  const i = Number(query.get("seriesIndex"));
  if (
    !ids ||
    !ids[i] ||
    !href.startsWith(EXPERIMENT_CATALOG[experimentOf(ids[i])].demoHref)
  )
    return href;
  const suffix = new URLSearchParams({
    series: ids.join(","),
    seriesIndex: String(i),
  });
  return href + (href.includes("?") ? "&" : "?") + suffix;
}
