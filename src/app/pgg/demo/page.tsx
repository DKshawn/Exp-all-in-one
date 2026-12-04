import { requireTeacherPage } from "@/lib/server/teacher-page-access";
import { PggRoom } from "@/experiments/pgg/components/room";
export default async function Demo() {
  await requireTeacherPage("/pgg/demo");
  return <PggRoom role="demo" />;
}
