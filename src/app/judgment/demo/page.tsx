import {
  requireSeriesDemoPage,
  type DemoPageProps,
} from "@/lib/server/teacher-page-access";
import { JudgmentDemoEntry } from "@/experiments/judgment/components/demo-entry";
import { studies } from "@/experiments/judgment/server/core";

export default async function JudgmentDemoPage(props: DemoPageProps) {
  await requireSeriesDemoPage("/judgment/demo", props);
  return <JudgmentDemoEntry studies={studies} />;
}
