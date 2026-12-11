import { requireTeacherPage } from "@/lib/server/teacher-page-access";
import { PggRoom } from "@/experiments/pgg/components/room";
import { seniorProtocol } from "@/experiments/pgg/protocol";

export default async function Demo({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string }>;
}) {
  const { preset } = await searchParams;
  await requireTeacherPage(
    preset === seniorProtocol
      ? `/pgg/demo?preset=${seniorProtocol}`
      : "/pgg/demo",
  );
  return <PggRoom role="demo" />;
}
