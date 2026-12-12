import type { Condition, StudyAssignment } from "./paired";
import type { Row, Seat } from "./rules";
import { studyWindows } from "./protocol";

// Descriptive estimates only. Keep the pair and the original assignment for inference.
const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const difference = (a: number | null, b: number | null) =>
  a === null || b === null ? null : a - b;
function activeZeros(rows: Row[]) {
  return rows.filter((r) => r.status === "active" && r.amount === 0).length;
}
function repeatedZero(rows: Row[]) {
  const observed = activeZeros(rows);
  if (observed >= 2) return true;
  const missing = rows.filter((r) => r.status !== "active").length;
  return observed + missing >= 2 ? null : false;
}
function prediction(row: Row, curve: Seat["curve"]) {
  const forecast = row.forecast?.value ?? null;
  const x = (forecast ?? 0) / 2,
    low = Math.floor(x);
  const predicted =
    forecast === null || !curve
      ? null
      : curve[low] + (x - low) * (curve[Math.ceil(x)] - curve[low]);
  return {
    round: row.round,
    forecast,
    predicted,
    deviation:
      row.status === "active" ? difference(row.amount, predicted) : null,
  };
}
type GroupResult = ReturnType<typeof groupResult>;
type Lookup = (id: number, rounds: readonly number[]) => Row[];
function groupResult(
  e: StudyAssignment,
  w: (typeof studyWindows)[number],
  lookup: Lookup,
  curves: Map<number, Seat["curve"]>,
  lateReady: boolean,
) {
  const before = [e.L, e.M, ...e.core].flatMap((id) => lookup(id, w.baseline));
  const singleRepeatedZero =
    before.every((r) => r.status === "active") &&
    e.activeZeros[e.L] >= 2 &&
    [e.M, ...e.core].every((id) => e.activeZeros[id] < 2);
  const members = e.core.map((id) => {
    const baseline = lookup(id, w.baseline);
    const response = lookup(id, w.response);
    const eligible =
      baseline.every((r) => r.status === "active" && r.amount! > 0) &&
      mean(baseline.map((r) => r.amount!))! > 4;
    const converted = eligible ? repeatedZero(response) : false;
    const wideEligible = mean(baseline.map((r) => r.amount!))! > 4;
    const predictions = lookup(id, [
      w.exchange - 1,
      w.exchange,
      w.exchange + 3,
    ]).map((row) => prediction(row, curves.get(id)));
    return {
      id,
      eligible,
      converted,
      ...(w.exchange === 9 && lateReady
        ? {
            anyZero9To16: wideEligible
              ? activeZeros(
                  lookup(id, [w.exchange, ...w.response, ...w.late]),
                ) > 0
              : null,
          }
        : {}),
      persists:
        lateReady && converted === true
          ? repeatedZero(lookup(id, w.late))
          : null,
      predictions,
      deviationChange: difference(
        predictions[2].deviation,
        predictions[0].deviation,
      ),
    };
  });
  const avg = (rounds: readonly number[], onlyActive = false) =>
    mean(
      e.core
        .flatMap((id) => lookup(id, rounds))
        .filter((r) => !onlyActive || r.status === "active")
        .map((r) => r.amount!),
    );
  const eligible = members.filter((m) => m.eligible).length;
  const lower = members.filter((m) => m.converted === true).length;
  const unknown = members.filter((m) => m.converted === null).length;
  const base = avg(w.baseline);
  return {
    group: e.group,
    partner: e.partner,
    condition: e.condition,
    singleRepeatedZero,
    members,
    baseline: base,
    immediateChange: difference(avg([w.exchange]), base),
    change: difference(avg(w.response), base),
    activeOnlyChange: difference(avg(w.response, true), avg(w.baseline, true)),
    eligible,
    newZeros: unknown ? null : lower,
    unknown,
    lower,
    upper: lower + unknown,
    rate: eligible && !unknown ? lower / eligible : null,
    deviationChange: mean(
      members.flatMap((m) =>
        m.deviationChange === null ? [] : [m.deviationChange],
      ),
    ),
    lateChange: lateReady ? difference(avg(w.late), base) : null,
    persistenceUnknown: lateReady
      ? members.filter((m) => m.converted === true && m.persists === null)
          .length
      : null,
    persistentZeros: lateReady
      ? members.filter((m) => m.persists === true).length
      : null,
  };
}

