import { idHeader } from "@/lib/entry-fields";
import { csv } from "@/experiments/double-auction/lib/csv";
import type { rawRows } from "./views";
import {
  isMemoV3,
  memoAnswerSeconds,
  memoScoring,
  showsMemoHistory,
  type Settings,
} from "./settings";

export function exportSettings(settings: Settings) {
  return isMemoV3(settings)
    ? {
        ...settings,
        memoAnswerSeconds: memoAnswerSeconds(settings),
        memoScoring: memoScoring(settings),
        memoShowHistory: showsMemoHistory(settings),
      }
    : settings;
}

type RecordRow = ReturnType<typeof rawRows>[number] & {
  heartbeatGap: boolean | null;
};
// Explicit column order also provides a header for exports before the first round.
const standardFields: (keyof RecordRow)[] = [
  "room",
  "group",
  "round",
  "id",
  "side",
  "position",
  "opponent",
  "choice",
  "opponentChoice",
  "pay",
  "opponentPay",
  "total",
  "status",
  "openedAt",
  "deadline",
  "closedAt",
  "seenAt",
  "submittedAt",
  "opponentSubmittedAt",
  "heartbeatGap",
];
export function responsesCsv(
  rows: RecordRow[],
  header = true,
  slider = rows.some((row) => row.demand !== undefined),
  memo = rows.some((row) => row.block !== undefined),
  neighbors = rows.some((row) => row.ringSeat !== undefined),
  identities?: ReadonlyMap<
    string,
    { studentId: string; nickname: string | null }
  >,
) {
  const fields: (keyof RecordRow)[] = slider
    ? [...standardFields, "demand", "opponentDemand", "submissionSource"]
    : memo
      ? [
          ...standardFields,
          "block",
          "blockRound",
          "groupSize",
          "initialChoice",
          "eligible",
          "timedOut",
          "carriedChoice",
          "feedbackServedAt",
          ...(neighbors
            ? (["scoringStatus", "ringSeat", "neighborChoices"] as const)
            : ([
                "feedbackHare",
                "feedbackGroupSize",
                "feedbackHistory",
                "feedbackPriorPay",
                "memoAnswerSeconds",
                "memoScoring",
                "memoShowHistory",
              ] as const)),
        ]
      : standardFields;
  const values = rows.map((row) =>
    fields.map((field) =>
      field === "feedbackHistory" || field === "neighborChoices"
        ? JSON.stringify(row[field])
        : row[field],
    ),
  );
  const headers: string[] = [...fields];
  if (identities) {
    headers.push(
      idHeader(identities.values().next().value?.studentId),
      "nickname",
    );
    rows.forEach(({ id }, index) => {
      const person = identities.get(id);
      values[index].push(person?.studentId ?? "", person?.nickname ?? "");
    });
  }
  return header ? csv([headers, ...values], true) : csv(values, true).slice(1);
}
