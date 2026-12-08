const system = `You are one of five participants in a public goods game. Each round you have 20 points. Choose an integer contribution from 0 through 20. You keep unspent points and earn 0.4 times the sum contributed by all five group members. Decisions are simultaneous. Use only your own previous feedback. Group composition may change after round 8. Return a choice and a short reason. For pre-game decisions, "choice" is the single unconditional contribution (null when disabled), and "curve" is the list of 11 contributions for the other four members' average contributions 0, 2, ..., 20 (empty when disabled). For a regular round or practice, return one integer choice. Use action "wait" only if you intend to abstain.`;

function schema(preparation) {
  const properties = {
    action: { type: "string", enum: ["choose", "wait"] },
    choice: { type: ["integer", "null"] },
    ...(preparation
      ? { curve: { type: "array", items: { type: "integer" } } }
      : {}),
    reason: { type: "string" },
  };
  return {
    type: "json_schema",
    json_schema: {
      name: preparation ? "pgg_pre_game_contributions" : "pgg_contribution",
      strict: true,
      schema: {
        type: "object",
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      },
    },
  };
}

const amount = (value) => Number.isInteger(value) && value >= 0 && value <= 20;

export const pggAdapter = {
  isComplete: (state) => state.phase === "done",
  automatic(state) {
    if (state.phase !== "lobby" || state.paused) return;
    if (state.stage === "practiceFeedback")
      return { op: "practiceNext", round: state.practiceRound };
    if (state.stage === "quiz")
      return {
        op: "quiz",
        quiz: state.quizCases.map(
          ({ own, others }) => (200 - 10 * own + 4 * (own + others)) / 10,
        ),
      };
  },
  isActive(state) {
    return (
      !state.paused &&
      ((state.phase === "open" && state.ready && !state.submitted) ||
        (state.phase === "lobby" && ["practice", "pre"].includes(state.stage)))
    );
  },
  key(state) {
    return `${state.phase}:${state.round}:${state.stage ?? ""}:${state.practiceRound ?? ""}`;
  },
  position(state) {
    return {
      round: state.round || state.practiceRound,
      decisionStage: state.stage ?? state.phase,
    };
  },
  target: () => null,
  selectedOption: (_state, choice) => String(choice),
  request(state) {
    const pre = state.stage === "pre";
    return {
      prompt: {
        system,
        observation: {
          variant: "practice",
          task: state.stage ?? "round",
          round: state.round || state.practiceRound,
          rounds: state.rounds,
          groupChanged: state.showRegroupNotice,
          lastGroupFeedback: state.feedback,
          practiceHistory: state.practiceRounds,
          practicePeersTotal:
            state.stage === "practice" ? state.practiceOthers : undefined,
          ...(pre
            ? { single: state.single, conditional: state.conditional }
            : {}),
        },
      },
      schema: schema(pre),
    };
  },
  classify(decision, observed, latest) {
    const skip = (skipReason) => ({ action: null, skipReason });
    if (!this.isActive(latest) || this.key(observed) !== this.key(latest))
      return skip("state_changed");
    if (decision?.action !== "choose" || typeof decision.reason !== "string")
      return skip("invalid_decision");
    if (latest.stage === "pre") {
      const { choice, curve } = decision;
      if (
        (latest.single ? !amount(choice) : choice !== null) ||
        !Array.isArray(curve) ||
        curve.length !== (latest.conditional ? 11 : 0) ||
        !curve.every(amount)
      )
        return skip("invalid_decision");
      return { action: { op: "ready", pre: choice, curve }, skipReason: null };
    }
    if (!amount(decision.choice)) return skip("invalid_decision");
    return {
      action:
        latest.stage === "practice"
          ? {
              op: "practiceRound",
              round: latest.practiceRound,
              value: decision.choice,
            }
          : { op: "vote", round: latest.round, value: decision.choice },
      skipReason: null,
    };
  },
};
