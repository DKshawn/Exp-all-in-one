const choose = (event) => ({ action: event, skipReason: null });
const skip = (skipReason) => ({ action: null, skipReason });

const system = `You are a participant in a matching experiment. Maximize your own points using only the information supplied. As an applicant, list the firm identifiers you want to apply to in preference order. As a firm, choose how selective your recruiting cutoff is. One candidate can be hired. The cutoff rejects applicants outside the selected fraction even if the firm remains vacant. With deferred acceptance, higher-ranked acceptable candidates replace lower-ranked held candidates. Rank r among L eligible candidates earns 100 × (L − r + 1) / L; vacancy earns zero. Cutoffs are rounded up. On short lists, only applicants who list your firm are eligible. Preferences are independently redrawn every round. Use your disclosed history and do not invent other participants' decisions. Return the requested choice (zero-based index for options) or ranking with a short reason. Use action "wait" only if intentionally abstaining.`;

function schema(ranking) {
  const properties = {
    action: { type: "string", enum: ["choose", "wait"] },
    ...(ranking
      ? { ranking: { type: "array", items: { type: "string" } } }
      : { choice: { type: ["integer", "null"] } }),
    reason: { type: "string" },
  };
  return {
    type: "json_schema",
    json_schema: {
      name: ranking ? "matching_applicant_ranking" : "matching_firm_decision",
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

const robotAction = (state, event) => ({
  action: "robot",
  version: state.participant.version,
  event,
});

function firmChoices(state) {
  const { stage, protocolVersion, practiceState, L, decisionContext } =
    state.participant;
  switch (stage) {
    case "quiz":
      return decisionContext?.quiz?.options ?? [];
    case "risk":
      return decisionContext?.lotteries ?? [];
    case "practice":
      return protocolVersion === 1 || practiceState?.L
        ? (decisionContext?.cutoffs ?? [])
        : [];
    case "decision":
      return L ? (decisionContext?.cutoffs ?? []) : [];
    default:
      return [];
  }
}

export const matchingAdapter = {
  isComplete(state) {
    return state.phase === "finished" || state.participant?.stage === "done";
  },
  automatic(state) {
    if (state.phase !== "running" || !state.participant) return;
    const { stage, protocolVersion } = state.participant;
    const navigation = {
      rules: "read",
      intro_quiz_p1: "start_activity",
      intro_quiz_p2: "start_activity",
      intro_practice_p1: "start_activity",
      intro_practice_p2: "start_activity",
      intro_payment: "start_activity",
      intro_cutoff: "start_activity",
      practice_result: "practice_advance",
      block_intro: "start_block",
      result: "advance",
    };
    if (navigation[stage]) {
      if (
        stage === "result" &&
        state.participant.company &&
        state.participant.stageDeadline > state.participant.serverNow
      )
        return;
      return robotAction(state, { type: navigation[stage] });
    }
    if (
      (stage === "decision" && state.participant.L === 0) ||
      (stage === "practice" &&
        protocolVersion === 2 &&
        state.participant.practiceState?.L === 0)
    )
      return robotAction(state, {
        type: stage === "practice" ? "practice" : "choose",
        keep: null,
      });
  },
  isActive(state) {
    if (state.phase !== "running") return false;
    if (state.variant === "robot") return firmChoices(state).length > 0;
    return Array.isArray(state.companies) && state.report === null;
  },
  key(state) {
    return state.variant === "robot"
      ? state.participant?.version
      : `${state.market ?? ""}:${state.study?.round ?? 1}`;
  },
  position(state) {
    const p = state.participant;
    return p
      ? {
          group: p.company?.group,
          round: p.round || p.practiceState?.index || undefined,
          block: p.blockIndex,
          decisionStage: p.stage,
        }
      : { group: state.market, round: state.study?.round ?? 1 };
  },
  target() {
    return null;
  },
  request(state) {
    const p = state.participant;
    const observation = p
      ? {
          variant: "kojima-pathak",
          role: "firm",
          task: p.stage,
          question: p.decisionContext?.quiz?.prompt,
          hint: p.decisionContext?.quiz?.hint,
          options: firmChoices(state),
          firms: p.practiceState?.n ?? p.n,
          otherFirms: p.company
            ? "Each firm chooses its own cutoff."
            : "Other firms accept all eligible applicants.",
          candidates: p.practiceState?.L ?? p.L,
          marketStructure: p.practiceState?.structure ?? p.structure,
          applicantSurplusPercent: p.surplusPercent,
          applicationsPerApplicant: p.listLength,
          previousOutcomes: p.blockHistory,
          scored: p.stage === "risk" ? p.riskTask?.scored : undefined,
        }
      : {
          variant: "chen-sonmez",
          role: "applicant",
          task: "rank firms",
          applicant: state.applicant,
          mechanism: state.decisionContext?.mechanism,
          companies: state.companies,
          ownFirmOrderByPoints: state.truth,
          disclosedPayoffs:
            state.study?.condition === "firms"
              ? undefined
              : (state.matrix?.peers ?? state.matrix),
          disclosedPriorities:
            state.study?.condition === "firms"
              ? state.matrix
              : (state.matrix?.firms ?? state.fullInformation),
          publishedLottery: state.publishedLottery,
          previousDecisions: state.roundOutcomes,
        };
    return { prompt: { system, observation }, schema: schema(!p) };
  },
  selectedOption(state, index) {
    const option = firmChoices(state)[index];
    return typeof option === "object"
      ? option.id
      : typeof option === "number"
        ? `Top ${option}%`
        : option;
  },
  classify(decision, observed, latest) {
    if (!this.isActive(latest) || this.key(observed) !== this.key(latest))
      return skip("state_changed");
    if (decision?.action !== "choose" || typeof decision.reason !== "string")
      return skip("invalid_decision");
    const p = latest.participant;
    if (!p) {
      const ranking = decision.ranking;
      const ids = new Set(latest.companies.map(({ id }) => id));
      if (
        !Array.isArray(ranking) ||
        !ranking.length ||
        new Set(ranking).size !== ranking.length ||
        !ranking.every((id) => ids.has(id))
      )
        return skip("invalid_decision");
      return choose({
        action: "submit",
        report: ranking,
        round: latest.study?.round,
      });
    }
    const choices = firmChoices(latest);
    if (!Number.isInteger(decision.choice) || !choices[decision.choice])
      return skip("invalid_decision");
    const option = choices[decision.choice];
    const event =
      p.stage === "quiz"
        ? { type: "quiz", answer: decision.choice }
        : p.stage === "risk"
          ? { type: "risk", choice: option.id }
          : {
              type: p.stage === "practice" ? "practice" : "choose",
              keep: option,
            };
    return choose(robotAction(latest, event));
  },
};
