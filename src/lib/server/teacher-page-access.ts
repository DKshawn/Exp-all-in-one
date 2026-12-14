import { keepDemoSeries } from "../experiment-series";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  TEACHER_SESSION_COOKIE,
  teacherPageAvailable,
  teacherReturnPath,
  validTeacherSession,
} from "./teacher-session";

export async function teacherPageAuthorized(returnTo: string) {
  const token = (await cookies()).get(TEACHER_SESSION_COOKIE)?.value;
  return teacherPageAvailable(returnTo) && validTeacherSession(token);
}

export async function requireTeacherPage(returnTo: string) {
  if (!(await teacherPageAuthorized(returnTo)))
    redirect(
      `/teacher/login?next=${encodeURIComponent(teacherReturnPath(returnTo))}`,
    );
}

export type DemoPageProps = {
  searchParams: Promise<{ series?: string; seriesIndex?: string }>;
};

// A sign-in prompt between demos must return to the selected preset and step.
export async function requireSeriesDemoPage(
  path: string,
  { searchParams }: DemoPageProps,
) {
  const { series, seriesIndex } = await searchParams;
  const query = new URLSearchParams();
  if (typeof series === "string") query.set("series", series);
  if (typeof seriesIndex === "string") query.set("seriesIndex", seriesIndex);
  await requireTeacherPage(keepDemoSeries(path, query));
}
