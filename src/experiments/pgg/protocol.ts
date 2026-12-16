import { CONSENT } from "./consent";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

export const seniorProtocol = "paired-100";
export const pilotProtocol = "senior-pilot";
export const professorProtocol = "abc-150";
export const integratedProtocol = "integrated";
type PairedProtocol =
  typeof seniorProtocol | typeof integratedProtocol | typeof pilotProtocol;
export type Protocol = typeof professorProtocol | PairedProtocol;
export const isPaired = (protocol?: Protocol): protocol is PairedProtocol =>
  protocol === seniorProtocol ||
  protocol === integratedProtocol ||
  protocol === pilotProtocol;
export const professorSizes = [30, 60, 90, 120, 150] as const;
export const minReady = 70;
export const maxSeats = 100;
export const minParticipants = (protocol?: Protocol) =>
  protocol === pilotProtocol ? 1 : minReady;
export const maxParticipants = (protocol?: Protocol) =>
  protocol === pilotProtocol ? MAX_ROOM_PARTICIPANTS : maxSeats;
export const pilotTotal = (ready: number) => Math.ceil(ready / 10) * 10;
export const pilotDemoSize = 15;
export const demoSizes = Array.from(
  { length: maxSeats - minReady + 1 },
  (_, i) => maxSeats - i,
);
export const waitingYen = 1500;
export const surveyChoices = [
  "無作為に決まっていた",
  "グループ口座への配分が少ない人が移った",
  "配分が多い人が移った",
  "分からない",
  "その他",
] as const;
export type PairedConfig = {
  protocol: PairedProtocol;
  alpha?: number;
  pairedRevision?: 2;
  size: number;
  rounds: 24;
  single: true;
  conditional: true;
};
export function pairedConfig(
  protocol: PairedConfig["protocol"],
  size: number = maxSeats,
) {
  return {
    protocol,
    pairedRevision: 2,
    size,
    rounds: 24,
    single: true,
    conditional: true,
  } as const;
}
export const seniorConfig = pairedConfig(seniorProtocol);
export const pilotConfig = (size?: number) => pairedConfig(pilotProtocol, size);
export const integratedConfig = (size?: number) =>
  pairedConfig(integratedProtocol, size);

// The unversioned five-condition design is retained for existing rooms and exports.
export const studySizes = [150, 100] as const;
export const pilotSizes = [20, 25, 30] as const;
export const integratedSizes = [...studySizes, ...pilotSizes] as const;
// The small workflow pilots keep four exchanging groups (two pairs).
export const fixedGroupCount = (size: number) =>
  size < 100 ? size / 5 - 4 : size / 25;
export const studyWindows = [
  {
    exchange: 9,
    baseline: [5, 6, 7, 8],
    response: [10, 11, 12],
    late: [13, 14, 15, 16],
  },
  {
    exchange: 17,
    baseline: [13, 14, 15, 16],
    response: [18, 19, 20],
    late: [21, 22, 23, 24],
  },
] as const;
export const protocolNames = {
  [integratedProtocol]: "統合案（退出者非表示）",
  [professorProtocol]: "教授案（A/B/C）",
  [seniorProtocol]: "先輩案（退出者表示）",
  [pilotProtocol]: "先輩案 Pilot（自動補充）",
};
export const consentFor = (protocol?: Protocol) =>
  protocol === integratedProtocol
    ? "ja-integrated-2"
    : protocol === seniorProtocol || protocol === pilotProtocol
      ? "ja-paired-2"
      : CONSENT;
export const forecastRounds = [8, 9, 12, 16, 17, 20];
