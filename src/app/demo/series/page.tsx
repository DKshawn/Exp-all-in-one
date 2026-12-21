import { redirect } from "next/navigation";
import { requireTeacherPage } from "@/lib/server/teacher-page-access";
import { parseSeries } from "@/lib/experiment-series";
import { experimentOf } from "@/lib/series-presets";
import { DemoSequence } from "@/components/demo-sequence";
import { DemoEntry } from "@/experiments/double-auction/components/demo-entry";
import { Demo } from "@/experiments/emh/components/demo";
import { JudgmentDemoEntry } from "@/experiments/judgment/components/demo-entry";
import { studies } from "@/experiments/judgment/server/core";
import { EvolutionDemo } from "@/experiments/evolution/components/demo";
import { MatchingDemo } from "@/experiments/matching/components/demo";
import { robotBank } from "@/experiments/matching/server/robot-bank";
import { PggSequenceDemo } from "@/experiments/pgg/components/demo-settings";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ series?: string }>;
}) {
  const ids = parseSeries((await searchParams).series);
  if (!ids) redirect("/demo/select");
  await requireTeacherPage(
    "/demo/series?" + new URLSearchParams({ series: ids.join(",") }),
  );
  const panels = ids.map((id, i) => {
    switch (experimentOf(id)) {
      case "pgg":
        return <PggSequenceDemo key={i} />;
      case "matching":
        return <MatchingDemo key={i} dataset={robotBank} />;
      case "institutions":
        return <DemoEntry key={i} />;
      case "emh":
        return <Demo key={i} />;
      case "judgment":
        return <JudgmentDemoEntry key={i} studies={studies} />;
      case "evolution":
        return <EvolutionDemo key={i} />;
    }
  });
  return <DemoSequence key={ids.join(",")} ids={ids} panels={panels} />;
}
