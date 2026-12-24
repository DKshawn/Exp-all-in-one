import {
  MECHANISMS,
  type MarketResult,
  type ParallelResult,
  type Mechanism,
  type Ranking,
  type StudyRoundResult,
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
  controls?: import("./control").Controls;
  serverNow?: number;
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
export type AttendanceEntry = {
  admissionOrder: number;
  nickname: string | null;
  submitted: Mechanism[];
  autoFilled?: Partial<Record<Mechanism, import("./round-clock").AutoFill>>;
};
export type TeacherView = BaseView & {
  study?: import("./study").Study;
  role: "teacher";
  grouping?: import("./grouping").Grouping;
  settingsRevision?: number;
  markets: Market[];
  attendance?: AttendanceEntry[];
};
export type ApplicantView = BaseView & {
  study?: ReturnType<typeof import("./study").applicantStudy>;
  role: "student";
  market: number;
  bots?: number[];
  applicant: number;
  truth: Ranking;
  companies: ApplicantCompany[];
  matrix?: ReturnType<typeof import("./study").studyMatrix>;
  roundOutcomes?: Partial<Record<Mechanism, StudyRoundResult["rows"][number]>>;
  fullInformation?: ReturnType<typeof fullInformation>;
  publishedLottery?: number[];
  report: Ranking | null;
  result: MarketResult["rows"][number] | ParallelResult["rows"][number] | null;
};
export type AttendanceLobby = BaseView & {
  study?: ApplicantView["study"];
  role: "student";
  waitingForGroup: true;
};
export type View =
  | TeacherView
  | ApplicantView
  | AttendanceLobby
  | import("./robot/protocol").RobotView;
