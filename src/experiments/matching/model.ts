import type { MarketResult, Mechanism, Ranking } from "./engine";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

export const MAX_MARKETS = Math.floor(MAX_ROOM_PARTICIPANTS / 3);
export type Phase = "waiting" | "running" | "finished";
export type Treatment = Mechanism | "balanced";
export type Market = {
  market: number;
  mechanism: Mechanism;
  submitted: number;
  result: MarketResult | null;
};
type BaseView = {
  code: string;
  title: string;
  phase: Phase;
  capacity: number;
  joined: number;
};
export type TeacherView = BaseView & { role: "teacher"; markets: Market[] };
export type ApplicantView = BaseView & {
  role: "student";
  market: number;
  applicant: number;
  mechanism: Mechanism;
  truth: Ranking;
  report: Ranking | null;
  result: MarketResult["rows"][number] | null;
};
export type View = TeacherView | ApplicantView;
