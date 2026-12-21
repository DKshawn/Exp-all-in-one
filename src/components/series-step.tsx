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

export type DemoPilotPayment = import("@/experiments/pgg/paired").PilotPayment;
export type DemoLaunch = {
  item?: SeriesItem;
  launch: (attendance: number) => void;
  count?: number;
  min?: number;
  max?: number;
  pilot?: boolean;
  osf?: boolean;
};
export const DemoStepContext = createContext<{
  item: SeriesItem;
  index: number;
  playing: boolean;
  label: string;
  bar: React.ReactNode;
  prepare: (plan: DemoLaunch) => void;
  deferPayment: boolean;
  pilotPayments?: DemoPilotPayment[];
  onPilotDone: (rows: DemoPilotPayment[]) => void;
  attendance: number;
  savedDemo?: { minutes: number; signature: string };
  saveDemo: (data: { minutes: number; signature: string }) => void;
} | null>(null);
export const useDemoStep = () => useContext(DemoStepContext);
export function useSeriesPreset<E extends Experiment>(experiment: E) {
  const teacher = useSeriesStep();
  const demo = useDemoStep();
  const path = usePathname();
  const query = useSearchParams();
  const item =
    teacher?.item ??
    demo?.item ??
    (path === EXPERIMENT_CATALOG[experiment].demoHref
      ? parseSeries(query.get("series"))?.[Number(query.get("seriesIndex"))]
      : undefined);
  return presetOf(item, experiment);
}
