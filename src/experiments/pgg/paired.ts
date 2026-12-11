import { createHash } from "node:crypto";
import { StudyRandom } from "./random";
import { forecastRounds } from "./protocol";
import { seniorQuiz } from "./server/paired-content";
import {
  amount,
  check,
  payoff,
  settle,
  type Seat,
  type Row,
  type Vote,
} from "./rules";

function random(seed: number, stage: string) {
  const bytes = createHash("sha256")
    .update(seed + "/" + stage)
    .digest();
  return new StudyRandom(bytes.readUIntBE(0, 6));
}
function groups(people: Seat[]) {
  return Array.from({ length: people.length / 5 }, (_, i) =>
    people.filter((p) => p.group === i),
  );
}
const palettes = [
  ["赤", "青", "緑", "白", "黄"],
  ["紫", "橙", "桃", "銀", "黒"],
  ["紺", "水色", "若草", "金", "茶"],
];
function aliases(roster: Seat[][], block: number, rng: StudyRandom) {
  for (const group of roster) {
    const labels = rng.shuffle([...palettes[block]]);
    group.forEach((p, i) => {
      p.label = labels[i];
    });
  }
}
// Count permutations at least as extreme as the observed positive Spearman statistic.
// Mirroring the eleven x ranks gives the exact two-sided tail, including ties in y.
function significantPositive(ranks: number[]) {
  const observed = ranks.reduce((n, v, i) => n + (i - 5) * v, 0);
  if (observed <= 0) return false;
  const factorial = [1];
  for (let i = 1; i <= 11; i++) factorial.push(factorial[i - 1] * i);
  const threshold = Math.ceil((factorial[11] * 0.01) / 2);
  let tail = 0;
  function count(remaining: number[], sum: number) {
    if (tail >= threshold) return;
    const start = 11 - remaining.length - 5;
    const extreme = (reverse: boolean) =>
      remaining.reduce(
        (n, v, i) => n + v * (start + (reverse ? remaining.length - 1 - i : i)),
        sum,
      );
    if (extreme(false) < observed) return;
    if (extreme(true) >= observed) {
      tail += factorial[remaining.length];
      return;
    }
    remaining.forEach((v, i) =>
      count(
        remaining.filter((_, j) => j !== i),
        sum + start * v,
      ),
    );
  }
  count(
    [...ranks].sort((a, b) => a - b),
    0,
  );
  return tail < threshold;
}
export function summarizeSchedule(
  curve: number[],
): NonNullable<Seat["scheduleSummary"]> {
  const slope = curve.reduce((n, v, i) => n + (2 * i - 10) * v, 0) / 440;
  if (curve.every((v) => v === 0)) return { slope, category: "zero" };
  const changes = curve
    .slice(1)
    .map((v, i) => Math.sign(v - curve[i]))
    .filter(Boolean);
  const ranks = curve.map(
    (v) =>
      2 * curve.filter((x) => x < v).length +
      curve.filter((x) => x === v).length +
      1,
  );
  if (
    (changes.length > 0 && changes.every((v) => v > 0)) ||
    significantPositive(ranks)
  )
    return { slope, category: "conditional" };
  const firstFall = changes.indexOf(-1);
  return {
    slope,
    category:
      firstFall > 0 && changes.slice(firstFall).every((v) => v < 0)
        ? "hump"
        : "other",
  };
}
export function preparePaired(p: Seat, op: string, d: Record<string, unknown>) {
  check(!p.ready && !p.left, "準備は終了しています。");
  if (op === "quiz") {
    const answers = d.quiz;
    check(
      !p.quiz &&
        Array.isArray(answers) &&
        answers.length === seniorQuiz.length &&
        answers.every(
          (v, i) =>
            Number.isInteger(v) && v >= 0 && v < seniorQuiz[i].options.length,
        ),
      "全問に回答してください。",
    );
    const wrong = seniorQuiz.flatMap((q, i) =>
      answers[i] === q.correct ? [] : [i],
    );
    (p.quizAttempts ??= []).push([...answers]);
    if (wrong.length === 0) p.quiz = [...answers];
    return {
      wrong: wrong.map((i) => ({
        question: i + 1,
        explanation: seniorQuiz[i].explanation,
      })),
    };
  }
  check(
    op === "ready" && (p.quiz || p.collectiveReview),
    "先に理解問題を完了してください。",
  );
  check(
    amount(d.pre) &&
      Array.isArray(d.curve) &&
      d.curve.length === 11 &&
      d.curve.every(amount),
    "単発回答と11個の条件表を完成してください。",
  );
  p.pre = d.pre;
  p.curve = [...d.curve];
  p.scheduleSummary = summarizeSchedule(p.curve);
  p.ready = true;
}
export function startPaired(people: Seat[], seed: number) {
  check(people.length === 100, "このプリセットには100席が必要です。");
  random(seed, "seats")
    .shuffle([...people])
    .forEach((p, i) => {
      p.group = p.origin = Math.floor(i / 5);
    });
  const roster = groups(people);
  aliases(roster, 0, random(seed, "colors-0"));
  const payRandom = random(seed, "pregame");
  for (const group of roster) {
    const chosen = group[payRandom.below(5)];
    const peers = group.filter((p) => p !== chosen);
    const peersTotal = peers.reduce((n, p) => n + p.pre!, 0);
    const index = peersTotal / 8;
    const lo = Math.floor(index),
      hi = Math.ceil(index);
    const conditional =
      chosen.curve![lo] +
      (index - lo) * (chosen.curve![hi] - chosen.curve![lo]);
    for (const p of group) {
      const v = p === chosen ? conditional : p.pre!;
      p.pregame = {
        conditional: p === chosen,
        amount: v,
        payoff: payoff(v, peersTotal + conditional),
      };
    }
  }
}
export type Swap = {
  round: number;
  group: number;
  partner: number;
  out: "L" | "M";
  incoming: "L" | "M";
  L: number;
  M: number;
  core: number[];
  sent: number;
  received: number;
};
export function swapPaired(
  people: Seat[],
  history: Row[],
  round: number,
  seed: number,
  last: Swap[],
) {
  const rng = random(seed, "swap-" + round);
  const roster = groups(people);
  const totals = new Map<number, number>();
  for (const row of history.filter(
    (r) => r.round >= round - 4 && r.round < round,
  ))
    totals.set(row.id, (totals.get(row.id) ?? 0) + row.amount!);
  const candidates = roster.map((group) => {
    const lowest = Math.min(...group.map((p) => totals.get(p.id)!));
    const tied = group.filter((p) => totals.get(p.id) === lowest);
    const L = tied[rng.below(tied.length)].id;
    const others = group.filter((p) => p.id !== L);
    const M = others[rng.below(4)].id;
    return { L, M, core: others.filter((p) => p.id !== M).map((p) => p.id) };
  });
  const partners = new Map(last.map((e) => [e.group, e.partner]));
  const order = roster.map((_, i) => i);
  do {
    rng.shuffle(order);
  } while (
    order.some((g, i) => i % 2 === 0 && partners.get(g) === order[i + 1])
  );
  const types = rng.shuffle([
    "LL",
    "LL",
    "LL",
    "LM",
    "LM",
    "LM",
    "LM",
    "MM",
    "MM",
    "MM",
  ]);
  const events: Swap[] = [];
  for (let i = 0; i < order.length; i++) {
    const group = order[i],
      partner = order[i ^ 1];
    const kinds = types[Math.floor(i / 2)];
    const out = kinds[i % 2] as "L" | "M",
      incoming = kinds[1 - (i % 2)] as "L" | "M";
    const candidatesHere = candidates[group];
    const sent = candidatesHere[out],
      received = candidates[partner][incoming];
    roster[group].find((p) => p.id === sent)!.group = partner;
    events.push({
      round,
      group,
      partner,
      out,
      incoming,
      ...candidatesHere,
      sent,
      received,
    });
  }
  aliases(groups(people), round === 9 ? 1 : 2, random(seed, "colors-" + round));
  return events;
}
export function settlePaired(
  people: Seat[],
  votes: Vote[],
  history: Row[],
  round: number,
) {
  const actual = new Map(votes.map((v) => [v.id, v]));
  const sources = new Map<number, Row["status"]>();
  const effective = people.map((p) => {
    const vote = actual.get(p.id);
    const connected = p.seenRound === round || !!vote;
    const auto =
      p.left ||
      (!!p.autoFrom &&
        round >= p.autoFrom &&
        (!p.returnRound || round < p.returnRound));
    p.offlineRounds = connected ? 0 : (p.offlineRounds ?? 0) + 1;
    if (p.returnRound && round >= p.returnRound) {
      delete p.autoFrom;
      delete p.returnRound;
    }
    if (p.offlineRounds >= 2 && !p.autoFrom) p.autoFrom = round + 1;
    if (vote) {
      sources.set(p.id, "active");
      return vote;
    }
    const prior = history.filter((r) => r.id === p.id && r.round >= round - 4);
    const value =
      auto && prior.length
        ? Math.round(prior.reduce((n, r) => n + r.amount!, 0) / prior.length)
        : (prior.at(-1)?.amount ?? 0);
    sources.set(p.id, p.left ? "withdrawn" : auto ? "automatic" : "timeout");
    return { id: p.id, amount: value, elapsed: 0 };
  });
  const byId = new Map(people.map((p) => [p.id, p]));
  return settle(people, effective, round).map((row) => {
    const p = byId.get(row.id)!;
    row.status = sources.get(row.id)!;
    row.island = null;
    row.connected = p.seenRound === round || actual.has(p.id);
    row.elapsed = actual.get(p.id)?.elapsed ?? null;
    if (forecastRounds.includes(round)) {
      const forecast = p.forecast?.round === round ? p.forecast : null;
      const otherMean = (row.feedback.total! - row.amount!) / 4;
      row.forecast = {
        value: forecast?.value ?? null,
        elapsed: forecast?.elapsed ?? null,
        otherMean,
        bonus: forecast && Math.abs(forecast.value - otherMean) <= 1 ? 5 : 0,
      };
    }
    return row;
  });
}
export function reward(p: Seat, history: Row[]) {
  const own = history.filter(
    (r) => r.id === p.id && r.round <= (p.leftAfter ?? 24),
  );
  const roundYen =
    own.reduce((n, r) => n + Math.round(r.feedback.score! * 10), 0) / 5;
  const forecastYen = own.reduce((n, r) => n + (r.forecast?.bonus ?? 0) * 2, 0);
  const preYen = (p.pregame?.payoff ?? 0) * 5;
  return {
    roundYen,
    preYen,
    forecastYen,
    yen: Math.round(roundYen + preYen + forecastYen),
  };
}
