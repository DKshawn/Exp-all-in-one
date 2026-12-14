import {
  requireSeriesDemoPage,
  type DemoPageProps,
} from "@/lib/server/teacher-page-access";
import { DemoEntry } from "@/experiments/double-auction/components/demo-entry";

export default async function DemoPage(props: DemoPageProps) {
  await requireSeriesDemoPage("/demo", props);
  return <DemoEntry />;
}
