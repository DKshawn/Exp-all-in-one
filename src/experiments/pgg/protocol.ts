import { CONSENT } from "./consent";

export const seniorProtocol = "paired-100";
export const professorProtocol = "abc-150";
export type Protocol = typeof professorProtocol | typeof seniorProtocol;
export const protocolNames = {
  [professorProtocol]: "教授案（A/B/C）",
  [seniorProtocol]: "先輩案（2回交換）",
};
export const consentFor = (protocol?: Protocol) =>
  protocol === seniorProtocol ? "ja-paired-1" : CONSENT;
export const forecastRounds = [8, 9, 12, 16, 17, 20];
export const seniorConfig = {
  protocol: seniorProtocol as typeof seniorProtocol,
  size: 100,
  rounds: 24,
  single: true,
  conditional: true,
};
export const seniorInstructions =
  "全部で24回です。途中でメンバーが入れ替わることがあり、誰が移るかはコンピュータが決めます。配分の制限時間は30秒です。時間切れでは前回の配分（初回は0点）を使います。2回連続で通信が確認できない場合、以後は直前の最大4回の平均を整数に丸めて使います。再接続の次の回から自分で選べます。途中で終了を申し出た場合、以後の配分は自動となり、本人の報酬は終了までの分です。";
export const seniorRewards =
  "事前課題は各組の1人を無作為に選び、その人の条件表（中間値は直線補間）と他の4人の単発回答で計算します。事前課題は1点5円、本番は1点2円です。一部の回は配分の前に他の4人の平均を15秒以内に予想します。差が1点以内なら5点（10円）、未回答は加点なしです。内訳はセッション終了時に表示し、円の合計だけを四捨五入します。";
