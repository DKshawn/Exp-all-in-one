import type { View } from "../model";
import { getPeriod1Quiz, getPeriod2Quiz } from "../robot/tasks";
import { methodFor } from "../study";

export function matchingDecisionView(view: View) {
  if (view.role !== "student") return view;
  if (view.variant === "robot") {
    const p = view.participant;
    const quizQuestion =
      p.stage === "quiz_p1"
        ? getPeriod1Quiz({
            locale: "en",
            context: p.context,
            totalRounds: p.totalRounds,
            baseYenPerPoint: p.baseYenPerPoint,
            periodFormat: p.period1Format,
          })[p.quizIndex]
        : p.stage === "quiz_p2"
          ? getPeriod2Quiz({
              locale: "en",
              context: p.context,
              totalRounds: p.totalRounds,
              baseYenPerPoint: p.baseYenPerPoint,
              periodFormat: p.period2Format,
            })[p.quizIndex]
          : undefined;
    return {
      ...view,
      participant: {
        ...p,
        decisionContext: {
          quiz: quizQuestion
            ? {
                id: quizQuestion.id,
                kind: quizQuestion.kind,
                prompt: quizQuestion.prompt,
                ...(quizQuestion.kind === "choice"
                  ? { options: quizQuestion.options }
                  : { labels: quizQuestion.labels }),
                explanation: p.quizWrong ? quizQuestion.explanation : undefined,
              }
            : undefined,
        },
      },
    };
  }
  return {
    ...view,
    decisionContext: { mechanism: view.study && methodFor(view.study) },
  };
}
