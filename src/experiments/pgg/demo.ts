import { defaultAlpha, validAlpha } from "./allocation";
import {
  integratedProtocol,
  demoSizes,
  professorProtocol,
  professorSizes,
  pilotProtocol,
  pilotDemoSize,
  maxSeats,
  seniorProtocol,
  type Protocol,
} from "./protocol";

import {
  isSeconds,
  legacyForecastSeconds,
  roundKeys,
  timingFor,
  timingKeys,
  usesTiming,
  type Timing,
  type RoundKey,
} from "./timing";

export const professorDemoConfig = {
  size: 30,
  rounds: 24,
  arms: "ABC",
  window: 6,
  single: true,
  conditional: true,
} as const;

export type DemoSelection = {
  protocol: Protocol;
  size: number;
  alpha: number;
  rounds: number;
  timing: Timing;
};

// Short keys keep even 24 custom rounds within the teacher login return URL.
const roundParam: Record<RoundKey, string> = {
  answerSeconds: "a",
  feedbackSeconds: "f",
  forecastSeconds: "p",
  noticeSeconds: "n",
};

const pilotDemoSizes = Array.from({ length: maxSeats }, (_, i) => i + 1);
export function sizesForDemo(protocol: Protocol) {
  return protocol === pilotProtocol
    ? pilotDemoSizes
    : protocol === professorProtocol
      ? professorSizes
      : demoSizes;
}

export function demoSelection(query: URLSearchParams): DemoSelection {
  const preset = query.get("preset");
  const protocol =
    preset === integratedProtocol ||
    preset === seniorProtocol ||
    preset === pilotProtocol
      ? preset
      : professorProtocol;
  const sizes = sizesForDemo(protocol);
  const size =
    sizes.find((n) => String(n) === query.get("size")) ??
    (protocol === pilotProtocol ? pilotDemoSize : sizes[0]);
  const count = Number(query.get("rounds"));
  const rounds =
    protocol === professorProtocol &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 24
      ? count
      : 24;
  const timing: Timing = {};
  for (const key of timingKeys) {
    const value = Number(query.get(key));
    if (usesTiming(protocol, key) && isSeconds(value)) timing[key] = value;
  }
  for (let round = 1; round <= rounds; round++) {
    for (const key of roundKeys) {
      const value = Number(query.get(roundParam[key] + round));
      if (usesTiming(protocol, key, round) && isSeconds(value)) {
        timing.overrides ??= {};
        timing.overrides[round] ??= {};
        timing.overrides[round][key] = value;
      }
    }
  }
  const alpha = Number(query.get("alpha"));
  return {
    protocol,
    size,
    rounds,
    timing,
    alpha: validAlpha(alpha) ? alpha : defaultAlpha,
  };
}

function demoOptions(
  { protocol, size, rounds, timing, alpha }: DemoSelection,
  forSession = false,
) {
  const query = new URLSearchParams();
  if (alpha !== defaultAlpha) query.set("alpha", String(alpha));
  if (protocol === professorProtocol) {
    if (size !== professorDemoConfig.size) query.set("size", String(size));
    if (rounds !== professorDemoConfig.rounds)
      query.set("rounds", String(rounds));
  }
  const defaults = timingFor(protocol);
  for (const key of timingKeys) {
    const value = timing[key] ?? defaults[key];
    // Saved demos used an omitted forecast time for 15s. Keep those keys stable.
    const baseline =
      forSession && key === "forecastSeconds" && usesTiming(protocol, key)
        ? legacyForecastSeconds
        : defaults[key];
    if (value !== baseline) query.set(key, String(value));
  }
  for (const [round, fields] of Object.entries(timing.overrides ?? {}))
    for (const key of roundKeys)
      if (fields[key] !== undefined)
        query.set(roundParam[key] + round, String(fields[key]));
  return query.toString();
}

export function demoHref(selection: DemoSelection, play = false) {
  const { protocol, size } = selection;
  const query = new URLSearchParams({ preset: protocol });
  if (protocol !== professorProtocol) query.set("size", String(size));
  const options = demoOptions(selection);
  return `/pgg/demo?${query}${options ? "&" + options : ""}${play ? "&step=play" : ""}`;
}

export function demoSessionKey(selection: DemoSelection) {
  const { protocol, size } = selection;
  const base =
    protocol === professorProtocol
      ? "pgg:demo"
      : `pgg:demo:v2:${protocol}:${size}`;
  const options = demoOptions(selection, true);
  return options ? `${base}:${options}` : base;
}
