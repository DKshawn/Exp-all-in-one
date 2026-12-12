import { requireTeacherPage } from "@/lib/server/teacher-page-access";
import {
  PggDemoHeader,
  PggDemoSettings,
} from "@/experiments/pgg/components/demo-settings";
import { PggRoom } from "@/experiments/pgg/components/room";
import { demoHref, demoSelection } from "@/experiments/pgg/demo";

export default async function Demo({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; size?: string; step?: string }>;
}) {
  const { preset, size, step } = await searchParams;
  const selection = demoSelection(preset, size);
  const play = step === "play";
  await requireTeacherPage(
    preset || play ? demoHref(selection, play) : "/pgg/demo",
  );
  return (
    <div className="demo-theme">
      <PggDemoHeader settingsHref={play ? demoHref(selection) : undefined} />
      {play ? (
        <PggRoom role="demo" selection={selection} />
      ) : (
        <PggDemoSettings />
      )}
    </div>
  );
}
