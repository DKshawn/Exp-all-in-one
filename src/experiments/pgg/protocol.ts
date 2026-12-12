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
    ? "ja-integrated-1"
    : protocol === seniorProtocol
      ? "ja-paired-1"
      : CONSENT;
export const forecastRounds = [8, 9, 12, 16, 17, 20];
export const seniorConfig = {
  protocol: seniorProtocol as typeof seniorProtocol,
  size: 100,
  rounds: 24,
  single: true,
  conditional: true,
};
export const seniorInstructions = (answerSeconds: number) =>
  `全部で24回です。途中でメンバーが入れ替わることがあり、誰が移るかはコンピュータが決めます。配分の制限時間は${answerSeconds}秒です。時間切れでは前回の配分（初回は0点）を使います。2回連続で通信が確認できない場合、以後は直前の最大4回の平均を整数に丸めて使います。再接続の次の回から自分で選べます。途中で終了を申し出た場合、以後の配分は自動となり、本人の報酬は終了までの分です。`;
export const seniorRewards = (forecastSeconds: number) =>
  `事前課題は各組の1人を無作為に選び、その人の条件表（中間値は直線補間）と他の4人の単発回答で計算します。事前課題は1点5円、本番は1点2円です。一部の回は配分の前に他の4人の平均を${forecastSeconds}秒以内に予想します。差が1点以内なら5点（10円）、未回答は加点なしです。内訳はセッション終了時に表示し、円の合計だけを四捨五入します。`;
