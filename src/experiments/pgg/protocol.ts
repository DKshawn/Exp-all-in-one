import { CONSENT } from "./consent";

export const seniorProtocol = "paired-100";
export const professorProtocol = "abc-150";
export const integratedProtocol = "integrated";
export type Protocol =
  typeof professorProtocol | typeof seniorProtocol | typeof integratedProtocol;
export const isPaired = (protocol?: Protocol) =>
  protocol === seniorProtocol || protocol === integratedProtocol;
export const professorSizes = [30, 60, 90, 120, 150] as const;
export const studySizes = [150, 100] as const;
export const pilotSizes = [20, 25, 30] as const;
export const integratedSizes = [...studySizes, ...pilotSizes] as const;
// The small workflow pilots keep four exchanging groups (two pairs).
export const fixedGroupCount = (size: number) =>
  size < 100 ? size / 5 - 4 : size / 25;
export function integratedConfig(size: number = 150) {
  return {
    protocol: integratedProtocol,
    size,
    rounds: 24,
    single: true,
    conditional: true,
  } as const;
}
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
  [integratedProtocol]: "統合案（5条件）",
  [professorProtocol]: "教授案（A/B/C）",
  [seniorProtocol]: "先輩案（2回交換）",
};
export const consentFor = (protocol?: Protocol) =>
  protocol === integratedProtocol
    ? "ja-integrated-2"
    : protocol === seniorProtocol
      ? "ja-paired-2"
      : CONSENT;
export const forecastRounds = [8, 9, 12, 16, 17, 20];
export const seniorConfig = {
  protocol: seniorProtocol as typeof seniorProtocol,
  size: 100,
  rounds: 24,
  single: true,
  conditional: true,
};
