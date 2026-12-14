import { robotBank } from "@/experiments/matching/server/robot-bank";
import {
  requireSeriesDemoPage,
  type DemoPageProps,
} from "@/lib/server/teacher-page-access";
import { MatchingDemo } from "@/experiments/matching/components/demo";
export default async function Page(props: DemoPageProps) {
  await requireSeriesDemoPage("/matching/demo", props);
  return <MatchingDemo dataset={robotBank} />;
}
