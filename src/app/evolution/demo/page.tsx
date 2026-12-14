import {
  requireSeriesDemoPage,
  type DemoPageProps,
} from "@/lib/server/teacher-page-access";
import { EvolutionDemo } from "@/experiments/evolution/components/demo";
export default async function Page(props: DemoPageProps) {
  await requireSeriesDemoPage("/evolution/demo", props);
  return <EvolutionDemo />;
}
