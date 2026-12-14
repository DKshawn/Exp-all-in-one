import {
  requireSeriesDemoPage,
  type DemoPageProps,
} from "@/lib/server/teacher-page-access";
import { Demo } from "@/experiments/emh/components/demo";
export default async function DemoPage(props: DemoPageProps) {
  await requireSeriesDemoPage("/emh/demo", props);
  return <Demo />;
}
