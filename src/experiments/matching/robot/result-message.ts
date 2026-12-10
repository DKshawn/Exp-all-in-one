import { translator, type UiLanguage } from "@/lib/ui-language";
import type { CandidateCard, CutoffChoice } from "./market";
import type { WordingContext } from "./tasks";

type RoundChoice = {
  candidates: readonly Pick<CandidateCard, "id" | "value">[];
  acceptedIds: readonly string[];
};

function describeChoice(
  { candidates, acceptedIds }: RoundChoice,
  t: ReturnType<typeof translator>,
) {
  if (acceptedIds.length === 0)
    return t(
      "あなたは全員を断り、",
      "您拒绝了全部候选人，",
      "You declined all applicants and ",
    );
  if (acceptedIds.length === candidates.length)
    return t(
      "あなたは全員を受け入れ、",
      "您接受了全部候选人，",
      "You accepted all applicants and ",
    );

  const accepted = new Set(acceptedIds);
  const acceptedScores: number[] = [];
  const declinedScores: number[] = [];
  for (const candidate of candidates) {
    const scores = accepted.has(candidate.id) ? acceptedScores : declinedScores;
    scores.push(candidate.value);
  }
  const lowestAccepted = Math.min(...acceptedScores);
  const highestDeclined = Math.max(...declinedScores);
  if (highestDeclined < lowestAccepted)
    return t(
      `あなたは${highestDeclined}～${lowestAccepted}点の間に基準点を設置し、`,
      `您把分数线设在 ${highestDeclined} 分和 ${lowestAccepted} 分之间，`,
      `You set the cutoff between ${highestDeclined} and ${lowestAccepted} points and `,
    );
  if (highestDeclined === lowestAccepted)
    return t(
      `あなたは${lowestAccepted}点の応募者の一部を受け入れ、`,
      `您接受了部分 ${lowestAccepted} 分的候选人，`,
      `You accepted some of the applicants with a score of ${lowestAccepted} and `,
    );

  // A free-form list can include a lower score while declining a higher one.
  return t(
    `あなたは${acceptedIds.length}人を受入可能欄に入れ、`,
    `您将 ${acceptedIds.length} 人列入可接受名单，`,
    `You listed ${acceptedIds.length} ${acceptedIds.length === 1 ? "applicant" : "applicants"} as acceptable and `,
  );
}

export function roundResultMessage(
  candidates: RoundChoice["candidates"],
  result: {
    acceptedIds: readonly string[];
    matchedId: string | null;
    payoff: number;
    cutoff?: CutoffChoice;
  },
  context: WordingContext,
  language: UiLanguage,
) {
  const t = translator(language);
  const job = context === "job";
  const { payoff } = result;
  const outcome =
    result.matchedId === null
      ? t(
          job
            ? "結果、誰も採用できませんでした。"
            : "結果、誰とも組になりませんでした。",
          job ? "最终未能录用任何人。" : "最终未能与任何人匹配。",
          job ? "did not hire anyone." : "did not match with anyone.",
        )
      : t(
          job
            ? `結果、${payoff}点の応募者を採用できました。`
            : `結果、${payoff}点の応募者と組になりました。`,
          job
            ? `最终录用了一名评分为 ${payoff} 分的应聘者。`
            : `最终与一名评分为 ${payoff} 分的申请者匹配。`,
          job
            ? `hired an applicant with a score of ${payoff}.`
            : `matched with an applicant with a score of ${payoff}.`,
        );
  return (
    (typeof result.cutoff === "number"
      ? t(
          `あなたは基準点を${result.cutoff}点に設定し、`,
          `您把分数线设为 ${result.cutoff} 分，`,
          `You set the cutoff to ${result.cutoff} points and `,
        )
      : describeChoice({ candidates, acceptedIds: result.acceptedIds }, t)) +
    outcome
  );
}
