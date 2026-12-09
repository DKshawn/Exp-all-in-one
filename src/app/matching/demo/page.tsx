import { robotBank } from "@/experiments/matching/server/robot-bank";
import { requireTeacherPage } from "@/lib/server/teacher-page-access";
import { MatchingDemo } from "@/experiments/matching/components/demo";
export default async function Page() {
  await requireTeacherPage("/matching/demo");
  return <MatchingDemo dataset={robotBank} />;
}
