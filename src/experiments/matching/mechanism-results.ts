import { assignRoles, pointsFor, type Design } from "./design";
import { comparisonFor, MECHANISMS } from "./engine";
import type { Market } from "./model";

export function studentReporting(market: Market) {
  const bots = new Set(market.bots);
  const students =
    market.result?.rows.filter((row) => !bots.has(row.applicant)) ?? [];
  return {
    truthful: students.filter((row) => row.truthful).length,
    students: students.length,
  };
}

export function resultsByMechanism(markets: Market[], design: Design) {
  const rows = MECHANISMS.map((mechanism) => ({
    mechanism,
    actual: { groups: 0, students: 0, points: 0, stable: 0 },
    replay: { groups: 0, students: 0, points: 0, stable: 0 },
  }));
  for (const market of markets) {
    if (!market.result) continue;
    const bots = new Set(market.bots);
    if (market.mechanism === "all") {
      const students = market.result.rows.filter(
        (row) => !bots.has(row.applicant),
      );
      for (const { mechanism, replay } of rows) {
        replay.groups++;
        replay.students += students.length;
        replay.stable += Number(
          market.result.summaries[mechanism].blockingCount === 0,
        );
        for (const student of students)
          replay.points += student.outcomes[mechanism].points;
      }
      continue;
    }
    const result = market.result;
    const students = result.rows.filter((row) => !bots.has(row.applicant));
    const groupDesign = assignRoles(design, market.roleOrder);
    const comparison = comparisonFor(market.mechanism, result, groupDesign);
    for (const { mechanism, actual, replay } of rows) {
      if (mechanism === market.mechanism) {
        actual.groups++;
        actual.students += students.length;
        actual.stable += Number(!result.blocking.length);
        for (const student of students) actual.points += student.points;
      }
      if (!comparison) continue;
      const outcome = comparison[mechanism];
      replay.groups++;
      replay.students += students.length;
      replay.stable += Number(outcome.stable);
      for (const { applicant } of students)
        replay.points += pointsFor(
          groupDesign,
          applicant,
          outcome.hires[applicant - 1],
        );
    }
  }
  return rows;
}
