import type { Clock, Seat } from "../rules";

export function latestQuizScore(p: Seat, answers: number[]) {
  // Paired attempts are already stored in canonical order. Professor rooms
  // persist only accepted answers. A demo skip or class review is not a quiz.
  const attempt = p.quizAttempts?.at(-1) ?? p.quiz;
  if (!attempt || p.robot) return null;
  if (attempt.length !== answers.length) return null;
  return {
    correct: answers.filter((value, i) => value === attempt[i]).length,
    total: answers.length,
  };
}

export function roundProgress(p: Seat, clock: Clock, status?: string) {
  const { round, phase } = clock;
  if (phase === "countdown") return { stage: "countdown" };
  if (phase === "notice") return { stage: "notice", round };
  if (phase === "forecast")
    return {
      stage: p.forecast?.round === round ? "forecastSubmitted" : "forecast",
      round,
    };
  if (phase === "feedback")
    return { stage: status === "active" ? "feedback" : status, round };
  if (status === "active") return { stage: "submitted", round };
  if (
    p.autoFrom &&
    round >= p.autoFrom &&
    (!p.returnRound || round < p.returnRound)
  )
    return { stage: "automatic", round };
  return { stage: "decision", round };
}
