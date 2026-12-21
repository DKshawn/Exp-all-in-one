import { createHash } from "node:crypto";
import { StudyRandom } from "./random";
import {
  drawExchanges,
  lettersFor,
  recordDisplays,
  type Visibility,
  type Exchange,
} from "./exchange";
import {
  forecastRounds,
  integratedSizes,
  fixedGroupCount,
  pilotTotal,
  pilotProtocol,
  maxParticipants,
  minReady,
  maxSeats,
  waitingYen,
} from "./protocol";
import { seniorQuiz, seniorQuizFor } from "./server/paired-content";
import { defaultAlpha } from "./allocation";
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
export function quizOrder(seed: number, id: number) {
  const rng = random(seed, "questions-" + id);
  return seniorQuiz.map((q) =>
    q.options ? rng.shuffle(q.options.map((_, i) => i)) : null,
  );
}
export function questionsFor(p: Seat, alpha = defaultAlpha) {
  return seniorQuizFor(alpha).map(({ question, options }, i) => ({
    question,
    options: p.quizOrder?.[i]?.map((j) => options![j]) ?? options,
  }));
}
export function preparePaired(
  p: Seat,
  op: string,
  d: Record<string, unknown>,
  alpha = defaultAlpha,
) {
  check(!p.ready && !p.left, "準備は終了しています。");
  if (op === "quiz") {
    const questions = seniorQuizFor(alpha);
    const answers = d.quiz;
    check(
      !p.quiz &&
        Array.isArray(answers) &&
        answers.length === questions.length &&
        questions.every(({ options }, i) => {
          const value = answers[i];
          return options
            ? Number.isInteger(value) && value >= 0 && value < options.length
            : Number.isFinite(value) && value >= 0;
        }),
      "全問に回答してください。",
    );
    const canonical = answers.map((v, i) => p.quizOrder?.[i]?.[v] ?? v);
    const wrong = questions.flatMap((q, i) =>
      canonical[i] === q.correct ? [] : [i],
    );
    (p.quizAttempts ??= []).push(canonical);
    if (wrong.length === 0) p.quiz = canonical;
    return {
      wrong: wrong.map((i) => ({
        question: i + 1,
        explanation: questions[i].explanation,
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
// Draw each phase independently so reloading a room never changes robot play.
export function pilotActions(
  seed: number,
  phase: "forecast" | "open",
  round: number,
  ids: number[],
) {
  const rng = random(seed, `pilot-${phase}-${round}`);
  return ids.map((id) => ({ id, value: rng.below(21) }));
}

export function pilotRobots(roster: Seat[], seed: number): Seat[] {
  const humans = roster.filter((p) => p.ready && !p.left && !p.robot).length;
  check(humans > 0, "事前課題を終えた参加者が1人以上必要です。");
  const rng = random(seed, "pilot-pre");
  const firstId = roster.reduce((max, p) => Math.max(max, p.id + 1), 0);
  return Array.from({ length: pilotTotal(humans) - humans }, (_, i) => ({
    id: firstId + i,
    robot: true,
    consent: null,
    accepted: null,
    left: false,
    ready: true,
    practiceRounds: [],
    practiceReviewed: 0,
    pre: rng.below(21),
    curve: Array.from({ length: 11 }, () => rng.below(21)),
  }));
}

export type Design = Visibility | "legacy" | "fixed" | "pilot";
export function startPaired(
  all: Seat[],
  seed: number,
  design: Design = "visible",
  alpha = defaultAlpha,
) {
  const pilot = design === "pilot";
  const revised = pilot || design === "visible" || design === "hidden";
  let people = all;
  if (pilot) {
    for (const p of all) if (!p.ready || p.left) p.waiting = "incomplete";
    people = all.filter((p) => !p.waiting);
    const humans = people.filter((p) => !p.robot).length;
    check(
      humans > 0 &&
        people.length === pilotTotal(humans) &&
        people.length <= maxParticipants(pilotProtocol),
      "参加者とロボットの人数を確認してください。",
    );
  } else if (revised) {
    const ready = all.filter((p) => p.ready && !p.left);
    check(
      ready.length >= minReady && ready.length <= maxSeats,
      "事前課題を終えた参加者が70〜100人必要です。",
    );
    const waiting = new Set(
      random(seed, "waiting")
        .shuffle([...ready])
        .slice(0, ready.length % 5),
    );
    for (const p of all) {
      if (!p.ready || p.left) p.waiting = "incomplete";
      else if (waiting.has(p)) p.waiting = "remainder";
    }
    people = all.filter((p) => !p.waiting);
  } else {
    check(
      design === "fixed"
        ? integratedSizes.some((n) => n === people.length)
        : people.length === 100,
      "このプリセットの定員を確認してください。",
    );
  }
  const shuffled = random(seed, "seats").shuffle([...people]);
  if (pilot && people.some((p) => p.robot)) {
    // Deal people first, then fill the remaining seats evenly across random groups.
    const order = random(seed, "pilot-groups").shuffle(
      Array.from({ length: people.length / 5 }, (_, i) => i),
    );
    shuffled.sort((a, b) => Number(!!a.robot) - Number(!!b.robot));
    shuffled.forEach((p, i) => {
      p.group = p.origin = order[i % order.length];
    });
  } else {
    shuffled.forEach((p, i) => {
      p.group = p.origin = Math.floor(i / 5);
    });
  }
  const roster = groups(people);
  aliases(roster, 0, random(seed, "colors-0"));
  if (revised) {
    const rng = random(seed, "letters-0");
    for (const group of roster)
      for (const p of group) p.letters = lettersFor(p, group, rng);
  }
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
        payoff: payoff(v, peersTotal + conditional, alpha),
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
export type Condition = "LL" | "LM" | "ML" | "MM" | "C";
type Fixed = Omit<
  Swap,
  "partner" | "out" | "incoming" | "sent" | "received"
> & {
  partner: null;
  out: null;
  incoming: null;
  sent: null;
  received: null;
};
export type StudyAssignment = (Swap | Fixed) & {
  condition: Condition;
  block: number | null;
  baselineMean: number;
  lowestTies: number[];
  candidateGap: number;
  activeZeros: Record<number, number>;
};
export type SwapRecord = Swap | StudyAssignment | Exchange;

// Only the first draw is stratified. Pair across blocks after taking out C.
function drawControls(means: number[], rng: StudyRandom) {
  const controls = new Set<number>();
  const blocks = new Map<number, number>();
  const n = means.length;
  const count = fixedGroupCount(n * 5);
  if (count) {
    const ranked = rng
      .shuffle(means.map((_, g) => g))
      .sort((a, b) => means[a] - means[b]);
    const width = n / count;
    for (let i = 0; i < count; i++) {
      const block = ranked.slice(i * width, (i + 1) * width);
      block.forEach((g) => blocks.set(g, i));
      controls.add(block[rng.below(width)]);
    }
  }
  return { controls, blocks };
}
function exchangeTypes(pairs: number, rng: StudyRandom) {
  // Two pairs in a pilot cannot represent all four cells at once.
  if (pairs === 2)
    return rng.below(2) ? ["LM", "LM"] : rng.shuffle(["LL", "MM"]);
  check(pairs === 8 || pairs === 12, "交換ペア数が無効です。");
  return rng.shuffle(
    Array.from({ length: pairs }, (_, i) =>
      i < pairs / 4 ? "LL" : i < (3 * pairs) / 4 ? "LM" : "MM",
    ),
  );
}

export function swapPaired(
  people: Seat[],
  history: Row[],
  round: number,
  seed: number,
  last: SwapRecord[],
  design: Design = "visible",
): SwapRecord[] {
  const integrated = design === "fixed";
  const pilot = design === "pilot";
  const revised = pilot || design === "visible" || design === "hidden";
  const rng = random(seed, "swap-" + round);
  const roster = groups(people);
  const totals = new Map<number, number>();
  const zeros = new Map<number, number>();
  const baseline = history.filter(
    (r) => r.round >= round - 4 && r.round < round,
  );
  if (integrated || revised) {
    check(
      (pilot
        ? people.length >= 10 &&
          people.length % 10 === 0 &&
          people.length <= maxParticipants(pilotProtocol)
        : revised
          ? people.length >= minReady &&
            people.length <= maxSeats &&
            people.length % 5 === 0
          : integratedSizes.some((n) => n === people.length)) &&
        (round === 9 || round === 17) &&
        baseline.length === people.length * 4 &&
        baseline.every((r) => r.amount !== null) &&
        roster.every((g) => g.length === 5),
      "交換前の記録が不足しています。",
    );
  }
  for (const row of baseline) {
    totals.set(row.id, (totals.get(row.id) ?? 0) + row.amount!);
    if (row.amount === 0 && row.status === "active")
      zeros.set(row.id, (zeros.get(row.id) ?? 0) + 1);
  }
  const candidates = roster.map((group) => {
    const lowest = Math.min(...group.map((p) => totals.get(p.id)!));
    const tied = group.filter((p) => totals.get(p.id) === lowest);
    const L = tied[rng.below(tied.length)].id;
    const others = group.filter((p) => p.id !== L);
    const M = others[rng.below(4)].id;
    return { L, M, core: others.filter((p) => p.id !== M).map((p) => p.id) };
  });
  const partners = new Map(last.map((e) => [e.group, e.partner]));
  if (revised) {
    check(
      round === 9 ||
        (partners.size === roster.length && last.every((e) => e.round === 9)),
      "初回の割付が確認できません。",
    );
    // A ten-seat pilot has only one possible pair, including at round 17.
    const events = drawExchanges(
      candidates,
      round,
      pilot && roster.length === 2 ? new Map() : partners,
      rng,
    );
    for (const e of events) {
      const mover = roster[e.group].find((p) => p.id === e.sent)!;
      mover.group = e.partner;
      if (design !== "hidden") mover.label = round === 9 ? "紫" : "紺";
    }
    const after = groups(people);
    if (design === "hidden")
      aliases(after, round === 9 ? 1 : 2, random(seed, "colors-" + round));
    recordDisplays(
      events,
      roster,
      after,
      baseline.filter((r) => r.round === round - 1),
      pilot ? "visible" : design,
      random(seed, "letters-" + round),
    );
    return events;
  }
  const means = roster.map(
    (group) => group.reduce((s, p) => s + totals.get(p.id)!, 0) / 20,
  );
  const controls = new Set<number>(),
    blocks = new Map<number, number | null>();
  if (integrated) {
    if (round === 9) {
      const initial = drawControls(means, random(seed, "controls"));
      initial.controls.forEach((g) => controls.add(g));
      initial.blocks.forEach((b, g) => blocks.set(g, b));
    } else {
      check(
        last.length === roster.length &&
          last.every((e) => e.round === 9 && "condition" in e),
        "初回の割付が確認できません。",
      );
      for (const e of last)
        if ("condition" in e) {
          if (e.condition === "C") controls.add(e.group);
          blocks.set(e.group, e.block);
        }
    }
  }
  const order = roster.map((_, i) => i).filter((g) => !controls.has(g));
  check(order.length >= 4 && order.length % 2 === 0, "交換ペア数が無効です。");
  do {
    rng.shuffle(order);
  } while (
    order.some((g, i) => i % 2 === 0 && partners.get(g) === order[i + 1])
  );
  const types = integrated
    ? exchangeTypes(order.length / 2, rng)
    : rng.shuffle(["LL", "LL", "LL", "LM", "LM", "LM", "LM", "MM", "MM", "MM"]);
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
  // A random permutation of both partners also randomizes the LM orientation.
  aliases(groups(people), round === 9 ? 1 : 2, random(seed, "colors-" + round));
  if (!integrated) return events;
  const fixed: Fixed[] = Array.from(controls, (group) => ({
    group,
    round,
    ...candidates[group],
    partner: null,
    out: null,
    incoming: null,
    sent: null,
    received: null,
  }));
  const assignments: StudyAssignment[] = [...events, ...fixed].map((e) => {
    const condition =
      e.partner === null ? "C" : (`${e.out}${e.incoming}` as Condition);
    const members = roster[e.group];
    return {
      ...e,
      condition,
      block: blocks.get(e.group) ?? null,
      baselineMean: means[e.group],
      lowestTies: members
        .filter((p) => totals.get(p.id) === totals.get(e.L))
        .map((p) => p.id),
      candidateGap: (totals.get(e.M)! - totals.get(e.L)!) / 4,
      activeZeros: Object.fromEntries(
        members.map((p) => [p.id, zeros.get(p.id) ?? 0]),
      ),
    };
  });
  assignments.sort((a, b) => a.group - b.group);
  for (const p of people) p.arm = assignments[p.group!].condition;
  return assignments;
}
export function settlePaired(
  people: Seat[],
  votes: Vote[],
  history: Row[],
  round: number,
  alpha = defaultAlpha,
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
  return settle(people, effective, round, alpha).map((row) => {
    const p = byId.get(row.id)!;
    if (p.robot) row.robot = true;
    if (p.letters) row.letters = { ...p.letters };
    row.status = sources.get(row.id)!;
    row.island = null;
    row.connected = !p.robot && (p.seenRound === round || actual.has(p.id));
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
export type PilotPayment = ReturnType<typeof pilotReward>;
export const pilotPaymentPlan = "pilot-v1";
export function pilotReward(p: Seat, history: Row[]) {
  const own = history.filter(
    (r) => r.id === p.id && !r.robot && r.round <= (p.leftAfter ?? 24),
  );
  // 1/800 point resolution includes interpolation. Keep quarter-yen conversions exact.
  const scoreUnits = own.reduce(
    (n, r) => n + Math.round(r.feedback.score! * 800),
    0,
  );
  const preUnits = Math.round((p.pregame?.payoff ?? 0) * 800);
  const hits = own.filter((r) => r.forecast && r.forecast.bonus > 0).length;
  const forecastYen = hits * 10;
  const units = scoreUnits + preUnits * 4 + forecastYen * 3200;
  const paymentUnits = Math.min(4, Math.ceil((units * 12) / (3200 * 1280)));
  return {
    paymentPlan: pilotPaymentPlan,
    roundPoints: scoreUnits / 800,
    roundYen: scoreUnits / 3200,
    preYen: preUnits / 800,
    preQuestion: p.pregame ? (p.pregame.conditional ? 2 : 1) : null,
    hits,
    forecastYen,
    rawYen: units / 3200,
    paymentUnits,
    yen: Math.round((paymentUnits * 1280) / 12),
  };
}

export function reward(p: Seat, history: Row[], plan?: string) {
  if (plan === pilotPaymentPlan) return pilotReward(p, history);
  if (p.waiting) {
    const fixedYen = p.waiting === "remainder" ? waitingYen : 0;
    return { roundYen: 0, preYen: 0, forecastYen: 0, fixedYen, yen: fixedYen };
  }
  const own = history.filter(
    (r) => r.id === p.id && r.round <= (p.leftAfter ?? 24),
  );
  // The smallest score is a multiple of 1/800 (1/8 point × 0.01).
  // Accumulate integer units so only the combined yen payment is rounded.
  const scale = 800;
  const roundUnits = own.reduce(
    (n, r) => n + Math.round(r.feedback.score! * scale) * 2,
    0,
  );
  const forecastYen = own.reduce((n, r) => n + (r.forecast?.bonus ?? 0) * 2, 0);
  const preUnits = Math.round((p.pregame?.payoff ?? 0) * scale) * 5;
  return {
    roundYen: roundUnits / scale,
    preYen: preUnits / scale,
    forecastYen,
    yen: Math.round((roundUnits + preUnits) / scale) + forecastYen,
  };
}
