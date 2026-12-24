import { defaultAlpha, payoff, practiceExample } from "./allocation";
import { StudyRandom } from "./random";
import { AuctionError } from "@/lib/server/errors";
import { randomBytes } from "node:crypto";

export { CONSENT } from "./consent";
export { payoff } from "./allocation";
export type Config = {
  protocol?: typeof import("./protocol").professorProtocol;
  alpha?: number;
  size: number;
  rounds: number;
  arms: "ABC" | "AAA" | "BBB" | "CCC";
  window: 6 | 8;
  single: boolean;
  conditional: boolean;
};
export type Mode = "formal" | "practice" | "demo";
export type Clock = {
  phase:
    | "lobby"
    | "countdown"
    | "notice"
    | "forecast"
    | "open"
    | "feedback"
    | "done";
  round: number;
  rev: number;
  cancellableStart?: boolean;
  activeCount?: number;
  robotCount?: number;
  waitingCount?: number;
  incompleteCount?: number;
  released?: boolean;
  quizReleased?: boolean;
  quizStarted?: number;
  prepPausedAt?: number;
  preStarted?: number;
  paused: boolean;
  deadline: number | null;
  remaining: number | null;
  opened: number;
};
export type Practice = {
  own: number;
  others: number;
  score: number;
  peerAmounts: number[];
};
export type ExchangeDisplay = {
  round: number;
  moved: boolean;
  rows: {
    label: string;
    amount: number | null;
    status: "out" | "in" | null;
  }[];
};
export type Seat = {
  robot?: true;
  waiting?: "remainder" | "incomplete";
  quizOrder?: (number[] | null)[];
  survey?: { selection: string; explanation: string; change: string } | null;
  letters?: Record<number, string>;
  exchangeDisplay?: ExchangeDisplay;
  id: number;
  consent: string | null;
  accepted: number | null;
  consentMode?: "external";
  joinedAt?: number;
  tourPending?: true;
  ready: boolean;
  left: boolean;
  practiceRounds: Practice[];
  practiceReviewed: number;
  reflection?: { first: string; second: string } | null;
  quiz?: number[] | null;
  pre?: number | null;
  curve?: number[] | null;
  type?: "unknown" | "low" | "middle" | "high";
  group?: number;
  origin?: number;
  protected?: boolean;
  label?: string;
  arm?: string;
  role?: string;
  demoArmPreference?: "A" | "B" | "C";
  demoSkippedPreparation?: boolean;
  preSubmittedAt?: number;
  preLate?: boolean;
  quizAttempts?: number[][];
  scheduleSummary?: {
    slope: number;
    category: "zero" | "conditional" | "hump" | "other";
  };
  collectiveReview?: boolean;
  pregame?: { conditional: boolean; amount: number; payoff: number };
  seenRound?: number;
  offlineRounds?: number;
  autoFrom?: number;
  returnRound?: number;
  leftAfter?: number;
  forecast?: { round: number; value: number; elapsed: number };
};
export type Vote = { id: number; amount: number; elapsed: number };
export type Row = {
  robot?: true;
  id: number;
  round: number;
  group: number;
  origin: number;
  island: number | null;
  moved: boolean;
  arm: string | null;
  role: string | null;
  label: string;
  amount: number | null;
  status: "active" | "missing" | "withdrawn" | "timeout" | "automatic";
  connected?: boolean;
  forecast?: {
    value: number | null;
    elapsed: number | null;
    otherMean: number;
    bonus: number;
  };
  letters?: Record<number, string>;
  peers: number[];
  elapsed: number | null;
  feedback: {
    total: number | null;
    mean: number | null;
    own: number | null;
    score: number | null;
    members: Record<string, number | null>;
  };
};
export function check(
  ok: unknown,
  message: string,
  status = 400,
  code?: string,
): asserts ok {
  if (!ok) throw new AuctionError(message, status, code);
}
export function amount(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 20;
}
export const quizCases = [
  { own: 10, others: 15 },
  { own: 0, others: 20 },
];
export const quizAnswers = (alpha = defaultAlpha) =>
  quizCases.map(({ own, others }) => payoff(own, own + others, alpha));
