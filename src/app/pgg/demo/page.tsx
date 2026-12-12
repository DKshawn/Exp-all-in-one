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
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams))
    if (typeof value === "string") query.set(key, value);
  const selection = demoSelection(query);
  const play = query.get("step") === "play";
  await requireTeacherPage(
    query.size ? demoHref(selection, play) : "/pgg/demo",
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
