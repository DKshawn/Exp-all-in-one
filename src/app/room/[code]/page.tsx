import { cookies } from "next/headers";
import { StudentWorkspace } from "@/components/student-recovery";
import { entryFor, type Experiment } from "@/lib/server/experiment-registry";
import { database } from "@/lib/server/database";
import { SeriesService } from "@/lib/server/series";
import { SeriesRoom, SeriesHeader } from "@/components/series-room";
import { teacherRoomHref } from "@/lib/room-navigation";
import { redirect } from "next/navigation";
import { MatchingRoom } from "@/experiments/matching/components/room";
import { PggRoom } from "@/experiments/pgg/components/room";
import { EvolutionRoom } from "@/experiments/evolution/components/room";
import { SessionClient } from "@/experiments/emh/components/session-client";
import { JudgmentTeacherRoom } from "@/experiments/judgment/components/teacher-room";
import { StudentApp } from "@/experiments/judgment/components/student-app";
import { studies } from "@/experiments/judgment/server/core";
import { notFound } from "next/navigation";
import { Room } from "@/experiments/double-auction/components/room";
import { requireTeacherPage } from "@/lib/server/teacher-page-access";

export const dynamic = "force-dynamic";

export default async function RoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ entry?: string; part?: string }>;
}) {
  const { code } = await params;
  if (!/^[A-Za-z2-9]{6}$/.test(code)) notFound();
  const { entry, part } = await searchParams;
  if (entry === "teacher")
    await requireTeacherPage(`/room/${code.toUpperCase()}?entry=teacher`);
  const root = code.toUpperCase();
  const room = await entryFor(root);
  if (!room) notFound();
  const teacher = entry === "teacher";
  const session = teacher
    ? undefined
    : (await cookies()).get("student_tab_" + root)?.value;
  const render = (code: string, experiment: Experiment) =>
    teacher ? (
      nativeRoom(code, experiment, entry)
    ) : (
      <StudentWorkspace
        key={code + session}
        session={session && session + "." + code}
      >
        {nativeRoom(code, experiment, entry)}
      </StudentWorkspace>
    );
  if (!room.seriesCode) return render(root, room.experiment);
  if (room.seriesCode !== root)
    redirect(
      teacher ? teacherRoomHref(room.seriesCode) : "/room/" + room.seriesCode,
    );
  const series = await new SeriesService(await database()).find(root);
  if (!series) notFound();
  const { position, steps } = series;
  const index =
    teacher && part && /^[0-9]+$/.test(part) && Number(part) < position
      ? Number(part)
      : position;
  const active = steps[index];
  return (
    <StudentWorkspace key={session} session={session}>
      <SeriesRoom
        key={root + "-" + entry + "-" + index}
        code={root}
        position={position}
        count={steps.length}
        teacher={
          teacher
            ? { titles: steps.map((step) => step.title), viewing: index }
            : undefined
        }
      >
        {!teacher && active.experiment === "judgment" && <SeriesHeader />}
        {render(active.code, active.experiment)}
      </SeriesRoom>
    </StudentWorkspace>
  );
}
function nativeRoom(code: string, experiment: Experiment, entry?: string) {
  if (experiment === "matching")
    return (
      <MatchingRoom
        key={`${code}-${entry}`}
        code={code.toUpperCase()}
        role={entry === "teacher" ? "teacher" : "student"}
      />
    );
  if (experiment === "pgg")
    return (
      <PggRoom
        code={code.toUpperCase()}
        role={entry === "teacher" ? "teacher" : "student"}
      />
    );
  if (experiment === "evolution")
    return (
      <EvolutionRoom
        key={`${code}-${entry === "teacher" ? "teacher" : "student"}`}
        code={code.toUpperCase()}
        role={entry === "teacher" ? "teacher" : "student"}
      />
    );
  if (experiment === "judgment")
    return entry === "teacher" ? (
      <JudgmentTeacherRoom code={code.toUpperCase()} studies={studies} />
    ) : (
      <StudentApp code={code.toUpperCase()} />
    );
  if (experiment === "emh")
    return (
      <SessionClient
        code={code.toUpperCase()}
        role={entry === "teacher" ? "teacher" : "student"}
      />
    );
  return (
    <Room
      key={`${code.toUpperCase()}-${entry === "teacher" ? "teacher" : "student"}`}
      code={code.toUpperCase()}
      entry={entry}
    />
  );
}
