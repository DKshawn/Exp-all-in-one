import {
  MECHANISMS,
  type MarketResult,
  type ParallelResult,
  type Mechanism,
  type Ranking,
} from "./engine";
import { randomInt } from "@/experiments/double-auction/lib/random";
import type { Profile } from "./design";
import type {
  ApplicantCompany,
  InformationLevel,
  fullInformation,
} from "./information";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

export const maxMarkets = (groupSize: number) =>
  Math.floor(MAX_ROOM_PARTICIPANTS / groupSize);
export type Phase = "waiting" | "running" | "finished";
export type Treatment = Mechanism | "all" | "balanced";
export function resolveRoomMechanism(treatment: Treatment) {
  return treatment === "balanced"
    ? MECHANISMS[randomInt(MECHANISMS.length)]
    : treatment;
}
export type Market = {
  fitSeed?: number | null;
  grades?: import("./study").Grades;
  nicknameByApplicant?: Record<number, string> | null;
  roleOrder?: number[] | null;
  market: number;
  submitted: number;
  bots?: number[];
} & (
  | { mechanism: Mechanism; result: MarketResult | null }
  | { mechanism: "all"; result: ParallelResult | null }
);
type BaseView = {
  study?: import("./study").Study;
  informationLevel: InformationLevel;
  groupSize: number;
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
export type TeacherView = BaseView & {
  role: "teacher";
  grouping?: import("./grouping").Grouping;
  markets: Market[];
};
export type ApplicantView = BaseView & {
  role: "student";
  market: number;
  bots?: number[];
  applicant: number;
  truth: Ranking;
  companies: ApplicantCompany[];
  matrix?: readonly (readonly number[])[];
  roundOutcomes?: Partial<
    Record<
      Mechanism,
      { report: Ranking; company: string | null; points: number }
    >
  >;
  fullInformation?: ReturnType<typeof fullInformation>;
  publishedLottery?: number[];
  report: Ranking | null;
  result: MarketResult["rows"][number] | ParallelResult["rows"][number] | null;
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
