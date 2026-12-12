import { requireTeacherPage } from "@/lib/server/teacher-page-access";
import { PggRoom } from "@/experiments/pgg/components/room";
import {
  seniorProtocol,
  integratedProtocol,
  integratedSizes,
} from "@/experiments/pgg/protocol";

export default async function Demo({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; size?: string }>;
}) {
  const { preset, size } = await searchParams;
  await requireTeacherPage(
    preset === integratedProtocol
      ? `/pgg/demo?preset=${integratedProtocol}${integratedSizes.some((n) => n === Number(size)) ? `&size=${Number(size)}` : ""}`
      : preset === seniorProtocol
        ? `/pgg/demo?preset=${seniorProtocol}`
        : "/pgg/demo",
  );
  return <PggRoom role="demo" />;
}
