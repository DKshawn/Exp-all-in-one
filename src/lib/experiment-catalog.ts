import { JUDGMENT_NAME } from "@/experiments/judgment/constants";
import type { Experiment } from "./server/experiment-registry";

export const EXPERIMENT_CATALOG: Record<
  Experiment,
  {
    title: string;
    description: string;
    detail?: string;
    teacherHref: string;
    demoHref: string;
  }
> = {
  institutions: {
    title: "Double Auction",
    description: "商品を取引し、市場制度と価格形成を比較する。",
    detail: "CDA / Call Market / Posted Offer",
    teacherHref: "/teacher?experiment=institutions",
    demoHref: "/demo",
  },
  emh: {
    title: "Efficient Market Hypothesis",
    description: "配当の異なる証券を取引し、情報と資産価格の関係を観察する。",
    detail: "資産市場実験",
    teacherHref: "/teacher?experiment=emh",
    demoHref: "/emh/demo",
  },
  judgment: {
    title: JUDGMENT_NAME,
    description: "確率判断や意思決定を通して、認知の偏りを観察する。",
    teacherHref: "/teacher?experiment=judgment",
    demoHref: "/judgment/demo",
  },
  evolution: {
    title: "Stochastic Evolutionary Games",
    description: "各ラウンドで相手を組み替え、選択と利得の変化を観察する。",
    teacherHref: "/teacher?experiment=evolution",
    demoHref: "/evolution/demo",
  },
  matching: {
    title: "Matching",
    description:
      "企業への志望順位を提出し、3つのマッチングメカニズムを比較する。",
    teacherHref: "/teacher?experiment=matching",
    demoHref: "/matching/demo",
  },
  pgg: {
    title: "Public Goods Games",
    description: "5人の組で公共財への拠出を決め、組の構成と協力行動を調べる。",
    teacherHref: "/teacher?experiment=pgg",
    demoHref: "/pgg/demo",
  },
};
