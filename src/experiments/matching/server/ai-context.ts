import type { View } from "../model";
import { KEEPS } from "../robot/market";
import {
  BINARY_OPTIONS,
  EG6_OPTIONS,
  localizedQuizQuestions,
} from "../robot/tasks";
import { methodFor } from "../study";
import { translator } from "@/lib/ui-language";

export function matchingDecisionView(view: View) {
  if (view.role !== "student") return view;
  if (view.variant === "robot") {
    const p = view.participant;
    const current =
      p.stage === "quiz"
        ? p.protocolVersion === 1
          ? {
              prompt:
                "You keep the top 25% of eight candidates. How many are acceptable, and how many points does a vacancy earn?",
              options: [
                "4 applicants, 0 points",
                "2 applicants, 0 points",
                "2 applicants, 50 points",
              ],
            }
          : localizedQuizQuestions(
              {
                hasShort: p.structures.includes("short"),
                listLength: p.listLength,
                opponents: p.company ? "students" : "robots",
              },
              translator("en"),
            )[p.quizIndex]
        : undefined;
    return {
      ...view,
      participant: {
        ...p,
        decisionContext: {
          cutoffs: KEEPS,
          quiz: current && {
            prompt: current.prompt,
            options: current.options,
            hint: p.quizWrong && "hint" in current ? current.hint : undefined,
          },
          lotteries: p.riskTask?.mode === "eg6" ? EG6_OPTIONS : BINARY_OPTIONS,
        },
      },
    };
  }
  return {
    ...view,
    decisionContext: { mechanism: view.study && methodFor(view.study) },
  };
}