type Measure =
  | "change"
  | "activeOnlyChange"
  | "newZeros"
  | "lower"
  | "upper"
  | "lateChange"
  | "immediateChange"
  | "deviationChange";
function byCondition(groups: GroupResult[], measure: Measure) {
  const value = (cell: Condition) => {
    const rows = groups.filter((g) => g.condition === cell);
    // Do not silently drop a group with an undetermined transition count.
    if (measure === "newZeros" && rows.some((g) => g.newZeros === null))
      return null;
    return mean(rows.flatMap((g) => (g[measure] === null ? [] : [g[measure]])));
  };
  return {
    LL: value("LL"),
    LM: value("LM"),
    ML: value("ML"),
    MM: value("MM"),
    C: value("C"),
  };
}
function contrast(c: ReturnType<typeof byCondition>) {
  const incomingM = difference(c.LM, c.MM),
    incomingL = difference(c.LL, c.ML);
  const exchange = [c.LL, c.LM, c.ML, c.MM];
  return {
    cells: c,
    incomingM,
    incomingL,
    outgoing:
      incomingM === null || incomingL === null
        ? null
        : (incomingM + incomingL) / 2,
    vsFixed: exchange.every((x) => x !== null)
      ? difference(mean(exchange), c.C)
      : null,
  };
}
function summarize(groups: GroupResult[]) {
  const onlyL = groups.filter((g) => g.singleRepeatedZero);
  const low = byCondition(groups, "lower"),
    high = byCondition(groups, "upper");
  return {
    contribution: contrast(byCondition(groups, "change")),
    activeOnly: contrast(byCondition(groups, "activeOnlyChange")),
    immediate: contrast(byCondition(groups, "immediateChange")),
    newZeros: {
      ...contrast(byCondition(groups, "newZeros")),
      onlyL: {
        groups: Object.fromEntries(
          (["LL", "LM", "ML", "MM", "C"] as const).map((cell) => [
            cell,
            onlyL.filter((g) => g.condition === cell).length,
          ]),
        ),
        ...contrast(byCondition(onlyL, "newZeros")),
      },
      cellBounds: { lower: low, upper: high },
      bounds: {
        lower: contrast({ ...low, MM: high.MM, ML: high.ML }).outgoing,
        upper: contrast({ ...high, MM: low.MM, ML: low.ML }).outgoing,
      },
    },
    predictionDeviation: contrast(byCondition(groups, "deviationChange")),
    late: contrast(byCondition(groups, "lateChange")),
  };
}

export function studyOutcomes(
  assignments: StudyAssignment[],
  rows: Row[],
  people: Seat[],
  size: number,
) {
  const curves = new Map(people.map((p) => [p.id, p.curve]));
  const index = new Map(rows.map((row) => [row.round * size + row.id, row]));
  const lookup: Lookup = (id, rounds) =>
    rounds.map((n) => index.get(n * size + id)!);
  const last = rows.at(-1)?.round ?? 0;
  return studyWindows.map((w) => {
    const events = assignments.filter((e) => e.round === w.exchange);
    const complete = events.length === size / 5 && last >= w.response[2];
    const lateReady = last >= w.late[3];
    const groups = complete
      ? events.map((e) => groupResult(e, w, lookup, curves, lateReady))
      : [];
    return {
      exchange: w.exchange,
      complete,
      lateReady,
      groups,
      estimates: complete && size >= 100 ? summarize(groups) : null,
    };
  });
}