export const newSeat = (
  id: number,
  now: number,
  consent: string | null = null,
): Seat => ({
  id,
  consent,
  accepted: consent === null ? null : now / 1000,
  ...(consent === null
    ? { consentMode: "external" as const, joinedAt: now / 1000 }
    : {}),
  ready: false,
  left: false,
  practiceRounds: [],
  practiceReviewed: 0,
});
export function practice(
  p: Seat,
  op: string,
  d: Record<string, unknown>,
  alpha = defaultAlpha,
) {
  check(!p.ready && !p.left && !p.collectiveReview, "練習は終了しました。");
  check(
    op === "practiceRound" || op === "practiceNext",
    "練習を完了してください。",
  );
  const n = d.round;
  check(n === 1 || n === 2, "練習ラウンドが無効です。");
  check(p.quiz === undefined, "練習は終了しました。");
  if (op === "practiceNext") {
    check(p.practiceRounds.length >= n, "先に練習を行ってください。");
    p.practiceReviewed = Math.max(n, p.practiceReviewed);
    return;
  }
  check(amount(d.value), "0〜20の整数を選んでください。");
  const existing = p.practiceRounds[n - 1];
  if (existing) {
    check(existing.own === d.value, "練習で配分した点数は確定済みです。");
    return;
  }
  check(
    p.practiceReviewed === n - 1 && p.practiceRounds.length === n - 1,
    "先に前回の結果を確認してください。",
  );
  p.practiceRounds.push(practiceExample(d.value, alpha));
}
export function prepare(
  p: Seat,
  op: string,
  d: Record<string, unknown>,
  c: Config,
  mode: Mode,
) {
  check(!p.ready && !p.left, "準備は終了しています。");
  if (op === "practiceRound" || op === "practiceNext")
    return practice(p, op, d, c.alpha);
  if (op === "quiz") {
    check(p.practiceReviewed === 2, "練習結果を確認してください。");
    const q = d.quiz;
    const answers = quizAnswers(c.alpha);
    check(
      (mode === "demo" && q === null) ||
        (Array.isArray(q) &&
          q.length === answers.length &&
          answers.every((v, i) => q[i] === v)),
      `個人口座に残る点数に、グループ口座の合計の${c.alpha ?? defaultAlpha}倍を足して、もう一度回答してください。`,
    );
    check(
      p.quiz === undefined || JSON.stringify(p.quiz) === JSON.stringify(q),
      "理解問題は回答済みです。",
    );
    p.quiz = q;
    if (c.single || c.conditional) return;
  } else check(op === "ready", "操作が無効です。");
  check(p.quiz !== undefined, "先に理解問題を完了してください。");
  const pre = c.single ? d.pre : null,
    curve = c.conditional ? d.curve : null;
  check(!c.single || amount(pre), "単発回答が必要です。");
  check(
    !c.conditional ||
      (Array.isArray(curve) && curve.length === 11 && curve.every(amount)),
    "条件表を完成してください。",
  );
  p.pre = pre as number | null;
  p.curve = curve as number[] | null;
  const score =
    p.pre ?? (p.curve ? p.curve.reduce((a, b) => a + b, 0) / 11 : null);
  p.type =
    score === null
      ? "unknown"
      : score <= 4
        ? "low"
        : score >= 16
          ? "high"
          : "middle";
  p.ready = true;
}
const alias = () => randomBytes(5).toString("hex").toUpperCase();
export function assign(people: Seat[], seed: number) {
  new StudyRandom(seed).shuffle([...people]).forEach((p, i) => {
    p.group = p.origin = Math.floor(i / 5);
    p.protected = i % 5 === 0;
    p.label = alias();
  });
}
export function exchange(
  people: Seat[],
  history: Row[],
  config: Config,
  seed: number,
  demoAssignment?: {
    group: number;
    arm: NonNullable<Seat["demoArmPreference"]>;
  },
) {
  const random = new StudyRandom(seed + 9),
    events = [];
  for (let base = 0; base < config.size / 5; base += 6) {
    const rank = Array.from({ length: 6 }, (_, i) => {
      const g = base + i,
        obs = history.filter(
          (r) => r.group === g && r.round <= config.window && r.amount !== null,
        );
      return [
        people.filter((p) => p.group === g && p.type === "low").length,
        obs.length ? obs.reduce((a, r) => a + r.amount!, 0) / obs.length : -1,
        random.random(),
        g,
      ];
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const arms = random.shuffle([...config.arms]);
    if (demoAssignment) {
      const pair = Math.floor(
        rank.findIndex((s) => s[3] === demoAssignment.group) / 2,
      );
      const other = arms.indexOf(demoAssignment.arm);
      if (pair >= 0 && other >= 0)
        [arms[pair], arms[other]] = [arms[other], arms[pair]];
    }
    for (let i = 0; i < 3; i++) {
      const strata = random.shuffle(rank.slice(i * 2, i * 2 + 2)),
        [X, Y] = strata.map((s) => s[3]),
        arm = arms[i];
      const pools = [X, Y].map((group, j) => {
        const members = people.filter((p) => p.group === group);
        for (const p of members) {
          p.arm = arm;
          p.role = j === 0 ? "X" : "Y";
        }
        return members
          .filter(
            (p) =>
              !p.left &&
              !p.protected &&
              (arm === "B" ||
                (arm === "A" && p.type === (j === 0 ? "low" : "high"))),
          )
          .map((p) => p.id);
      });
      const selected = pools.map((pool) =>
        pool.length ? pool[random.below(pool.length)] : undefined,
      );
      const movers: number[] = [];
      let reason = arm === "C" ? "固定" : "適格者不足・割付維持";
      if (selected[0] !== undefined && selected[1] !== undefined) {
        movers.push(selected[0], selected[1]);
        movers.forEach((id, j) => {
          const p = people.find((s) => s.id === id)!;
          p.group = j === 0 ? Y : X;
          p.label = alias();
        });
        reason = "交換済";
      }
      events.push({
        island: base / 6,
        arm,
        X,
        Y,
        strata,
        pools,
        movers,
        reason,
      });
    }
  }
  return events;
}
export function settle(
  people: Seat[],
  votes: Vote[],
  round: number,
  alpha = defaultAlpha,
): Row[] {
  const byId = new Map(votes.map((v) => [v.id, v]));
  const rows: Row[] = [];
  for (let group = 0; group < people.length / 5; group++) {
    const groupSeats = people.filter((p) => p.group === group);
    const members = Object.fromEntries(
      groupSeats.map((p) => [p.label!, byId.get(p.id)?.amount ?? null]),
    );
    const total = groupSeats.every((p) => byId.has(p.id))
      ? groupSeats.reduce((a, p) => a + byId.get(p.id)!.amount, 0)
      : null;
    for (const p of groupSeats) {
      const v = byId.get(p.id),
        own = v?.amount ?? null;
      rows.push({
        id: p.id,
        round,
        group,
        origin: p.origin!,
        island: Math.floor(group / 6),
        moved: group !== p.origin,
        arm: p.arm ?? null,
        role: p.role ?? null,
        label: p.label!,
        amount: own,
        status: v ? "active" : p.left ? "withdrawn" : "missing",
        peers: groupSeats.filter((q) => q.id !== p.id).map((q) => q.id),
        elapsed: v?.elapsed ?? null,
        feedback: {
          total,
          mean: total === null ? null : total / 5,
          own,
          score:
            total === null || own === null ? null : payoff(own, total, alpha),
          members,
        },
      });
    }
  }
  return rows;
}
