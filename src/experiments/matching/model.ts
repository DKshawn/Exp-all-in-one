import type { MarketResult, Mechanism, Ranking } from "./engine";
import { designFor, type Profile } from "./design";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

export const maxMarkets = (profile: Profile) =>
  Math.floor(MAX_ROOM_PARTICIPANTS / designFor(profile).truth.length);
export type Phase = "waiting" | "running" | "finished";
export type Treatment = Mechanism | "balanced";
export type Market = {
  market: number;
  mechanism: Mechanism;
  submitted: number;
  bots?: number[];
  result: MarketResult | null;
};
type BaseView = {
  companyCount: number;
  variant?: "chen";
  profile: Profile;
  code: string;
  title: string;
  phase: Phase;
  capacity: number;
  joined: number;
  byAttendance?: boolean;
};
export type TeacherView = BaseView & { role: "teacher"; markets: Market[] };
export type ApplicantView = BaseView & {
  role: "student";
  market: number;
  bots?: number[];
  applicant: number;
  mechanism: Mechanism;
  truth: Ranking;
  report: Ranking | null;
  result: MarketResult["rows"][number] | null;
};
export type AttendanceLobby = BaseView & {
  role: "student";
  waitingForGroup: true;
};
export type View =
  | TeacherView
  | ApplicantView
  | AttendanceLobby
  | import("./robot/protocol").RobotView;
